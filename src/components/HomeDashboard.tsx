import React from 'react';
import { motion } from 'framer-motion';
import { UploadCloud, Images, Users, Play, Heart } from 'lucide-react';
import type { AppTab, FamilyMember, MemoryItem, StorageProvider } from '../lib/types';
import { appendTicket } from '../lib/api';
import { formatDuration, formatMemoryDate } from '../lib/format';
import { Avatar } from './Avatar';

interface HomeDashboardProps {
  currentMember: FamilyMember;
  members: FamilyMember[];
  memories: MemoryItem[];
  streamTicket: string | null;
  storageMode: StorageProvider;
  onNavigate: (tab: AppTab) => void;
  onOpenMemory: (index: number) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  currentMember,
  members,
  memories,
  streamTicket,
  storageMode,
  onNavigate,
  onOpenMemory,
}) => {
  const firstName = currentMember.displayName.split(' ')[0] || 'Family';
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const activeMembers = members.filter((m) => m.status === 'active');
  const photoCount = memories.filter((m) => m.mediaType === 'photo').length;
  const videoCount = memories.filter((m) => m.mediaType === 'video').length;
  const recentMemories = memories.slice(0, 6);
  const topContributors = [...activeMembers]
    .sort((a, b) => b.totalCount - a.totalCount)
    .slice(0, 4);

  const stats = [
    { label: 'Total memories', value: memories.length },
    { label: 'Photos shared', value: photoCount },
    { label: 'Videos shared', value: videoCount },
    { label: 'Family members', value: activeMembers.length },
  ];

  return (
    <div className="space-y-10 pb-8">
      {/* Welcome hero split */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="grid lg:grid-cols-12 gap-6 items-stretch"
      >
        <div className="lg:col-span-7 surface-card rounded-[28px] p-7 sm:p-9 flex flex-col justify-between gap-7 bg-gradient-to-br from-[var(--surface-card)] via-[var(--surface-card)] to-[#FCEBF2]/60 dark:to-[#3A232E]/50">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[var(--text-muted)]">{todayLabel}</p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[var(--text-primary)] leading-[1.08]">
              Welcome back, {firstName}.
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-xl leading-relaxed">
              {storageMode === 'google_drive'
                ? 'Every photo and video you upload is preserved inside your central Google Drive family vault.'
                : 'Your family vault is ready for uploads. Connect Google Drive in Admin to route new media straight to Drive.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="btn-pastel rounded-full px-6 py-3 text-sm font-semibold inline-flex items-center gap-2 min-h-[46px] whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4" />
              Upload Memory
            </button>
            <button
              type="button"
              onClick={() => onNavigate('gallery')}
              className="rounded-full px-5 py-3 text-sm font-semibold bg-[var(--surface-cream)] text-[var(--text-primary)] hover:opacity-90 transition-opacity inline-flex items-center gap-2 min-h-[46px] whitespace-nowrap"
            >
              <Images className="w-4 h-4" />
              View Gallery
            </button>
            <button
              type="button"
              onClick={() => onNavigate('family')}
              className="rounded-full px-5 py-3 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-cream)] transition-colors inline-flex items-center gap-2 min-h-[46px] whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              Family
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 surface-card rounded-[28px] p-3 overflow-hidden hidden sm:block">
          <div className="relative h-full min-h-[240px] rounded-[20px] overflow-hidden bg-[#F2E5EB] dark:bg-[#312128]">
            <img
              src="/src/assets/images/hero_family_album_1798630224524.jpg"
              alt="Family heirloom album"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#26141C]/65 via-transparent to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 text-white">
              <p className="font-display text-2xl font-medium">Our Memories, Forever Together</p>
              <p className="text-xs text-white/80 mt-0.5 tabular-nums">
                {memories.length} shared moments preserved
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Clean 4-column stats strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {stats.map((stat, idx) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
            className="surface-card rounded-2xl p-5 sm:p-6 space-y-1.5"
          >
            <p className="text-xs text-[var(--text-muted)]">{stat.label}</p>
            <p className="font-display text-4xl font-semibold text-[var(--text-primary)] tabular-nums">
              {stat.value}
            </p>
          </motion.div>
        ))}
      </section>

      {/* Recent uploads gallery preview */}
      <section className="space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[var(--text-primary)]">
              Recently added
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">Latest photos and videos from the family</p>
          </div>
          {memories.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('gallery')}
              className="text-sm font-semibold text-[#B55D77] dark:text-[#F4B9CF] hover:underline whitespace-nowrap min-h-[40px]"
            >
              See all
            </button>
          )}
        </div>

        {recentMemories.length === 0 ? (
          <div className="surface-card rounded-[28px] overflow-hidden grid md:grid-cols-12 items-center">
            <div className="md:col-span-5 h-52 md:h-64 bg-[#F3E6EB] dark:bg-[#312128]">
              <img
                src="/src/assets/images/empty_gallery_keepsake_1798630227751.jpg"
                alt="Empty family scrapbook waiting for first memory"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="md:col-span-7 p-7 sm:p-9 space-y-4">
              <h3 className="font-display text-3xl font-semibold">Start your family story</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed max-w-md">
                Upload your very first photo or video to bring this album to life. Everyone in your family will see it here immediately.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="btn-pastel rounded-full px-6 py-3 text-sm font-semibold inline-flex items-center gap-2 min-h-[46px]"
              >
                <UploadCloud className="w-4 h-4" />
                Upload First Memory
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 sm:gap-5">
            {recentMemories.map((item, idx) => {
              const thumbSrc = appendTicket(item.thumbnailPath || item.contentPath, streamTicket);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenMemory(idx)}
                  className="group surface-card rounded-2xl overflow-hidden text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[#B55D77]"
                >
                  <div className="aspect-[4/3] relative bg-[#F2E5EB] dark:bg-[#322129] overflow-hidden">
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
                        <Images className="w-7 h-7" />
                      </div>
                    )}
                    {item.mediaType === 'video' && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                        <span className="w-11 h-11 rounded-full bg-white/90 text-[#342129] flex items-center justify-center shadow">
                          <Play className="w-5 h-5 ml-0.5" fill="currentColor" />
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {item.title || item.originalFilename}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 truncate">
                      <span>{item.uploaderName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.mediaType === 'video' && item.durationSec > 0 ? formatDuration(item.durationSec) : formatMemoryDate(item.memoryDate)}</span>
                      {item.likesCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-0.5 tabular-nums">
                            <Heart className="w-3 h-3 text-[#C25C79]" fill="currentColor" />
                            {item.likesCount}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Family contribution snapshot */}
      {topContributors.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-3xl font-semibold text-[var(--text-primary)]">
              Family contributions
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('family')}
              className="text-sm font-semibold text-[#B55D77] dark:text-[#F4B9CF] hover:underline whitespace-nowrap"
            >
              Full tracker
            </button>
          </div>
          <div className="surface-card rounded-2xl divide-y divide-[var(--border-hairline)]">
            {topContributors.map((member) => (
              <div key={member.uid} className="px-5 py-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar src={member.photoURL} name={member.displayName} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {member.displayName}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] tabular-nums">
                      {member.photoCount} photos · {member.videoCount} videos
                    </p>
                  </div>
                </div>
                <p className="text-sm font-semibold text-[#B55D77] dark:text-[#F4B9CF] tabular-nums shrink-0">
                  {member.totalCount} total
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
