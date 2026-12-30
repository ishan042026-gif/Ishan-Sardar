import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  VAULT_ROOT,
  TMP_ROOT,
  THUMB_ROOT,
  getDriveConfigStatus,
  ensureRootFolder,
  uploadFileToDrive,
  getDriveFileMetadata,
  getDriveFileStream,
  deleteDriveFile,
  safeResolve,
  generateThumbnailAndMetadata,
  getDirectoryStats,
} from './server/driveService.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_ADMIN_EMAIL = 'ishan042026@gmail.com';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB limit for large family videos
const CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB chunks for resilient mobile uploads

// Load Firebase public config (projectId only — verifyIdToken requires no IAM!)
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(firebaseConfigPath)) {
  const parsed = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
  firebaseProjectId = parsed.projectId || '';
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp(firebaseProjectId ? { projectId: firebaseProjectId } : undefined);
const adminAuth = getAuth(adminApp);

// In-memory signing secret for short-lived media streaming tickets (never exposed)
const STREAM_SECRET = process.env.MEDIA_TICKET_SECRET || crypto.randomBytes(32).toString('hex');

// Allowed media MIME types and safe extensions
const ALLOWED_MIME_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'video/x-m4v': '.m4v',
  'video/3gpp': '.3gp',
};

const ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const FILE_KEY_REGEX = /^[a-zA-Z0-9._\-]{1,200}$/;

// Server-side metadata index for local vault files & deduplication hashes
const INDEX_PATH = path.resolve(VAULT_ROOT, '_index.json');
interface VaultIndexEntry {
  key: string;
  provider: 'google_drive' | 'local_vault';
  driveFileId: string;
  originalFilename: string;
  mimeType: string;
  fileHash: string;
  fileSize: number;
  uploaderUid: string;
  year: number;
  month: number;
  createdAt: string;
}

function readVaultIndex(): VaultIndexEntry[] {
  try {
    if (!fs.existsSync(INDEX_PATH)) return [];
    const data = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeVaultIndex(entries: VaultIndexEntry[]): void {
  const tmpPath = `${INDEX_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), 'utf8');
  fs.renameSync(tmpPath, INDEX_PATH);
}

// Persistent upload session metadata (survives transient network drops)
interface ServerUploadSession {
  sessionId: string;
  uploaderUid: string;
  uploaderName: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
  totalChunks: number;
  year: number;
  month: number;
  createdAt: string;
}

function getSessionDir(sessionId: string): string {
  if (!ID_REGEX.test(sessionId)) {
    throw new Error('Invalid session ID');
  }
  const resolved = path.resolve(TMP_ROOT, sessionId);
  if (!resolved.startsWith(TMP_ROOT + path.sep)) {
    throw new Error('Invalid session path');
  }
  return resolved;
}

function readSessionMeta(sessionId: string): ServerUploadSession | null {
  try {
    const metaPath = path.join(getSessionDir(sessionId), 'meta.json');
    if (!fs.existsSync(metaPath)) return null;
    return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ServerUploadSession;
  } catch {
    return null;
  }
}

function getReceivedChunks(sessionId: string): number[] {
  const dir = getSessionDir(sessionId);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('chunk_') && f.endsWith('.bin'))
    .map((f) => Number(f.replace('chunk_', '').replace('.bin', '')))
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b);
}

function signStreamTicket(uid: string, expUnixSec: number): string {
  const payload = `${uid}.${expUnixSec}`;
  const sig = crypto.createHmac('sha256', STREAM_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyStreamTicket(ticket: string): { uid: string } | null {
  if (!ticket || typeof ticket !== 'string') return null;
  const parts = ticket.split('.');
  if (parts.length !== 3) return null;
  const [uid, expStr, sig] = parts;
  if (!ID_REGEX.test(uid)) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const expectedSig = crypto
    .createHmac('sha256', STREAM_SECRET)
    .update(`${uid}.${expStr}`)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return { uid };
}

interface AuthedUser {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email || '').toLowerCase();
    const emailVerified = Boolean(decoded.email_verified);
    req.user = {
      uid: decoded.uid,
      email,
      name: decoded.name || email.split('@')[0] || 'Family Member',
      emailVerified,
      isAdmin: emailVerified && email === ADMIN_EMAIL,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user?.isAdmin) {
    res.status(403).json({ error: 'Administrator access is required for this action.' });
    return;
  }
  next();
}

function sanitizeDownloadFilename(name: string): string {
  const cleaned = path.basename(name).replace(/[\r\n"\\\/]/g, '_').trim();
  return cleaned.slice(0, 180) || 'memory';
}

function streamLocalFileWithRange(req: Request, res: Response, filePath: string, mimeType: string, downloadName?: string): void {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Memory file not found.' });
    return;
  }
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;

  res.setHeader('Content-Type', mimeType || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');

  if (downloadName) {
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadFilename(downloadName)}"`);
  }

  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (start >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(fileSize));
  fs.createReadStream(filePath).pipe(res);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use('/api', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health & public non-sensitive configuration
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ishan-memorys' });
  });

  app.get('/api/config/public', (_req, res) => {
    const driveStatus = getDriveConfigStatus();
    res.json({
      driveConfigured: driveStatus.configured,
      storageMode: driveStatus.configured ? 'google_drive' : 'local_vault',
      driveFolderName: driveStatus.folderName,
      chunkSizeBytes: CHUNK_SIZE_BYTES,
      maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
      appUrl: (process.env.APP_URL || '').replace(/\/$/, ''),
      allowedMimeTypes: Object.keys(ALLOWED_MIME_MAP),
    });
  });

  // JSON parser for non-chunk API routes
  const jsonParser = express.json({ limit: '1mb' });

  // Issue short-lived signed streaming ticket for <img/> and <video/> tags
  app.post('/api/media/stream-ticket', requireAuth, (req: AuthedRequest, res) => {
    const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 2; // 2 hours
    const ticket = signStreamTicket(req.user!.uid, exp);
    res.json({ ticket, expiresAt: exp * 1000 });
  });

  // Admin: storage diagnostics & live Google Drive connection test
  app.get('/api/admin/storage-status', requireAuth, requireAdmin, async (_req: AuthedRequest, res) => {
    const driveStatus = getDriveConfigStatus();
    const localStats = getDirectoryStats(VAULT_ROOT);
    const thumbStats = getDirectoryStats(THUMB_ROOT);
    const index = readVaultIndex();
    const activeSessions = fs
      .readdirSync(TMP_ROOT)
      .filter((name) => ID_REGEX.test(name) && fs.statSync(path.join(TMP_ROOT, name)).isDirectory()).length;

    res.json({
      adminEmailConfigured: Boolean(process.env.ADMIN_EMAIL?.trim()),
      driveStatus,
      localVault: {
        fileCount: localStats.fileCount,
        totalBytes: localStats.totalBytes,
        thumbBytes: thumbStats.totalBytes,
      },
      indexedFiles: index.length,
      driveBackedFiles: index.filter((item) => item.provider === 'google_drive').length,
      activeTempSessions: activeSessions,
      envChecklist: [
        { key: 'ADMIN_EMAIL', configured: Boolean(process.env.ADMIN_EMAIL?.trim()), required: false, note: 'Defaults to app owner email when unset.' },
        { key: 'GOOGLE_DRIVE_CLIENT_ID', configured: Boolean(process.env.GOOGLE_DRIVE_CLIENT_ID?.trim()), required: true, note: 'OAuth2 Client ID for the central Drive owner account.' },
        { key: 'GOOGLE_DRIVE_CLIENT_SECRET', configured: Boolean(process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim()), required: true, note: 'OAuth2 Client Secret paired with the Client ID.' },
        { key: 'GOOGLE_DRIVE_REFRESH_TOKEN', configured: Boolean(process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim()), required: true, note: 'Long-lived refresh token granting Drive access to the owner account.' },
        { key: 'GOOGLE_DRIVE_FOLDER_ID', configured: Boolean(process.env.GOOGLE_DRIVE_FOLDER_ID?.trim()), required: false, note: 'Optional existing folder ID; auto-creates "Ishan Memorys" if omitted.' },
        { key: 'GOOGLE_SERVICE_ACCOUNT_JSON', configured: Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()), required: false, note: 'Alternative to OAuth2 for Workspace Shared Drives.' },
      ],
    });
  });

  app.post('/api/admin/test-drive', requireAuth, requireAdmin, async (_req: AuthedRequest, res) => {
    const driveStatus = getDriveConfigStatus();
    if (!driveStatus.configured) {
      res.status(400).json({
        connected: false,
        error: 'Google Drive credentials are not configured yet. Add them in Settings > Secrets and restart.',
      });
      return;
    }
    try {
      const folder = await ensureRootFolder();
      res.json({
        connected: true,
        folderId: folder.folderId,
        folderName: folder.folderName,
        authMode: driveStatus.authMode,
      });
    } catch (err) {
      res.status(502).json({
        connected: false,
        error: err instanceof Error ? err.message : 'Unable to connect to Google Drive.',
      });
    }
  });

  // Check duplicate hash before upload
  app.post('/api/uploads/check-duplicate', requireAuth, jsonParser, (req: AuthedRequest, res) => {
    const fileHash = typeof req.body?.fileHash === 'string' ? req.body.fileHash.trim() : '';
    if (!fileHash || fileHash.length < 16 || fileHash.length > 128) {
      res.status(400).json({ error: 'Invalid file hash.' });
      return;
    }
    const existing = readVaultIndex().find((entry) => entry.fileHash === fileHash);
    res.json({
      duplicate: Boolean(existing),
      existingFile: existing
        ? {
            originalFilename: existing.originalFilename,
            createdAt: existing.createdAt,
            provider: existing.provider,
          }
        : null,
    });
  });

  // Step 1: Initialize resumable chunked upload session
  app.post('/api/uploads/init', requireAuth, jsonParser, (req: AuthedRequest, res) => {
    const {
      sessionId: requestedId,
      filename,
      mimeType,
      fileSize,
      fileHash,
      memoryDate,
      allowDuplicate,
    } = req.body || {};

    if (typeof filename !== 'string' || !filename.trim() || filename.length > 255) {
      res.status(400).json({ error: 'A valid filename is required.' });
      return;
    }
    const normalizedMime = typeof mimeType === 'string' ? mimeType.toLowerCase().trim() : '';
    if (!ALLOWED_MIME_MAP[normalizedMime]) {
      res.status(400).json({
        error: `Unsupported file type (${normalizedMime || 'unknown'}). Allowed: JPG, PNG, WEBP, HEIC, GIF, MP4, MOV, WEBM, M4V.`,
      });
      return;
    }
    const sizeNum = Number(fileSize);
    if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_FILE_SIZE_BYTES) {
      res.status(400).json({ error: 'File size must be between 1 byte and 2 GB.' });
      return;
    }

    const cleanHash = typeof fileHash === 'string' ? fileHash.replace(/[^a-fA-F0-9]/g, '').slice(0, 128) : '';
    if (cleanHash && !allowDuplicate) {
      const dup = readVaultIndex().find((e) => e.fileHash === cleanHash);
      if (dup) {
        res.status(409).json({
          error: `This file appears to have already been uploaded as "${dup.originalFilename}".`,
          duplicate: true,
        });
        return;
      }
    }

    const parsedDate = typeof memoryDate === 'string' && /^\d{4}-\d{2}/.test(memoryDate)
      ? new Date(`${memoryDate.slice(0, 10)}T12:00:00Z`)
      : new Date();
    const year = Number.isNaN(parsedDate.getTime()) ? new Date().getUTCFullYear() : parsedDate.getUTCFullYear();
    const month = Number.isNaN(parsedDate.getTime()) ? new Date().getUTCMonth() + 1 : parsedDate.getUTCMonth() + 1;

    const sessionId =
      typeof requestedId === 'string' && ID_REGEX.test(requestedId)
        ? requestedId
        : crypto.randomBytes(12).toString('hex');

    const sessionDir = getSessionDir(sessionId);
    fs.mkdirSync(sessionDir, { recursive: true });

    const totalChunks = Math.max(1, Math.ceil(sizeNum / CHUNK_SIZE_BYTES));
    const existingMeta = readSessionMeta(sessionId);

    if (existingMeta && existingMeta.uploaderUid !== req.user!.uid && !req.user!.isAdmin) {
      res.status(403).json({ error: 'You cannot access another member upload session.' });
      return;
    }

    const meta: ServerUploadSession = existingMeta || {
      sessionId,
      uploaderUid: req.user!.uid,
      uploaderName: req.user!.name,
      filename: path.basename(filename).slice(0, 255),
      mimeType: normalizedMime,
      fileSize: sizeNum,
      fileHash: cleanHash,
      totalChunks,
      year,
      month,
      createdAt: new Date().toISOString(),
    };

    fs.writeFileSync(path.join(sessionDir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
    const receivedChunks = getReceivedChunks(sessionId);

    res.json({
      sessionId,
      chunkSizeBytes: CHUNK_SIZE_BYTES,
      totalChunks: meta.totalChunks,
      receivedChunks,
      storageMode: getDriveConfigStatus().configured ? 'google_drive' : 'local_vault',
    });
  });

  // Step 2: Check resumable status
  app.get('/api/uploads/:sessionId/status', requireAuth, (req: AuthedRequest, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (!ID_REGEX.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const meta = readSessionMeta(sessionId);
    if (!meta) {
      res.status(404).json({ error: 'Upload session not found.' });
      return;
    }
    if (meta.uploaderUid !== req.user!.uid && !req.user!.isAdmin) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    res.json({
      sessionId,
      totalChunks: meta.totalChunks,
      receivedChunks: getReceivedChunks(sessionId),
      fileSize: meta.fileSize,
      filename: meta.filename,
    });
  });

  // Step 3: Receive a single binary chunk
  app.post(
    '/api/uploads/:sessionId/chunk',
    requireAuth,
    express.raw({ type: 'application/octet-stream', limit: '6mb' }),
    (req: AuthedRequest, res) => {
      const sessionId = String(req.params.sessionId || '');
      if (!ID_REGEX.test(sessionId)) {
        res.status(400).json({ error: 'Invalid session ID.' });
        return;
      }
      const meta = readSessionMeta(sessionId);
      if (!meta) {
        res.status(404).json({ error: 'Upload session expired or not found.' });
        return;
      }
      if (meta.uploaderUid !== req.user!.uid && !req.user!.isAdmin) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const chunkIndex = Number(req.headers['x-chunk-index']);
      if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= meta.totalChunks) {
        res.status(400).json({ error: 'Invalid chunk index.' });
        return;
      }

      const chunkBuf = req.body;
      if (!Buffer.isBuffer(chunkBuf) || chunkBuf.length === 0) {
        res.status(400).json({ error: 'Empty chunk payload.' });
        return;
      }

      const chunkPath = path.join(getSessionDir(sessionId), `chunk_${String(chunkIndex).padStart(5, '0')}.bin`);
      fs.writeFileSync(chunkPath, chunkBuf);

      const receivedChunks = getReceivedChunks(sessionId);
      res.json({
        ok: true,
        chunkIndex,
        receivedCount: receivedChunks.length,
        totalChunks: meta.totalChunks,
      });
    }
  );

  // Step 4: Assemble chunks, generate thumbnail, persist to Google Drive (or local vault)
  app.post('/api/uploads/:sessionId/complete', requireAuth, jsonParser, async (req: AuthedRequest, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (!ID_REGEX.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const meta = readSessionMeta(sessionId);
    if (!meta) {
      res.status(404).json({ error: 'Upload session not found.' });
      return;
    }
    if (meta.uploaderUid !== req.user!.uid && !req.user!.isAdmin) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const received = getReceivedChunks(sessionId);
    if (received.length < meta.totalChunks) {
      res.status(400).json({
        error: `Upload incomplete: received ${received.length} of ${meta.totalChunks} chunks.`,
        receivedChunks: received,
      });
      return;
    }

    const ext = ALLOWED_MIME_MAP[meta.mimeType] || '.bin';
    const fileKey = `mem_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    const assembledPath = safeResolve(VAULT_ROOT, fileKey);
    const sessionDir = getSessionDir(sessionId);

    try {
      const writeStream = fs.createWriteStream(assembledPath);
      const hash = crypto.createHash('sha256');
      let totalWritten = 0;

      for (let i = 0; i < meta.totalChunks; i++) {
        const chunkPath = path.join(sessionDir, `chunk_${String(i).padStart(5, '0')}.bin`);
        const buf = fs.readFileSync(chunkPath);
        hash.update(buf);
        totalWritten += buf.length;
        await new Promise<void>((resolve, reject) => {
          writeStream.write(buf, (err) => (err ? reject(err) : resolve()));
        });
      }
      await new Promise<void>((resolve) => writeStream.end(() => resolve()));

      const computedHash = hash.digest('hex');
      const { thumbnailCreated, durationSec, width, height } = await generateThumbnailAndMetadata(
        assembledPath,
        meta.mimeType,
        fileKey
      );

      let storageProvider: 'google_drive' | 'local_vault' = 'local_vault';
      let driveFileId = '';
      let targetKey = fileKey;

      const driveStatus = getDriveConfigStatus();
      if (driveStatus.configured) {
        try {
          const uploaded = await uploadFileToDrive({
            localPath: assembledPath,
            filename: `${fileKey.replace(ext, '')}_${sanitizeDownloadFilename(meta.filename)}`,
            mimeType: meta.mimeType,
            year: meta.year,
            month: meta.month,
          });
          storageProvider = 'google_drive';
          driveFileId = uploaded.fileId;
          targetKey = uploaded.fileId;
          // Remove full local copy once safely persisted in central Google Drive (keep thumbnail cache)
          fs.rmSync(assembledPath, { force: true });
        } catch (driveErr) {
          // Keep assembled file in local vault safely and report transparently if Drive fails
          console.error('Google Drive upload failed, kept in local vault:', driveErr);
          storageProvider = 'local_vault';
        }
      }

      // Remove temp chunks after assembly succeeds
      fs.rmSync(sessionDir, { recursive: true, force: true });

      // If uploaded to Drive, align thumbnail name to driveFileId for instant cached serving
      if (storageProvider === 'google_drive' && thumbnailCreated) {
        const oldThumb = safeResolve(THUMB_ROOT, `${fileKey}.jpg`);
        const newThumb = safeResolve(THUMB_ROOT, `${targetKey}.jpg`);
        if (fs.existsSync(oldThumb) && oldThumb !== newThumb) {
          fs.renameSync(oldThumb, newThumb);
        }
      }

      const index = readVaultIndex();
      index.push({
        key: targetKey,
        provider: storageProvider,
        driveFileId,
        originalFilename: meta.filename,
        mimeType: meta.mimeType,
        fileHash: computedHash,
        fileSize: totalWritten,
        uploaderUid: meta.uploaderUid,
        year: meta.year,
        month: meta.month,
        createdAt: new Date().toISOString(),
      });
      writeVaultIndex(index);

      res.json({
        storageProvider,
        driveFileId,
        fileKey: targetKey,
        contentPath: `/api/media/${storageProvider}/${encodeURIComponent(targetKey)}/view`,
        thumbnailPath: thumbnailCreated
          ? `/api/media/${storageProvider}/${encodeURIComponent(targetKey)}/thumb`
          : meta.mimeType.startsWith('image/')
            ? `/api/media/${storageProvider}/${encodeURIComponent(targetKey)}/view`
            : '',
        fileHash: computedHash,
        fileSize: totalWritten,
        durationSec,
        width,
        height,
        originalFilename: meta.filename,
        mimeType: meta.mimeType,
        mediaType: meta.mimeType.startsWith('video/') ? 'video' : 'photo',
        year: meta.year,
        month: meta.month,
      });
    } catch (err) {
      fs.rmSync(assembledPath, { force: true });
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to finalize uploaded file.',
      });
    }
  });

  // Cancel / clean up temp upload session
  app.delete('/api/uploads/:sessionId', requireAuth, (req: AuthedRequest, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (!ID_REGEX.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const meta = readSessionMeta(sessionId);
    if (meta && meta.uploaderUid !== req.user!.uid && !req.user!.isAdmin) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    fs.rmSync(getSessionDir(sessionId), { recursive: true, force: true });
    res.json({ ok: true });
  });

  // Authenticated media streaming (photo & video with HTTP Range support)
  app.get('/api/media/:provider/:fileKey/view', async (req, res) => {
    const ticket = String(req.query.ticket || '');
    if (!verifyStreamTicket(ticket)) {
      res.status(401).json({ error: 'Invalid or expired media access ticket.' });
      return;
    }
    const provider = String(req.params.provider || '');
    const fileKey = String(req.params.fileKey || '');
    if (!FILE_KEY_REGEX.test(fileKey)) {
      res.status(400).json({ error: 'Invalid file key.' });
      return;
    }

    const indexEntry = readVaultIndex().find((item) => item.key === fileKey || item.driveFileId === fileKey);

    try {
      if (provider === 'google_drive') {
        const meta = indexEntry || (await getDriveFileMetadata(fileKey));
        const { stream, status, headers } = await getDriveFileStream(fileKey, req.headers.range);
        res.status(status);
        res.setHeader('Content-Type', headers['content-type'] || meta.mimeType || 'application/octet-stream');
        if (headers['content-length']) res.setHeader('Content-Length', headers['content-length']);
        if (headers['content-range']) res.setHeader('Content-Range', headers['content-range']);
        res.setHeader('Accept-Ranges', headers['accept-ranges'] || 'bytes');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        stream.pipe(res);
        return;
      }

      if (provider === 'local_vault') {
        const filePath = safeResolve(VAULT_ROOT, fileKey);
        streamLocalFileWithRange(req, res, filePath, indexEntry?.mimeType || 'application/octet-stream');
        return;
      }

      res.status(400).json({ error: 'Unknown storage provider.' });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to stream media.' });
    }
  });

  // Fast thumbnail endpoint
  app.get('/api/media/:provider/:fileKey/thumb', async (req, res) => {
    const ticket = String(req.query.ticket || '');
    if (!verifyStreamTicket(ticket)) {
      res.status(401).json({ error: 'Invalid or expired media access ticket.' });
      return;
    }
    const provider = String(req.params.provider || '');
    const fileKey = String(req.params.fileKey || '');
    if (!FILE_KEY_REGEX.test(fileKey)) {
      res.status(400).json({ error: 'Invalid file key.' });
      return;
    }

    try {
      const thumbPath = safeResolve(THUMB_ROOT, `${fileKey}.jpg`);
      if (fs.existsSync(thumbPath)) {
        streamLocalFileWithRange(req, res, thumbPath, 'image/jpeg');
        return;
      }
      if (provider === 'local_vault') {
        const filePath = safeResolve(VAULT_ROOT, fileKey);
        const indexEntry = readVaultIndex().find((i) => i.key === fileKey);
        if (indexEntry?.mimeType?.startsWith('image/') && fs.existsSync(filePath)) {
          streamLocalFileWithRange(req, res, filePath, indexEntry.mimeType);
          return;
        }
      }
      res.status(404).json({ error: 'Thumbnail not available.' });
    } catch {
      res.status(404).json({ error: 'Thumbnail not found.' });
    }
  });

  // Authorized download endpoint
  app.get('/api/media/:provider/:fileKey/download', async (req, res) => {
    const ticket = String(req.query.ticket || '');
    if (!verifyStreamTicket(ticket)) {
      res.status(401).json({ error: 'Invalid or expired download ticket.' });
      return;
    }
    const provider = String(req.params.provider || '');
    const fileKey = String(req.params.fileKey || '');
    if (!FILE_KEY_REGEX.test(fileKey)) {
      res.status(400).json({ error: 'Invalid file key.' });
      return;
    }
    const indexEntry = readVaultIndex().find((i) => i.key === fileKey || i.driveFileId === fileKey);
    const filename = sanitizeDownloadFilename(
      typeof req.query.filename === 'string' && req.query.filename
        ? req.query.filename
        : indexEntry?.originalFilename || 'memory'
    );

    try {
      if (provider === 'google_drive') {
        const { stream, headers } = await getDriveFileStream(fileKey);
        res.setHeader('Content-Type', headers['content-type'] || indexEntry?.mimeType || 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        stream.pipe(res);
        return;
      }
      if (provider === 'local_vault') {
        const filePath = safeResolve(VAULT_ROOT, fileKey);
        streamLocalFileWithRange(req, res, filePath, indexEntry?.mimeType || 'application/octet-stream', filename);
        return;
      }
      res.status(400).json({ error: 'Unknown storage provider.' });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Download failed.' });
    }
  });

  // Delete media file from Google Drive or local vault (admin or original uploader)
  app.delete('/api/media/:provider/:fileKey', requireAuth, async (req: AuthedRequest, res) => {
    const provider = String(req.params.provider || '');
    const fileKey = String(req.params.fileKey || '');
    if (!FILE_KEY_REGEX.test(fileKey)) {
      res.status(400).json({ error: 'Invalid file key.' });
      return;
    }

    const index = readVaultIndex();
    const entry = index.find((i) => i.key === fileKey || i.driveFileId === fileKey);
    if (entry && entry.uploaderUid !== req.user!.uid && !req.user!.isAdmin) {
      res.status(403).json({ error: 'Only the uploader or an administrator can delete this memory.' });
      return;
    }

    try {
      if (provider === 'google_drive') {
        await deleteDriveFile(fileKey);
      } else if (provider === 'local_vault') {
        const filePath = safeResolve(VAULT_ROOT, fileKey);
        fs.rmSync(filePath, { force: true });
      }
      const thumbPath = safeResolve(THUMB_ROOT, `${fileKey}.jpg`);
      fs.rmSync(thumbPath, { force: true });

      const updated = index.filter((i) => i.key !== fileKey && i.driveFileId !== fileKey);
      writeVaultIndex(updated);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete media file.' });
    }
  });

  // Mount Vite middleware in dev or static build in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(503).send('Application build missing.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const drive = getDriveConfigStatus();
    console.log(
      `[Ishan Memorys] Server running on http://0.0.0.0:${PORT} | Storage: ${drive.configured ? `Google Drive (${drive.authMode})` : 'Local Vault (awaiting Drive credentials)'}`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Ishan Memorys server:', err);
  process.exit(1);
});
