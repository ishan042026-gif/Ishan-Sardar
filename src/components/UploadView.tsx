import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UploadCloud,
  Camera,
  X,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Pause,
  Play,
  Film,
  Image as ImageIcon,
  HardDrive,
} from 'lucide-react';
import type { FamilyMember, MemoryItem, StorageProvider } from '../lib/types';
import {
  BLUEPRINT_LIMITS,
  computeFileSha256,
  formatBytes,
  getTodayIso,
  safeId,
} from '../lib/format';
import {
  getSavedUploadCheckpoint,
  uploadFileResumable,
} from '../lib/api';
import {
  createMemoryRecord,
  createNotification,
  upsertUploadSession,
} from '../lib/vaultDb';

interface UploadViewProps {
  currentMember: FamilyMember;
  storageMode: StorageProvider;
  driveFolderName: string;
  onUploaded: (memory: MemoryItem) => void;
  onGoGallery: () => void;
}

interface QueuedFile {
  localId: string;
  sessionId: string;
  file: File;
  previewUrl: string;
  mediaType: 'photo' | 'video';
  fileHash: string;
  title: string;
  description: string;
  memoryDate: string;
  progress: number;
  uploadedChunks: number;
  totalChunks: number;
  status: 'ready' | 'hashing' | 'uploading' | 'paused' | 'completed' | 'failed';
  errorMessage: string;
  abortController?: AbortController;
  firestoreSessionCreated?: boolean;
}

const ACCEPTED_TYPES =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,image/gif,video/mp4,video/quicktime,video/webm,video/x-m4v,video/3gpp';

export const UploadView: React.FC<UploadViewProps> = ({
  currentMember,
  storageMode,
  driveFolderName,
  onUploaded,
  onGoGallery,
}) => {
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [globalDate, setGlobalDate] = useState(getTodayIso());
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    return () => {
      queue.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;

    const created: QueuedFile[] = incoming.map((file) => {
      const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|3gp)$/i.test(file.name);
      const baseTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60);
      return {
        localId: safeId('q'),
        sessionId: safeId('upl'),
        file,
        previewUrl: URL.createObjectURL(file),
        mediaType: isVideo ? 'video' : 'photo',
        fileHash: '',
        title: baseTitle,
        description: '',
        memoryDate: globalDate,
        progress: 0,
        uploadedChunks: 0,
        totalChunks: Math.max(1, Math.ceil(file.size / (2 * 1024 * 1024))),
        status: 'ready',
        errorMessage: '',
      };
    });

    setQueue((prev) => [...prev, ...created]);
  };

  const updateItem = (localId: string, patch: Partial<QueuedFile>) => {
    setQueue((prev) => prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item)));
  };

  const removeItem = (localId: string) => {
    setQueue((prev) => {
      const found = prev.find((i) => i.localId === localId);
      if (found) {
        found.abortController?.abort();
        if (found.previewUrl) URL.revokeObjectURL(found.previewUrl);
      }
      return prev.filter((i) => i.localId !== localId);
    });
  };

  const acquireWakeLock = async () => {
    try {
      const nav = navigator as unknown as { wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> } };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Optional platform enhancement
    }
  };

  const releaseWakeLock = async () => {
    try {
      await wakeLockRef.current?.release();
      wakeLockRef.current = null;
    } catch {
      // ignore
    }
  };

  const uploadSingle = async (item: QueuedFile) => {
    const controller = new AbortController();
    updateItem(item.localId, {
      status: 'hashing',
      errorMessage: '',
      abortController: controller,
    });

    let hash = item.fileHash;
    let sessionId = item.sessionId;
    try {
      if (!hash) {
        hash = await computeFileSha256(item.file);
        const savedSession = getSavedUploadCheckpoint(hash);
        if (savedSession) sessionId = savedSession;
        updateItem(item.localId, { fileHash: hash, sessionId, status: 'uploading' });
      } else {
        updateItem(item.localId, { status: 'uploading' });
      }

      if (!item.firestoreSessionCreated) {
        await upsertUploadSession(
          {
            id: sessionId,
            uploaderUid: currentMember.uid,
            uploaderName: currentMember.displayName,
            filename: item.file.name,
            mimeType: item.file.type || (item.mediaType === 'video' ? 'video/mp4' : 'image/jpeg'),
            fileSize: item.file.size,
            fileHash: hash,
            totalChunks: item.totalChunks,
            uploadedChunks: 0,
            status: 'uploading',
            errorMessage: '',
            memoryId: '',
          },
          true
        );
        updateItem(item.localId, { firestoreSessionCreated: true });
      }

      const completed = await uploadFileResumable({
        file: item.file,
        sessionId,
        fileHash: hash,
        memoryDate: item.memoryDate || getTodayIso(),
        allowDuplicate: allowDuplicates,
        signal: controller.signal,
        onProgress: (uploadedChunks, totalChunks, percent) => {
          updateItem(item.localId, {
            uploadedChunks,
            totalChunks,
            progress: percent,
            status: 'uploading',
          });
        },
      });

      const memoryId = safeId('mem');
      const savedMemory = await createMemoryRecord(
        {
          id: memoryId,
          originalFilename: completed.originalFilename,
          title: item.title.trim() || completed.originalFilename,
          description: item.description.trim(),
          mediaType: completed.mediaType,
          mimeType: completed.mimeType,
          storageProvider: completed.storageProvider,
          driveFileId: completed.driveFileId,
          contentPath: completed.contentPath,
          thumbnailPath: completed.thumbnailPath,
          fileHash: completed.fileHash,
          fileSize: completed.fileSize,
          durationSec: completed.durationSec,
          width: completed.width,
          height: completed.height,
          uploaderUid: currentMember.uid,
          uploaderName: currentMember.displayName,
          uploaderPhotoURL: currentMember.photoURL,
          memoryDate: item.memoryDate || getTodayIso(),
          year: completed.year,
          month: completed.month,
        },
        currentMember
      );

      await upsertUploadSession(
        {
          id: sessionId,
          uploaderUid: currentMember.uid,
          uploaderName: currentMember.displayName,
          filename: item.file.name,
          mimeType: completed.mimeType,
          fileSize: completed.fileSize,
          fileHash: completed.fileHash,
          totalChunks: item.totalChunks,
          uploadedChunks: item.totalChunks,
          status: 'completed',
          errorMessage: '',
          memoryId,
        },
        false
      );

      updateItem(item.localId, {
        status: 'completed',
        progress: 100,
        errorMessage: '',
      });

      onUploaded(savedMemory);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload interrupted.';
      const isPaused = message.toLowerCase().includes('paused');
      updateItem(item.localId, {
        status: isPaused ? 'paused' : 'failed',
        errorMessage: message,
      });

      await upsertUploadSession(
        {
          id: sessionId,
          uploaderUid: currentMember.uid,
          uploaderName: currentMember.displayName,
          filename: item.file.name,
          mimeType: item.file.type || 'application/octet-stream',
          fileSize: item.file.size,
          fileHash: hash,
          totalChunks: item.totalChunks,
          uploadedChunks: item.uploadedChunks,
          status: isPaused ? 'paused' : 'failed',
          errorMessage: message,
          memoryId: '',
        },
        false
      );

      if (!isPaused) {
        await createNotification({
          type: 'upload_failed',
          title: 'Upload interrupted',
          message: `"${item.file.name}" paused: ${message.slice(0, 120)}`,
          actorUid: currentMember.uid,
          actorName: currentMember.displayName,
          recipientScope: currentMember.uid,
          relatedId: sessionId,
        });
      }
    }
  };

  const handleUploadAll = async () => {
    const pending = queue.filter((i) => i.status === 'ready' || i.status === 'paused' || i.status === 'failed');
    if (pending.length === 0 || isProcessing) return;
    setIsProcessing(true);
    await acquireWakeLock();
    try {
      for (const item of pending) {
        await uploadSingle(item);
      }
    } finally {
      await releaseWakeLock();
      setIsProcessing(false);
    }
  };

  const totalProgress = queue.length
    ? Math.round(queue.reduce((acc, item) => acc + item.progress, 0) / queue.length)
    : 0;
  const completedCount = queue.filter((i) => i.status === 'completed').length;
  const pendingCount = queue.filter((i) => i.status === 'ready' || i.status === 'paused' || i.status === 'failed').length;

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[var(--text-primary)]">Upload memories</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Uploading as <span className="font-medium text-[var(--text-primary)]">{currentMember.displayName}</span>
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <HardDrive className="w-4 h-4 shrink-0" />
          <span>
            {storageMode === 'google_drive'
              ? `Destination: Google Drive · ${driveFolderName}`
              : 'Destination: Local Server Vault'}
          </span>
        </div>
      </div>

      {/* Dropzone & Mobile Picker */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
        }}
        className={`surface-card rounded-[28px] p-7 sm:p-10 text-center space-y-5 border-2 border-dashed transition-colors ${
          isDragging
            ? 'border-[#B55D77] bg-[#FCEBF2]/60 dark:bg-[#3A242E]/60'
            : 'border-[#DFB8C7] dark:border-[#593A48]'
        }`}
      >
        <div className="w-16 h-16 rounded-2xl bg-[#FCEBF2] dark:bg-[#3B2630] text-[#B55D77] dark:text-[#F4B9CF] mx-auto flex items-center justify-center">
          <UploadCloud className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-3xl font-semibold">Add photos or videos</h2>
          <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
            Select one or multiple files in original quality. Large videos upload in resumable chunks so a brief drop never loses your progress.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="btn-pastel rounded-full px-6 py-3 text-sm font-semibold inline-flex items-center gap-2 min-h-[48px] w-full sm:w-auto justify-center"
          >
            <UploadCloud className="w-4 h-4" />
            Choose from gallery
          </button>
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="rounded-full px-6 py-3 text-sm font-semibold bg-[var(--surface-cream)] text-[var(--text-primary)] inline-flex items-center gap-2 min-h-[48px] w-full sm:w-auto justify-center hover:opacity-90"
          >
            <Camera className="w-4 h-4" />
            Capture photo or video
          </button>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Supported: JPG, JPEG, PNG, WEBP, HEIC, GIF, MP4, MOV, WEBM · Up to 2 GB per file
        </p>

        <input
          ref={galleryInputRef}
          type="file"
          multiple
          accept={ACCEPTED_TYPES}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*,video/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {/* Default memory date & duplicate option */}
      {queue.length > 0 && (
        <div className="surface-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-2">
              Default date
              <input
                type="date"
                value={globalDate}
                onChange={(e) => setGlobalDate(e.target.value)}
                className="rounded-xl bg-[var(--surface-cream)] px-3 py-2 text-xs text-[var(--text-primary)] min-h-[40px]"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowDuplicates}
                onChange={(e) => setAllowDuplicates(e.target.checked)}
                className="accent-[#B55D77] w-4 h-4 rounded"
              />
              Allow duplicate files
            </label>
          </div>

          <div className="flex items-center gap-3">
            {completedCount > 0 && pendingCount === 0 && (
              <button
                type="button"
                onClick={onGoGallery}
                className="rounded-full px-5 py-2.5 text-sm font-semibold bg-[var(--surface-cream)] text-[var(--text-primary)] min-h-[44px]"
              >
                Open gallery
              </button>
            )}
            <button
              type="button"
              disabled={isProcessing || pendingCount === 0}
              onClick={handleUploadAll}
              className="btn-pastel rounded-full px-6 py-2.5 text-sm font-semibold min-h-[44px] whitespace-nowrap"
            >
              {isProcessing ? `Uploading (${totalProgress}%)` : `Upload ${pendingCount} ${pendingCount === 1 ? 'file' : 'files'}`}
            </button>
          </div>
        </div>
      )}

      {/* Overall progress bar */}
      {queue.length > 1 && (isProcessing || completedCount > 0) && (
        <div className="surface-card rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-[var(--text-secondary)]">
              Total progress · {completedCount} of {queue.length} complete
            </span>
            <span className="text-[#B55D77] dark:text-[#F4B9CF] tabular-nums">{totalProgress}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-[var(--surface-cream)] overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#EFA9C3] to-[#B55D77]"
              initial={{ width: 0 }}
              animate={{ width: `${totalProgress}%` }}
              transition={{ duration: 0.25 }}
            />
          </div>
        </div>
      )}

      {/* Queued file cards */}
      <AnimatePresence initial={false}>
        <div className="space-y-4">
          {queue.map((item) => (
            <motion.div
              key={item.localId}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="surface-card rounded-2xl p-4 sm:p-5 grid sm:grid-cols-12 gap-4 items-start"
            >
              <div className="sm:col-span-3 aspect-[4/3] rounded-xl overflow-hidden bg-[#F2E5EB] dark:bg-[#312128] relative">
                {item.mediaType === 'video' ? (
                  <video src={item.previewUrl} className="w-full h-full object-cover" muted playsInline />
                ) : (
                  <img
                    src={item.previewUrl}
                    alt={item.title || item.file.name}
                    className="w-full h-full object-cover"
                  />
                )}
                <span className="absolute bottom-2 left-2 rounded-full bg-black/60 text-white px-2 py-0.5 text-[10px] font-medium inline-flex items-center gap-1">
                  {item.mediaType === 'video' ? <Film className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                  {formatBytes(item.file.size)}
                </span>
              </div>

              <div className="sm:col-span-9 space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-[var(--text-muted)] truncate">{item.file.name}</p>
                    <p className="text-xs mt-0.5">
                      {item.status === 'ready' && <span className="text-[var(--text-secondary)]">Ready to upload</span>}
                      {item.status === 'hashing' && <span className="text-[#B55D77]">Checking for duplicates...</span>}
                      {item.status === 'uploading' && (
                        <span className="text-[#B55D77] dark:text-[#F4B9CF] tabular-nums">
                          Uploading chunk {item.uploadedChunks}/{item.totalChunks} ({item.progress}%)
                        </span>
                      )}
                      {item.status === 'paused' && <span className="text-[#9E6A2D]">Paused — progress saved</span>}
                      {item.status === 'completed' && (
                        <span className="inline-flex items-center gap-1 text-[#2E7D5B] dark:text-[#7AD3A8] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Saved to family vault
                        </span>
                      )}
                      {item.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 text-[#B23A58] dark:text-[#F5A8BC] font-medium">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Upload interrupted
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.status === 'uploading' && (
                      <button
                        type="button"
                        onClick={() => item.abortController?.abort()}
                        aria-label="Pause upload"
                        className="w-9 h-9 rounded-full bg-[var(--surface-cream)] flex items-center justify-center hover:opacity-80"
                      >
                        <Pause className="w-4 h-4" />
                      </button>
                    )}
                    {(item.status === 'failed' || item.status === 'paused') && (
                      <button
                        type="button"
                        onClick={() => uploadSingle(item)}
                        aria-label="Retry or resume upload"
                        className="w-9 h-9 rounded-full bg-[#FCEBF2] text-[#B55D77] flex items-center justify-center"
                      >
                        {item.status === 'paused' ? <Play className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
                      </button>
                    )}
                    {item.status !== 'uploading' && (
                      <button
                        type="button"
                        onClick={() => removeItem(item.localId)}
                        aria-label="Remove file"
                        className="w-9 h-9 rounded-full hover:bg-[var(--surface-cream)] flex items-center justify-center text-[var(--text-muted)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {item.status !== 'completed' && (
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) => updateItem(item.localId, { title: e.target.value })}
                      maxLength={BLUEPRINT_LIMITS.titleMax}
                      placeholder="Memory title (optional)"
                      className="sm:col-span-2 rounded-xl bg-[var(--surface-cream)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[#D981A0]/40 min-h-[42px]"
                    />
                    <input
                      type="date"
                      value={item.memoryDate}
                      onChange={(e) => updateItem(item.localId, { memoryDate: e.target.value })}
                      className="rounded-xl bg-[var(--surface-cream)] px-3 py-2 text-xs text-[var(--text-primary)] min-h-[42px]"
                    />
                    <textarea
                      value={item.description}
                      onChange={(e) => updateItem(item.localId, { description: e.target.value })}
                      maxLength={BLUEPRINT_LIMITS.descriptionMax}
                      rows={2}
                      placeholder="Add a short story or caption (optional)"
                      className="sm:col-span-3 rounded-xl bg-[var(--surface-cream)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[#D981A0]/40"
                    />
                  </div>
                )}

                {(item.status === 'uploading' || item.status === 'completed' || item.status === 'paused' || item.status === 'failed') && (
                  <div className="space-y-1.5">
                    <div className="h-2 rounded-full bg-[var(--surface-cream)] overflow-hidden">
                      <motion.div
                        className={`h-full rounded-full ${
                          item.status === 'completed'
                            ? 'bg-[#48A87A]'
                            : item.status === 'failed'
                              ? 'bg-[#C85470]'
                              : 'bg-gradient-to-r from-[#EFA9C3] to-[#B55D77]'
                        }`}
                        animate={{ width: `${item.progress}%` }}
                        transition={{ duration: 0.2 }}
                      />
                    </div>
                    {item.errorMessage && (
                      <p className="text-xs text-[#A63350] dark:text-[#F5A8BC]">{item.errorMessage}</p>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      </AnimatePresence>

      {/* Mobile background upload note */}
      <p className="text-xs text-[var(--text-muted)] text-center leading-relaxed max-w-lg mx-auto">
        Keep this screen open while large videos transfer. On mobile browsers, interrupted chunks are preserved safely on the server so you can resume right where you left off.
      </p>
    </div>
  );
};
