import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { FamilyMember, MemoryItem, VaultSettings } from '../lib/types';
import { formatTimestamp } from '../lib/format';
import { Avatar } from './Avatar';

interface FamilyViewProps {
  members: FamilyMember[];
  memories: MemoryItem[];
  settings: VaultSettings;
}

type TimeRange = 'all' | 'month' | 'year';

export const FamilyView: React.FC<FamilyViewProps> = ({ members, memories, settings }) => {
  const [range, setRange] = useState<TimeRange>('all');

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const filteredMemories = useMemo(() => {
    return memories.filter((m) => {
      if (range === 'all') return true;
      const d = m.uploadedAt?.toDate?.() || m.createdAt?.toDate?.();
      const y = d ? d.getFullYear() : m.year;
      const mo = d ? d.getMonth() + 1 : m.month;
      if (range === 'year') return y === currentYear;
      return y === currentYear && mo === currentMonth;
    });
  }, [memories, range, currentYear, currentMonth]);

  const contributorStats = useMemo(() => {
    const active = members.filter((m) => m.status === 'active');
    return active
      .map((member) => {
        if (range === 'all') {
          const memPhotos = filteredMemories.filter((x) => x.uploaderUid === member.uid && x.mediaType === 'photo').length;
          const memVideos = filteredMemories.filter((x) => x.uploaderUid === member.uid && x.mediaType === 'video').length;
          const photos = Math.max(member.photoCount, memPhotos);
          const videos = Math.max(member.videoCount, memVideos);
          return { member, photos, videos, total: photos + videos };
        }
        const photos = filteredMemories.filter((x) => x.uploaderUid === member.uid && x.mediaType === 'photo').length;
        const videos = filteredMemories.filter((x) => x.uploaderUid === member.uid && x.mediaType === 'video').length;
        return { member, photos, videos, total: photos + videos };
      })
      .sort((a, b) => b.total - a.total);
  }, [members, filteredMemories, range]);

  const totalFamilyContributions = contributorStats.reduce((sum, r) => sum + r.total, 0);
  const chartData = contributorStats.map((r) => ({
    name: r.member.displayName.split(' ')[0] || r.member.displayName,
    Photos: r.photos,
    Videos: r.videos,
  }));

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[var(--text-primary)]">
            Family &amp; contributions
          </h1>
          <p className="text-sm text-[var(--text-secondary)] tabular-nums">
            {contributorStats.length} of {settings.memberLimit} active member slots · {totalFamilyContributions} contributions
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-full bg-[var(--surface-cream)] self-start">
          {(
            [
              { id: 'all', label: 'All time' },
              { id: 'year', label: 'This year' },
              { id: 'month', label: 'This month' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors min-h-[36px] whitespace-nowrap ${
                range === opt.id
                  ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Contribution Chart */}
      {chartData.length > 0 && (
        <section className="surface-card rounded-[24px] p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold">Uploads by family member</h2>
              <p className="text-xs text-[var(--text-muted)]">Photos and videos shared in the selected period</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D981A0]" />
                Photos
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#8C4759]" />
                Videos
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(140,71,89,0.12)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#846875', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#846875', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid rgba(140,71,89,0.15)',
                    backgroundColor: 'var(--surface-card)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="Photos" fill="#D981A0" radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Bar dataKey="Videos" fill="#8C4759" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Contribution Cards */}
      <section className="space-y-4">
        <h2 className="font-display text-3xl font-semibold">Family directory</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {contributorStats.map(({ member, photos, videos, total }) => (
            <div key={member.uid} className="surface-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <Avatar src={member.photoURL} name={member.displayName} size="lg" />
                <div className="min-w-0">
                  <p className="text-base font-semibold text-[var(--text-primary)] truncate">
                    {member.displayName}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {member.role === 'admin' ? 'Family Admin' : 'Family Member'} · Joined {formatTimestamp(member.joinedAt)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--border-hairline)] text-center">
                <div>
                  <p className="font-display text-2xl font-semibold tabular-nums">{photos}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Photos</p>
                </div>
                <div>
                  <p className="font-display text-2xl font-semibold tabular-nums">{videos}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Videos</p>
                </div>
                <div>
                  <p className="font-display text-2xl font-semibold text-[#B55D77] dark:text-[#F4B9CF] tabular-nums">{total}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Total</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
