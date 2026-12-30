import { Timestamp } from 'firebase/firestore';

export const BLUEPRINT_LIMITS = {
  titleMax: 140,
  descriptionMax: 1000,
  displayNameMax: 100,
  filenameMax: 255,
  folderNameMax: 100,
} as const;

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatTimestamp(ts?: Timestamp | string | number | null): string {
  if (!ts) return 'Just now';
  let date: Date;
  if (typeof ts === 'string' || typeof ts === 'number') {
    date = new Date(ts);
  } else if (typeof ts === 'object' && 'toDate' in ts) {
    date = ts.toDate();
  } else {
    return 'Just now';
  }
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(ts?: Timestamp | string | null): string {
  if (!ts) return '';
  const date = typeof ts === 'string' ? new Date(ts) : ts.toDate();
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatMemoryDate(dateStr?: string): string {
  if (!dateStr) return 'Undated';
  const parsed = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function safeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

export function clampText(text: string, maxLen: number): string {
  return text.trim().slice(0, maxLen);
}

export async function computeFileSha256(file: File): Promise<string> {
  // For very large videos (>80MB), hash a deterministic sample + size + name to avoid freezing older Android phones
  const SAMPLE_THRESHOLD = 80 * 1024 * 1024;
  let buffer: ArrayBuffer;
  if (file.size <= SAMPLE_THRESHOLD) {
    buffer = await file.arrayBuffer();
  } else {
    const head = await file.slice(0, 2 * 1024 * 1024).arrayBuffer();
    const tail = await file.slice(Math.max(0, file.size - 2 * 1024 * 1024)).arrayBuffer();
    const meta = new TextEncoder().encode(`${file.size}:${file.lastModified}:${file.name}`);
    const merged = new Uint8Array(head.byteLength + tail.byteLength + meta.byteLength);
    merged.set(new Uint8Array(head), 0);
    merged.set(new Uint8Array(tail), head.byteLength);
    merged.set(meta, head.byteLength + tail.byteLength);
    buffer = merged.buffer;
  }
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getInitials(name: string): string {
  return (name || 'FM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
