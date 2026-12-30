import React, { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Heart,
  Download,
  Trash2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Pencil,
  Check,
  HardDrive,
} from 'lucide-react';
import type { MemoryItem } from '../lib/types';
import { appendTicket } from '../lib/api';
import { formatBytes, formatDateTime, formatDuration, formatMemoryDate, BLUEPRINT_LIMITS } from '../lib/format';
import { Avatar } from './Avatar';
import { ConfirmDialog } from './ConfirmDialog';

interface MediaLightboxProps {
  memories: MemoryItem[];
  activeIndex: number;
  streamTicket: string | null;
  currentUid: string;
  isAdmin: boolean;
  allowDownloads: boolean;
  likedMap: Record<string, boolean>;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onToggleLike: (memory: MemoryItem) => Promise<void>;
  onUpdateDetails: (memoryId: string, updates: { title: string; description: string; memoryDate: string }) => Promise<void>;
  onDelete: (memory: MemoryItem) => Promise<void>;
}

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  memories,
  activeIndex,
  streamTicket,
  currentUid,
  isAdmin,
  allowDownloads,
  likedMap,
  onClose,
  onNavigate,
  onToggleLike,
  onUpdateDetails,
  onDelete,
}) => {
  const memory = activeIndex >= 0 ? memories[activeIndex] : null;
  const [zoom, setZoom] = useState(1);
  const [heartBurst, setHeartBurst] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDate, setEditDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const pinchStartRef = useRef<number | null>(null);
  const zoomStartRef = useRef<number>(1);

  useEffect(() => {
    if (!memory) return;
    setZoom(1);
    setEditing(false);
    setEditTitle(memory.title);
    setEditDesc(memory.description);
    setEditDate(memory.memoryDate);
  }, [memory?.id]);

  useEffect(() => {
    if (!memory) return;
    const onKey = (e: KeyboardEvent) => {
      if (editing || confirmDeleteOpen) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && activeIndex > 0) onNavigate(activeIndex - 1);
      if (e.key === 'ArrowRight' && activeIndex < memories.length - 1) onNavigate(activeIndex + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [memory, activeIndex, memories.length, editing, confirmDeleteOpen, onClose, onNavigate]);

  if (!memory) return null;

  const isLiked = Boolean(likedMap[memory.id]);
  const canManage = isAdmin || memory.uploaderUid === currentUid;
  const mediaUrl = appendTicket(memory.contentPath, streamTicket);
  const downloadUrl = appendTicket(
    memory.contentPath.replace(/\/view$/, '/download'),
    streamTicket,
    { filename: memory.originalFilename }
  );

  const handleLikeClick = async () => {
    setHeartBurst(true);
    setTimeout(() => setHeartBurst(false), 500);
    await onToggleLike(memory);
  };

  const handleSaveEdit = async () => {
    setSaving(true);
    try {
      await onUpdateDetails(memory.id, {
        title: editTitle,
        description: editDesc,
        memoryDate: editDate || memory.memoryDate,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(memory);
      setConfirmDeleteOpen(false);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartRef.current = Math.hypot(dx, dy);
      zoomStartRef.current = zoom;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const next = Math.max(1, Math.min(3.5, zoomStartRef.current * (dist / pinchStartRef.current)));
      setZoom(next);
    }
  };

  const handleTouchEnd = () => {
    pinchStartRef.current = null;
  };

  return (
    <AnimatePresence>
      <motion.div
        key={memory.id}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-50 bg-[#1B0F15]/95 text-white flex flex-col lg:flex-row"
      >
        {/* Top bar for mobile */}
        <div className="flex items-center justify-between px-4 py-3 lg:hidden border-b border-white/10">
          <span className="text-xs text-white/75 tabular-nums">
            {activeIndex + 1} / {memories.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main media stage */}
        <div
          className="relative flex-1 min-h-[46vh] flex items-center justify-center overflow-hidden p-3 sm:p-6 select-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {activeIndex > 0 && (
            <button
              type="button"
              onClick={() => onNavigate(activeIndex - 1)}
              aria-label="Previous memory"
              className="absolute left-3 sm:left-5 z-10 w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}

          {memory.mediaType === 'video' ? (
            <video
              key={mediaUrl}
              src={mediaUrl}
              controls
              playsInline
              className="max-h-[78dvh] max-w-full rounded-2xl bg-black shadow-2xl"
            />
          ) : (
            <div className="overflow-auto max-h-full max-w-full flex items-center justify-center">
              <img
                src={mediaUrl}
                alt={memory.title || memory.originalFilename}
                referrerPolicy="no-referrer"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="max-h-[82dvh] max-w-full object-contain rounded-xl transition-transform duration-150"
              />
            </div>
          )}

          {activeIndex < memories.length - 1 && (
            <button
              type="button"
              onClick={() => onNavigate(activeIndex + 1)}
              aria-label="Next memory"
              className="absolute right-3 sm:right-5 z-10 w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}

          {memory.mediaType === 'photo' && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-full bg-black/55 border border-white/15 px-2 py-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                aria-label="Zoom out"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.5).toFixed(1))))}
                aria-label="Zoom in"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {zoom !== 1 && (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  aria-label="Reset zoom"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Metadata & action panel */}
        <aside className="w-full lg:w-[370px] bg-[#281820] border-t lg:border-t-0 lg:border-l border-white/10 p-6 flex flex-col gap-5 max-h-[48dvh] lg:max-h-dvh overflow-y-auto">
          <div className="hidden lg:flex items-center justify-between">
            <span className="text-xs text-white/65 tabular-nums">
              Memory {activeIndex + 1} of {memories.length}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close viewer"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-3">
            <Avatar src={memory.uploaderPhotoURL} name={memory.uploaderName} size="md" />
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{memory.uploaderName}</p>
              <p className="text-xs text-white/65">
                {formatMemoryDate(memory.memoryDate)}
              </p>
            </div>
          </div>

          {editing ? (
            <div className="space-y-3">
              <div>
                <label className="text-xs text-white/70 block mb-1">Title</label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.titleMax}
                  className="w-full rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#F4B9CF]"
                />
              </div>
              <div>
                <label className="text-xs text-white/70 block mb-1">Description</label>
                <textarea
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.descriptionMax}
                  rows={3}
                  className="w-full rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#F4B9CF]"
                />
              </div>
              <div>
                <label className="text-xs text-white/70 block mb-1">Memory date</label>
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#F4B9CF]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveEdit}
                  className="btn-pastel rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
                >
                  <Check className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-full px-4 py-2 text-xs font-medium bg-white/10 hover:bg-white/15 min-h-[40px]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <h2 className="font-display text-3xl font-semibold leading-tight">
                {memory.title || memory.originalFilename}
              </h2>
              {memory.description ? (
                <p className="text-sm text-white/80 leading-relaxed">{memory.description}</p>
              ) : (
                <p className="text-sm text-white/50 italic">No caption added.</p>
              )}
            </div>
          )}

          {/* Action bar */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={handleLikeClick}
              className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold min-h-[44px] transition-colors ${
                isLiked
                  ? 'bg-[#F4B9CF] text-[#2D1821]'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <motion.span
                animate={heartBurst ? { scale: [1, 1.4, 1] } : { scale: 1 }}
                transition={{ duration: 0.35 }}
              >
                <Heart className="w-4 h-4" fill={isLiked ? 'currentColor' : 'none'} />
              </motion.span>
              <span className="tabular-nums">{memory.likesCount}</span>
            </button>

            {allowDownloads && (
              <a
                href={downloadUrl}
                download={memory.originalFilename}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium bg-white/10 hover:bg-white/20 min-h-[44px]"
              >
                <Download className="w-4 h-4" />
                Download
              </a>
            )}

            {canManage && !editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                aria-label="Edit details"
                className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}

            {canManage && (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                aria-label="Delete memory"
                className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#B94662]/30 hover:bg-[#B94662]/55 text-[#FFD2DE]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Unboxed clean metadata */}
          <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs pt-4 border-t border-white/10">
            <div>
              <dt className="text-white/55">File name</dt>
              <dd className="text-white/90 truncate mt-0.5">{memory.originalFilename}</dd>
            </div>
            <div>
              <dt className="text-white/55">Size</dt>
              <dd className="text-white/90 tabular-nums mt-0.5">{formatBytes(memory.fileSize)}</dd>
            </div>
            <div>
              <dt className="text-white/55">Media type</dt>
              <dd className="text-white/90 capitalize mt-0.5">
                {memory.mediaType}
                {memory.durationSec > 0 ? ` · ${formatDuration(memory.durationSec)}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-white/55">Uploaded</dt>
              <dd className="text-white/90 mt-0.5">{formatDateTime(memory.uploadedAt || memory.createdAt)}</dd>
            </div>
            <div className="col-span-2 flex items-center gap-2 text-white/75 pt-1">
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              <span>
                {memory.storageProvider === 'google_drive'
                  ? `Stored in central Google Drive (${memory.year}/${String(memory.month).padStart(2, '0')})`
                  : 'Stored in server local vault (connect Google Drive in Admin)'}
              </span>
            </div>
          </dl>
        </aside>

        <ConfirmDialog
          open={confirmDeleteOpen}
          title="Delete this memory?"
          description={`"${memory.title || memory.originalFilename}" will be permanently removed from the family album and central storage.`}
          confirmLabel="Delete"
          destructive
          busy={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmDeleteOpen(false)}
        />
      </motion.div>
    </AnimatePresence>
  );
};
