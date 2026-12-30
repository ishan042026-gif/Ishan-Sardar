import { getFreshIdToken } from './firebase';
import type { AdminStorageStatus, PublicServerConfig, StorageProvider } from './types';

let cachedTicket: { ticket: string; expiresAt: number } | null = null;
let ticketInFlight: Promise<string | null> | null = null;

export async function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await getFreshIdToken();
  if (!token) {
    throw new Error('Please sign in with Google to continue.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    const refreshed = await getFreshIdToken(true);
    if (refreshed) {
      headers.set('Authorization', `Bearer ${refreshed}`);
      return fetch(url, { ...init, headers });
    }
  }
  return res;
}

export async function fetchPublicConfig(): Promise<PublicServerConfig> {
  const res = await fetch('/api/config/public');
  if (!res.ok) throw new Error('Unable to load server configuration.');
  return res.json();
}

export async function getStreamTicket(): Promise<string | null> {
  if (cachedTicket && cachedTicket.expiresAt - Date.now() > 5 * 60 * 1000) {
    return cachedTicket.ticket;
  }
  if (ticketInFlight) return ticketInFlight;
  ticketInFlight = (async () => {
    try {
      const res = await authedFetch('/api/media/stream-ticket', { method: 'POST' });
      if (!res.ok) return null;
      const data = await res.json();
      cachedTicket = { ticket: data.ticket, expiresAt: data.expiresAt };
      return cachedTicket.ticket;
    } catch {
      return null;
    } finally {
      ticketInFlight = null;
    }
  })();
  return ticketInFlight;
}

export function clearStreamTicket(): void {
  cachedTicket = null;
}

export function appendTicket(mediaPath: string, ticket: string | null, extra?: Record<string, string>): string {
  if (!mediaPath || !ticket) return '';
  const params = new URLSearchParams({ ticket, ...(extra || {}) });
  return `${mediaPath}?${params.toString()}`;
}

export async function fetchAdminStorageStatus(): Promise<AdminStorageStatus> {
  const res = await authedFetch('/api/admin/storage-status');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not fetch storage status.');
  return data;
}

export async function testDriveConnection(): Promise<{
  connected: boolean;
  folderId?: string;
  folderName?: string;
  authMode?: string;
  error?: string;
}> {
  const res = await authedFetch('/api/admin/test-drive', { method: 'POST' });
  return res.json();
}

export async function deleteServerMedia(provider: StorageProvider, fileKey: string): Promise<void> {
  const res = await authedFetch(`/api/media/${provider}/${encodeURIComponent(fileKey)}`, {
    method: 'DELETE',
  });
  if (!res.ok && res.status !== 404) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not remove media file from storage.');
  }
}

export interface CompletedUploadResponse {
  storageProvider: StorageProvider;
  driveFileId: string;
  fileKey: string;
  contentPath: string;
  thumbnailPath: string;
  fileHash: string;
  fileSize: number;
  durationSec: number;
  width: number;
  height: number;
  originalFilename: string;
  mimeType: string;
  mediaType: 'photo' | 'video';
  year: number;
  month: number;
}

export interface ChunkUploadOptions {
  file: File;
  sessionId: string;
  fileHash: string;
  memoryDate: string;
  allowDuplicate?: boolean;
  onProgress: (uploadedChunks: number, totalChunks: number, percent: number) => void;
  signal?: AbortSignal;
}

const CHECKPOINT_PREFIX = 'ishan_upload_ckpt_';

export function getSavedUploadCheckpoint(fileHash: string): string | null {
  try {
    return localStorage.getItem(`${CHECKPOINT_PREFIX}${fileHash}`);
  } catch {
    return null;
  }
}

export function clearSavedUploadCheckpoint(fileHash: string): void {
  try {
    localStorage.removeItem(`${CHECKPOINT_PREFIX}${fileHash}`);
  } catch {
    // ignore storage quota errors
  }
}

export async function uploadFileResumable(opts: ChunkUploadOptions): Promise<CompletedUploadResponse> {
  const { file, sessionId, fileHash, memoryDate, allowDuplicate, onProgress, signal } = opts;
  const normalizedMime = file.type || (file.name.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'image/jpeg');

  const initRes = await authedFetch('/api/uploads/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId,
      filename: file.name,
      mimeType: normalizedMime,
      fileSize: file.size,
      fileHash,
      memoryDate,
      allowDuplicate: Boolean(allowDuplicate),
    }),
    signal,
  });

  const initData = await initRes.json();
  if (!initRes.ok) {
    throw new Error(initData.error || 'Could not start upload session.');
  }

  try {
    localStorage.setItem(`${CHECKPOINT_PREFIX}${fileHash}`, initData.sessionId);
  } catch {
    // ignore
  }

  const chunkSize: number = initData.chunkSizeBytes || 2 * 1024 * 1024;
  const totalChunks: number = initData.totalChunks;
  const receivedSet = new Set<number>(initData.receivedChunks || []);

  onProgress(receivedSet.size, totalChunks, Math.round((receivedSet.size / totalChunks) * 95));

  for (let i = 0; i < totalChunks; i++) {
    if (signal?.aborted) {
      throw new Error('Upload paused. You can resume anytime without losing progress.');
    }
    if (receivedSet.has(i)) continue;

    const start = i * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const blob = file.slice(start, end);

    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const chunkRes = await authedFetch(`/api/uploads/${encodeURIComponent(initData.sessionId)}/chunk`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Chunk-Index': String(i),
          },
          body: blob,
          signal,
        });
        if (!chunkRes.ok) {
          const data = await chunkRes.json().catch(() => ({}));
          throw new Error(data.error || `Chunk ${i + 1} failed.`);
        }
        receivedSet.add(i);
        onProgress(receivedSet.size, totalChunks, Math.round((receivedSet.size / totalChunks) * 95));
        lastError = null;
        break;
      } catch (err) {
        if (signal?.aborted) {
          throw new Error('Upload paused. You can resume anytime without losing progress.');
        }
        lastError = err instanceof Error ? err : new Error('Network interrupted');
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }

    if (lastError) {
      throw new Error(`${lastError.message} — Uploaded ${receivedSet.size}/${totalChunks} chunks safely saved.`);
    }
  }

  onProgress(totalChunks, totalChunks, 97);

  const completeRes = await authedFetch(`/api/uploads/${encodeURIComponent(initData.sessionId)}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
    signal,
  });

  const completeData = await completeRes.json();
  if (!completeRes.ok) {
    throw new Error(completeData.error || 'Could not finalize upload.');
  }

  clearSavedUploadCheckpoint(fileHash);
  onProgress(totalChunks, totalChunks, 100);
  return completeData as CompletedUploadResponse;
}
