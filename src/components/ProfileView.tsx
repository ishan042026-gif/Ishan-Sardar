import React, { useState } from 'react';
import { LogOut, ShieldCheck, Trash2, CheckCircle2 } from 'lucide-react';
import type { FamilyMember, MemberPrivate, ThemePreference } from '../lib/types';
import { formatTimestamp } from '../lib/format';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';
import { ConfirmDialog } from './ConfirmDialog';

interface ProfileViewProps {
  currentMember: FamilyMember;
  privateProfile: MemberPrivate;
  isAdmin: boolean;
  onUpdatePrefs: (prefs: {
    themePreference?: ThemePreference;
    notifyUploads?: boolean;
    privacyShowStats?: boolean;
    deletionRequested?: boolean;
  }) => Promise<void>;
  onOpenAdmin: () => void;
  onLogout: () => Promise<void>;
}

const THEMES: { id: ThemePreference; label: string; swatch: string }[] = [
  { id: 'blush', label: 'Blush Pink', swatch: 'bg-[#F4B9CF]' },
  { id: 'ivory', label: 'Warm Ivory', swatch: 'bg-[#EFE3D7]' },
  { id: 'rose-dark', label: 'Evening Rose', swatch: 'bg-[#36222B]' },
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentMember,
  privateProfile,
  isAdmin,
  onUpdatePrefs,
  onOpenAdmin,
  onLogout,
}) => {
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleRequestDeletion = async () => {
    setBusy(true);
    try {
      await onUpdatePrefs({ deletionRequested: true });
      setConfirmDeleteOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-7 max-w-3xl mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="font-display text-4xl font-semibold text-[var(--text-primary)]">Profile &amp; settings</h1>
        <PWAInstallButton compact />
      </div>

      {/* Member card */}
      <section className="surface-card rounded-[28px] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <Avatar src={currentMember.photoURL} name={currentMember.displayName} size="xl" />
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-3xl font-semibold text-[var(--text-primary)] truncate">
              {currentMember.displayName}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] truncate">{privateProfile.email}</p>
            <p className="text-xs text-[var(--text-muted)]">
              {isAdmin ? 'Family Administrator' : 'Family Member'} · Joined {formatTimestamp(currentMember.joinedAt)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 pt-5 border-t border-[var(--border-hairline)] text-center">
          <div>
            <p className="font-display text-3xl font-semibold tabular-nums">{currentMember.photoCount}</p>
            <p className="text-xs text-[var(--text-muted)]">Photos</p>
          </div>
          <div>
            <p className="font-display text-3xl font-semibold tabular-nums">{currentMember.videoCount}</p>
            <p className="text-xs text-[var(--text-muted)]">Videos</p>
          </div>
          <div>
            <p className="font-display text-3xl font-semibold text-[#B55D77] dark:text-[#F4B9CF] tabular-nums">
              {currentMember.totalCount}
            </p>
            <p className="text-xs text-[var(--text-muted)]">Contributions</p>
          </div>
        </div>
      </section>

      {/* Theme preference */}
      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-2xl font-semibold">Appearance</h3>
          <p className="text-xs text-[var(--text-muted)]">Choose the tone that feels warmest for your album</p>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {THEMES.map((theme) => {
            const active = currentMember.themePreference === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onUpdatePrefs({ themePreference: theme.id })}
                className={`rounded-2xl p-3.5 text-left transition-all border min-h-[72px] flex flex-col justify-between ${
                  active
                    ? 'border-[#B55D77] dark:border-[#F4B9CF] bg-[#FCEBF2]/55 dark:bg-[#3A242E]/70'
                    : 'border-[var(--border-hairline)] hover:bg-[var(--surface-cream)]'
                }`}
              >
                <span className={`w-6 h-6 rounded-full border border-black/10 ${theme.swatch}`} />
                <span className="text-xs font-semibold text-[var(--text-primary)]">{theme.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Preferences */}
      <section className="surface-card rounded-2xl divide-y divide-[var(--border-hairline)]">
        <label className="px-6 py-4 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-semibold">Upload notifications</p>
            <p className="text-xs text-[var(--text-muted)]">Show alerts when family members add new photos or videos</p>
          </div>
          <input
            type="checkbox"
            checked={currentMember.notifyUploads}
            onChange={(e) => onUpdatePrefs({ notifyUploads: e.target.checked })}
            className="w-5 h-5 accent-[#B55D77]"
          />
        </label>

        <label className="px-6 py-4 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-semibold">Share contribution count</p>
            <p className="text-xs text-[var(--text-muted)]">Display your upload totals in the family tracker</p>
          </div>
          <input
            type="checkbox"
            checked={privateProfile.privacyShowStats}
            onChange={(e) => onUpdatePrefs({ privacyShowStats: e.target.checked })}
            className="w-5 h-5 accent-[#B55D77]"
          />
        </label>
      </section>

      {/* Admin shortcut & account actions */}
      <section className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        {isAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="btn-pastel rounded-full px-6 py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[46px]"
          >
            <ShieldCheck className="w-4 h-4" />
            Admin Dashboard
          </button>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="rounded-full px-6 py-3 text-sm font-semibold bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-cream)] inline-flex items-center justify-center gap-2 min-h-[46px]"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>

        {privateProfile.deletionRequested ? (
          <span className="inline-flex items-center gap-2 text-xs text-[#2E7D5B] dark:text-[#7AD3A8] px-3 py-2">
            <CheckCircle2 className="w-4 h-4" />
            Account deletion request sent to admin
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="sm:ml-auto rounded-full px-5 py-3 text-sm font-medium text-[#A63350] dark:text-[#F5A8BC] hover:bg-[#FCE8EE] dark:hover:bg-[#3F202B] inline-flex items-center justify-center gap-2 min-h-[46px]"
          >
            <Trash2 className="w-4 h-4" />
            Request account deletion
          </button>
        )}
      </section>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Request account deletion?"
        description="Your family administrator will be notified to remove your profile and revoke access. Existing shared family photos remain safe unless deleted separately."
        confirmLabel="Send request"
        destructive
        busy={busy}
        onConfirm={handleRequestDeletion}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
};
