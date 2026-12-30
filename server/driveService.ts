import { google } from 'googleapis';
import type { drive_v3 } from 'googleapis';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Readable } from 'stream';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

function resolveWritableDir(envOverride: string | undefined, folderName: string): string {
  const candidates = [
    envOverride?.trim(),
    path.resolve(process.cwd(), folderName),
    path.join(os.tmpdir(), 'ishan_memorys', folderName),
  ].filter(Boolean) as string[];

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // try next candidate
    }
  }
  return path.join(os.tmpdir(), 'ishan_memorys', folderName);
}

export const VAULT_ROOT = resolveWritableDir(process.env.VAULT_DIR, 'vault_storage');
export const TMP_ROOT = resolveWritableDir(undefined, 'vault_tmp');
export const THUMB_ROOT = resolveWritableDir(undefined, 'vault_thumbs');

export interface DriveConfigStatus {
  configured: boolean;
  authMode: 'oauth2' | 'service_account' | 'none';
  folderName: string;
  folderId: string | null;
  missingVars: string[];
}

export function getDriveConfigStatus(): DriveConfigStatus {
  const folderName = (process.env.GOOGLE_DRIVE_FOLDER_NAME || 'Ishan Memorys').trim();
  const folderId = (process.env.GOOGLE_DRIVE_FOLDER_ID || '').trim() || null;

  const hasOAuth =
    Boolean(process.env.GOOGLE_DRIVE_CLIENT_ID?.trim()) &&
    Boolean(process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim()) &&
    Boolean(process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim());

  const hasServiceAccount = Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim());

  if (hasOAuth) {
    return { configured: true, authMode: 'oauth2', folderName, folderId, missingVars: [] };
  }
  if (hasServiceAccount) {
    return { configured: true, authMode: 'service_account', folderName, folderId, missingVars: [] };
  }

  return {
    configured: false,
    authMode: 'none',
    folderName,
    folderId,
    missingVars: [
      'GOOGLE_DRIVE_CLIENT_ID',
      'GOOGLE_DRIVE_CLIENT_SECRET',
      'GOOGLE_DRIVE_REFRESH_TOKEN',
    ],
  };
}

let cachedDriveClient: drive_v3.Drive | null = null;
let cachedRootFolderId: string | null = null;
const cachedSubfolders = new Map<string, string>();

export function getDriveClient(): drive_v3.Drive | null {
  const status = getDriveConfigStatus();
  if (!status.configured) return null;
  if (cachedDriveClient) return cachedDriveClient;

  if (status.authMode === 'oauth2') {
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_DRIVE_CLIENT_ID!.trim(),
      process.env.GOOGLE_DRIVE_CLIENT_SECRET!.trim()
    );
    oauth2Client.setCredentials({
      refresh_token: process.env.GOOGLE_DRIVE_REFRESH_TOKEN!.trim(),
    });
    cachedDriveClient = google.drive({ version: 'v3', auth: oauth2Client });
    return cachedDriveClient;
  }

  if (status.authMode === 'service_account') {
    const parsed = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON!.trim());
    const jwt = new google.auth.JWT({
      email: parsed.client_email,
      key: parsed.private_key,
      scopes: ['https://www.googleapis.com/auth/drive'],
    });
    cachedDriveClient = google.drive({ version: 'v3', auth: jwt });
    return cachedDriveClient;
  }

  return null;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function ensureFolder(drive: drive_v3.Drive, name: string, parentId?: string): Promise<string> {
  const cacheKey = `${parentId || 'root'}:${name}`;
  if (cachedSubfolders.has(cacheKey)) {
    return cachedSubfolders.get(cacheKey)!;
  }

  const safeName = escapeDriveQuery(name);
  const queryParts = [
    `name = '${safeName}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
  ];
  if (parentId) {
    queryParts.push(`'${escapeDriveQuery(parentId)}' in parents`);
  }

  const existing = await drive.files.list({
    q: queryParts.join(' and '),
    fields: 'files(id, name)',
    pageSize: 5,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  const foundId = existing.data.files?.[0]?.id;
  if (foundId) {
    cachedSubfolders.set(cacheKey, foundId);
    return foundId;
  }

  const created = await drive.files.create({
    requestBody: {
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: parentId ? [parentId] : undefined,
    },
    fields: 'id',
    supportsAllDrives: true,
  });

  const newId = created.data.id;
  if (!newId) {
    throw new Error(`Failed to create Google Drive folder "${name}"`);
  }
  cachedSubfolders.set(cacheKey, newId);
  return newId;
}

export async function ensureRootFolder(): Promise<{ folderId: string; folderName: string }> {
  const drive = getDriveClient();
  const status = getDriveConfigStatus();
  if (!drive) throw new Error('Google Drive credentials are not configured on the server.');

  if (status.folderId) {
    cachedRootFolderId = status.folderId;
    return { folderId: status.folderId, folderName: status.folderName };
  }
  if (cachedRootFolderId) {
    return { folderId: cachedRootFolderId, folderName: status.folderName };
  }

  const id = await ensureFolder(drive, status.folderName);
  cachedRootFolderId = id;
  return { folderId: id, folderName: status.folderName };
}

export async function uploadFileToDrive(params: {
  localPath: string;
  filename: string;
  mimeType: string;
  year: number;
  month: number;
}): Promise<{ fileId: string; folderPath: string }> {
  const drive = getDriveClient();
  if (!drive) {
    throw new Error('Google Drive is not configured.');
  }

  const { folderId: rootId, folderName } = await ensureRootFolder();
  const yearFolder = await ensureFolder(drive, String(params.year), rootId);
  const monthLabel = String(params.month).padStart(2, '0');
  const monthFolder = await ensureFolder(drive, monthLabel, yearFolder);

  const res = await drive.files.create({
    requestBody: {
      name: params.filename,
      parents: [monthFolder],
    },
    media: {
      mimeType: params.mimeType,
      body: fs.createReadStream(params.localPath),
    },
    fields: 'id, size',
    supportsAllDrives: true,
  });

  if (!res.data.id) {
    throw new Error('Google Drive upload completed without returning a file ID.');
  }

  return {
    fileId: res.data.id,
    folderPath: `${folderName}/${params.year}/${monthLabel}`,
  };
}

export async function getDriveFileMetadata(fileId: string): Promise<{
  id: string;
  name: string;
  mimeType: string;
  size: number;
}> {
  const drive = getDriveClient();
  if (!drive) throw new Error('Google Drive is not configured.');

  const res = await drive.files.get({
    fileId,
    fields: 'id, name, mimeType, size',
    supportsAllDrives: true,
  });

  return {
    id: res.data.id || fileId,
    name: res.data.name || 'memory',
    mimeType: res.data.mimeType || 'application/octet-stream',
    size: Number(res.data.size || 0),
  };
}

export async function getDriveFileStream(fileId: string, rangeHeader?: string): Promise<{
  stream: Readable;
  status: number;
  headers: Record<string, string>;
}> {
  const drive = getDriveClient();
  if (!drive) throw new Error('Google Drive is not configured.');

  const reqHeaders: Record<string, string> = {};
  if (rangeHeader) {
    reqHeaders.Range = rangeHeader;
  }

  const res = await drive.files.get(
    { fileId, alt: 'media', supportsAllDrives: true },
    { responseType: 'stream', headers: reqHeaders }
  );

  const outHeaders: Record<string, string> = {};
  for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const val = res.headers?.[key];
    if (typeof val === 'string') outHeaders[key] = val;
  }

  return {
    stream: res.data as Readable,
    status: res.status || 200,
    headers: outHeaders,
  };
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  const drive = getDriveClient();
  if (!drive) return;
  await drive.files.delete({ fileId, supportsAllDrives: true });
}

export function safeResolve(baseDir: string, relativeKey: string): string {
  const cleaned = relativeKey.replace(/[^a-zA-Z0-9._\-]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error('Invalid file key.');
  }
  const resolved = path.resolve(baseDir, cleaned);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Path traversal denied.');
  }
  return resolved;
}

export async function generateThumbnailAndMetadata(
  sourcePath: string,
  mimeType: string,
  fileKey: string
): Promise<{ thumbnailCreated: boolean; durationSec: number; width: number; height: number }> {
  const thumbPath = safeResolve(THUMB_ROOT, `${fileKey}.jpg`);
  let thumbnailCreated = false;
  let durationSec = 0;
  let width = 0;
  let height = 0;

  try {
    if (mimeType.startsWith('image/')) {
      // Get image dimensions safely
      try {
        const { stdout } = await execFileAsync('identify', ['-format', '%w %h', `${sourcePath}[0]`], {
          timeout: 8000,
        });
        const parts = stdout.trim().split(/\s+/);
        width = Number(parts[0]) || 0;
        height = Number(parts[1]) || 0;
      } catch {
        // Ignore if identify fails for exotic format
      }

      await execFileAsync(
        'convert',
        [`${sourcePath}[0]`, '-auto-orient', '-thumbnail', '720x720>', '-quality', '82', thumbPath],
        { timeout: 15000 }
      );
      thumbnailCreated = fs.existsSync(thumbPath);
    } else if (mimeType.startsWith('video/')) {
      try {
        const { stdout } = await execFileAsync(
          'ffprobe',
          [
            '-v', 'error',
            '-select_streams', 'v:0',
            '-show_entries', 'stream=width,height:format=duration',
            '-of', 'json',
            sourcePath,
          ],
          { timeout: 10000 }
        );
        const probe = JSON.parse(stdout);
        width = Number(probe?.streams?.[0]?.width) || 0;
        height = Number(probe?.streams?.[0]?.height) || 0;
        durationSec = Math.round(Number(probe?.format?.duration) || 0);
      } catch {
        // Ignore probe failures
      }

      await execFileAsync(
        'ffmpeg',
        ['-y', '-ss', '00:00:01', '-i', sourcePath, '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '4', thumbPath],
        { timeout: 20000 }
      );
      thumbnailCreated = fs.existsSync(thumbPath);
    }
  } catch {
    thumbnailCreated = false;
  }

  return { thumbnailCreated, durationSec, width, height };
}

export function getDirectoryStats(dirPath: string): { fileCount: number; totalBytes: number } {
  let fileCount = 0;
  let totalBytes = 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (!fs.existsSync(current)) continue;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        fileCount += 1;
        totalBytes += fs.statSync(full).size;
      }
    }
  }
  return { fileCount, totalBytes };
}
