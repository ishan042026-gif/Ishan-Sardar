import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Play, Heart, UploadCloud, Images } from 'lucide-react';
import type { MemoryItem } from '../lib/types';
import { appendTicket } from '../lib/api';
import { formatDuration, formatMemoryDate, MONTH_NAMES } from '../lib/format';

interface GalleryViewProps {
  memories: MemoryItem[];
  loading: boolean;
  streamTicket: string | null;
  onOpenMemory: (filteredList: MemoryItem[], index: number) => void;
  onGoUpload: () => void;
}

const PAGE_SIZE = 18;

export const GalleryView: React.FC<GalleryViewProps> = ({
  memories,
  loading,
  streamTicket,
  onOpenMemory,
  onGoUpload,
}) => {
  const [mediaFilter, setMediaFilter] = useState<'all' | 'photo' | 'video'>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [searchTerm, setSearchTerm] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const years = useMemo(() => {
    const set = new Set(memories.map((m) => String(m.year)).filter(Boolean));
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [memories]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = memories.filter((m) => {
      if (mediaFilter !== 'all' && m.mediaType !== mediaFilter) return false;
      if (yearFilter !== 'all' && String(m.year) !== yearFilter) return false;
      if (monthFilter !== 'all' && String(m.month) !== monthFilter) return false;
      if (q) {
        const hay = `${m.title} ${m.description} ${m.uploaderName} ${m.originalFilename}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const aDate = a.memoryDate || '';
      const bDate = b.memoryDate || '';
      if (aDate !== bDate) return sortOrder === 'newest' ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate);
      const aMs = a.createdAt?.toMillis?.() || 0;
      const bMs = b.createdAt?.toMillis?.() || 0;
      return sortOrder === 'newest' ? bMs - aMs : aMs - bMs;
    });

    return list;
  }, [memories, mediaFilter, yearFilter, monthFilter, sortOrder, searchTerm]);

  const shown = filtered.slice(0, visibleCount);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[var(--text-primary)]">Family gallery</h1>
          <p className="text-sm text-[var(--text-secondary)] tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'memory' : 'memories'} shown
          </p>
        </div>
        <button
          type="button"
          onClick={onGoUpload}
          className="btn-pastel rounded-full px-5 py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap"
        >
          <UploadCloud className="w-4 h-4" />
          Add Memories
        </button>
      </div>

      {/* Filter toolbar */}
      <div className="surface-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Segmented filter buttons */}
          <div className="inline-flex items-center p-1 rounded-full bg-[var(--surface-cream)] self-start">
            {(['all', 'photo', 'video'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setMediaFilter(type);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`px-4 py-2 rounded-full text-xs font-semibold capitalize transition-colors min-h-[36px] whitespace-nowrap ${
                  mediaFilter === type
                    ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {type === 'all' ? 'All' : `${type}s`}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by title or uploader name..."
              className="w-full pl-10 pr-4 py-2.5 rounded-full bg-[var(--surface-cream)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[#D981A0]/40 min-h-[42px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by year"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="rounded-full bg-[var(--surface-cream)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] min-h-[40px] focus:outline-none"
            >
              <option value="all">All years</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="rounded-full bg-[var(--surface-cream)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] min-h-[40px] focus:outline-none"
            >
              <option value="all">All months</option>
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={String(idx + 1)}>
                  {m}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort memories"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              className="rounded-full bg-[var(--surface-cream)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] min-h-[40px] focus:outline-none"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>
      </div>

      {/* Content states */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="surface-card rounded-2xl overflow-hidden animate-pulse">
              <div className="aspect-[4/3] bg-[var(--surface-cream)]" />
              <div className="p-3.5 space-y-2">
                <div className="h-3.5 rounded bg-[var(--surface-cream)] w-3/4" />
                <div className="h-3 rounded bg-[var(--surface-cream)] w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card rounded-[28px] p-8 sm:p-12 text-center max-w-xl mx-auto space-y-5">
          <div className="aspect-[4/3] max-w-xs mx-auto rounded-2xl overflow-hidden bg-[#F2E5EB] dark:bg-[#312128]">
            <img
              src="/src/assets/images/empty_gallery_keepsake_1798630227751.jpg"
              alt="Empty keepsake scrapbook"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-3xl font-semibold">
              {memories.length === 0 ? 'No memories yet' : 'No matching memories'}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {memories.length === 0
                ? 'Upload your first family photo or video to begin building your shared album.'
                : 'Try adjusting your filters or clearing your search query.'}
            </p>
          </div>
          {memories.length === 0 ? (
            <button
              type="button"
              onClick={onGoUpload}
              className="btn-pastel rounded-full px-6 py-3 text-sm font-semibold inline-flex items-center gap-2 min-h-[46px]"
            >
              <UploadCloud className="w-4 h-4" />
              Upload Photos or Videos
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMediaFilter('all');
                setYearFilter('all');
                setMonthFilter('all');
                setSearchTerm('');
              }}
              className="rounded-full px-5 py-2.5 text-sm font-semibold bg-[var(--surface-cream)] min-h-[44px]"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="columns-2 sm:columns-3 lg:columns-4 gap-4 space-y-4">
            {shown.map((item, idx) => {
              const thumbSrc = appendTicket(item.thumbnailPath || item.contentPath, streamTicket);
              const aspectClass =
                item.height > item.width && item.width > 0 ? 'aspect-[3/4]' : 'aspect-[4/3]';
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: Math.min(idx * 0.025, 0.25) }}
                  onClick={() => onOpenMemory(filtered, idx)}
                  className="break-inside-avoid w-full group surface-card rounded-2xl overflow-hidden text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[#B55D77]"
                >
                  <div className={`relative ${aspectClass} bg-[#F2E5EB] dark:bg-[#312128] overflow-hidden`}>
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={item.title || item.originalFilename}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[var(--text-muted)]">
                        <Images className="w-6 h-6" />
                      </div>
                    )}

                    {item.mediaType === 'video' && (
                      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent flex items-center justify-center">
                        <span className="w-10 h-10 rounded-full bg-white/90 text-[#342129] flex items-center justify-center shadow">
                          <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
                        </span>
                        {item.durationSec > 0 && (
                          <span className="absolute bottom-2 right-2 text-[11px] font-medium text-white bg-black/55 px-2 py-0.5 rounded-full tabular-nums">
                            {formatDuration(item.durationSec)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="p-3 space-y-1">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {item.title || item.originalFilename}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 flex-wrap">
                      <span className="truncate max-w-[110px]">{item.uploaderName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatMemoryDate(item.memoryDate)}</span>
                      {item.likesCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-0.5 tabular-nums text-[#B55D77] dark:text-[#F4B9CF]">
                            <Heart className="w-3 h-3" fill="currentColor" />
                            {item.likesCount}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </motion.button>
              );
            })}
          </div>

          {visibleCount < filtered.length && (
            <div className="text-center pt-4">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="rounded-full px-6 py-3 text-sm font-semibold bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-cream)] min-h-[46px]"
              >
                Load more ({filtered.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
