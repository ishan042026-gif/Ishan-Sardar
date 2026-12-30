import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  HardDrive,
  Trash2,
  UserCheck,
  Ban,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Save,
} from 'lucide-react';
import type {
  ActivityLog,
  AdminStorageStatus,
  FamilyMember,
  MemberPrivate,
  MemoryItem,
  UploadSessionRecord,
  VaultSettings,
} from '../lib/types';
import { fetchAdminStorageStatus, testDriveConnection } from '../lib/api';
import {
  listActivityLogs,
  listMemberPrivateEmails,
  listUploadSessions,
  removeFamilyMember,
  saveVaultSettings,
  updateMemberStatus,
} from '../lib/vaultDb';
import { formatBytes, formatDateTime, formatTimestamp } from '../lib/format';
import { Avatar } from './Avatar';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminDashboardProps {
  adminMember: FamilyMember;
  members: FamilyMember[];
  memories: MemoryItem[];
  settings: VaultSettings;
  onRefreshMembers: () => Promise<void>;
  onSettingsSaved: (next: VaultSettings) => void;
  onDeleteMemory: (memory: MemoryItem) => Promise<void>;
}

type AdminSection = 'members' | 'storage' | 'uploads' | 'logs';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminMember,
  members,
  memories,
  settings,
  onRefreshMembers,
  onSettingsSaved,
  onDeleteMemory,
}) => {
  const [section, setSection] = useState<AdminSection>('members');
  const [privateMap, setPrivateMap] = useState<Record<string, MemberPrivate>>({});
  const [storageStatus, setStorageStatus] = useState<AdminStorageStatus | null>(null);
  const [driveTestResult, setDriveTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingDrive, setTestingDrive] = useState(false);
  const [sessions, setSessions] = useState<UploadSessionRecord[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);

  const [autoJoin, setAutoJoin] = useState(settings.autoJoinEnabled);
  const [memberLimit, setMemberLimit] = useState(settings.memberLimit);
  const [allowDownloads, setAllowDownloads] = useState(settings.allowDownloads);
  const [driveFolderName, setDriveFolderName] = useState(settings.driveFolderName);

  const [memberToRemove, setMemberToRemove] = useState<FamilyMember | null>(null);
  const [memoryToDelete, setMemoryToDelete] = useState<MemoryItem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAutoJoin(settings.autoJoinEnabled);
    setMemberLimit(settings.memberLimit);
    setAllowDownloads(settings.allowDownloads);
    setDriveFolderName(settings.driveFolderName);
  }, [settings]);

  useEffect(() => {
    listMemberPrivateEmails().then(setPrivateMap).catch(() => {});
    fetchAdminStorageStatus().then(setStorageStatus).catch(() => {});
    listUploadSessions(true, adminMember.uid).then(setSessions).catch(() => {});
    listActivityLogs().then(setLogs).catch(() => {});
  }, [adminMember.uid]);

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setSettingsMessage(null);
    try {
      const next: VaultSettings = {
        autoJoinEnabled: autoJoin,
        memberLimit: Math.max(1, Math.min(500, Number(memberLimit) || 10)),
        allowDownloads,
        driveFolderName: driveFolderName.trim() || 'Ishan Memorys',
        maxFileSizeMb: settings.maxFileSizeMb || 2048,
        updatedBy: adminMember.uid,
      };
      await saveVaultSettings(adminMember.uid, adminMember.displayName, next);
      onSettingsSaved(next);
      setSettingsMessage('Vault policy saved.');
    } catch {
      setSettingsMessage('Could not save settings. Please try again.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestDrive = async () => {
    setTestingDrive(true);
    setDriveTestResult(null);
    try {
      const res = await testDriveConnection();
      if (res.connected) {
        setDriveTestResult({
          ok: true,
          message: `Connected to Google Drive folder "${res.folderName}" (${res.authMode}).`,
        });
      } else {
        setDriveTestResult({
          ok: false,
          message: res.error || 'Could not connect to Google Drive.',
        });
      }
    } catch (err) {
      setDriveTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingDrive(false);
    }
  };

  const handleChangeMemberStatus = async (target: FamilyMember, status: FamilyMember['status']) => {
    await updateMemberStatus(adminMember.uid, adminMember.displayName, target.uid, status);
    await onRefreshMembers();
  };

  const handleRemoveMember = async () => {
    if (!memberToRemove) return;
    setBusy(true);
    try {
      await removeFamilyMember(adminMember.uid, adminMember.displayName, memberToRemove.uid, memberToRemove.displayName);
      setMemberToRemove(null);
      await onRefreshMembers();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMemoryConfirmed = async () => {
    if (!memoryToDelete) return;
    setBusy(true);
    try {
      await onDeleteMemory(memoryToDelete);
      setMemoryToDelete(null);
    } finally {
      setBusy(false);
    }
  };

  const totalStorageBytes = memories.reduce((sum, m) => sum + (m.fileSize || 0), 0);
  const failedSessions = sessions.filter((s) => s.status === 'failed' || s.status === 'paused');

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#B55D77] dark:text-[#F4B9CF]">
            <ShieldCheck className="w-4 h-4" />
            Administrator Console
          </div>
          <h1 className="font-display text-4xl font-semibold">Vault administration</h1>
        </div>
        <div className="text-xs text-[var(--text-muted)] tabular-nums">
          {members.length} members · {memories.length} items · {formatBytes(totalStorageBytes)} used
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--surface-cream)] overflow-x-auto max-w-full self-start w-fit">
        {(
          [
            { id: 'members', label: 'Members & Policy' },
            { id: 'storage', label: 'Google Drive' },
            { id: 'uploads', label: `Media & Failures (${failedSessions.length})` },
            { id: 'logs', label: 'Activity Logs' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
              section === tab.id
                ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {section === 'members' && (
        <div className="space-y-6">
          {/* Access policy */}
          <section className="surface-card rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-2xl font-semibold">Access policy</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="space-y-1.5 text-xs font-medium text-[var(--text-secondary)]">
                Member limit
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={memberLimit}
                  onChange={(e) => setMemberLimit(Number(e.target.value))}
                  className="w-full rounded-xl bg-[var(--surface-cream)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] tabular-nums"
                />
              </label>

              <label className="space-y-1.5 text-xs font-medium text-[var(--text-secondary)]">
                Central Drive folder
                <input
                  type="text"
                  value={driveFolderName}
                  onChange={(e) => setDriveFolderName(e.target.value)}
                  className="w-full rounded-xl bg-[var(--surface-cream)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </label>

              <label className="flex items-center gap-3 pt-5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoJoin}
                  onChange={(e) => setAutoJoin(e.target.checked)}
                  className="w-5 h-5 accent-[#B55D77]"
                />
                <span>Allow automatic joining</span>
              </label>

              <label className="flex items-center gap-3 pt-5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowDownloads}
                  onChange={(e) => setAllowDownloads(e.target.checked)}
                  className="w-5 h-5 accent-[#B55D77]"
                />
                <span>Allow member downloads</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                className="btn-pastel rounded-full px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-2 min-h-[44px]"
              >
                <Save className="w-4 h-4" />
                {savingSettings ? 'Saving...' : 'Save policy'}
              </button>
              {settingsMessage && (
                <span className="text-xs text-[var(--text-secondary)]">{settingsMessage}</span>
              )}
            </div>
          </section>

          {/* Members table */}
          <section className="surface-card rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--border-hairline)]">
              <h2 className="font-display text-2xl font-semibold">Registered family members</h2>
            </div>
            <div className="divide-y divide-[var(--border-hairline)]">
              {members.map((m) => {
                const priv = privateMap[m.uid];
                const isSelf = m.uid === adminMember.uid;
                return (
                  <div
                    key={m.uid}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Avatar src={m.photoURL} name={m.displayName} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{m.displayName}</p>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {priv?.email || 'Email private'} · Joined {formatTimestamp(m.joinedAt)}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
                          Status: <span className="capitalize font-medium">{m.status}</span> · {m.photoCount} photos · {m.videoCount} videos
                          {priv?.deletionRequested ? ' · Deletion requested' : ''}
                        </p>
                      </div>
                    </div>

                    {!isSelf && (
                      <div className="flex items-center gap-2 shrink-0">
                        {m.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => handleChangeMemberStatus(m, 'active')}
                            className="rounded-full px-3.5 py-2 text-xs font-semibold bg-[#E8F6EE] text-[#286B4D] inline-flex items-center gap-1.5 min-h-[38px]"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Approve
                          </button>
                        )}
                        {m.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleChangeMemberStatus(m, 'blocked')}
                            className="rounded-full px-3.5 py-2 text-xs font-semibold bg-[var(--surface-cream)] text-[var(--text-primary)] inline-flex items-center gap-1.5 min-h-[38px]"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Block
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setMemberToRemove(m)}
                          aria-label={`Remove ${m.displayName}`}
                          className="w-9 h-9 rounded-full hover:bg-[#FCE8EE] text-[#A63350] flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {section === 'storage' && (
        <div className="space-y-6">
          <section className="surface-card rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#FCEBF2] dark:bg-[#3B2630] text-[#B55D77] dark:text-[#F4B9CF] flex items-center justify-center">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-semibold">Central Google Drive storage</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    {storageStatus?.driveStatus.configured
                      ? `Connected via ${storageStatus.driveStatus.authMode} · Folder: ${storageStatus.driveStatus.folderName}`
                      : 'Currently saving to Local Server Vault until Drive secrets are configured'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={testingDrive}
                onClick={handleTestDrive}
                className="btn-pastel rounded-full px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-2 min-h-[44px]"
              >
                <RefreshCw className={`w-4 h-4 ${testingDrive ? 'animate-spin' : ''}`} />
                Test Drive Connection
              </button>
            </div>

            {driveTestResult && (
              <div
                className={`rounded-2xl px-4 py-3 text-sm flex items-center gap-2.5 ${
                  driveTestResult.ok
                    ? 'bg-[#EAF7F0] text-[#26694A] dark:bg-[#1E362C] dark:text-[#86DAB0]'
                    : 'bg-[#FCE8EE] text-[#A63350] dark:bg-[#3F202B] dark:text-[#F5A8BC]'
                }`}
              >
                {driveTestResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{driveTestResult.message}</span>
              </div>
            )}

            <div className="grid sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--border-hairline)]">
              <div>
                <p className="text-xs text-[var(--text-muted)]">Indexed media files</p>
                <p className="font-display text-3xl font-semibold tabular-nums">{storageStatus?.indexedFiles ?? memories.length}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-muted)]">Drive-backed files</p>
                <p className="font-display text-3xl font-semibold tabular-nums">{storageStatus?.driveBackedFiles ?? 0}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-muted)]">Local vault disk usage</p>
                <p className="font-display text-3xl font-semibold tabular-nums">
                  {formatBytes(storageStatus?.localVault.totalBytes ?? 0)}
                </p>
              </div>
            </div>
          </section>

          <section className="surface-card rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-2xl font-semibold">Server environment checklist</h3>
            <p className="text-sm text-[var(--text-secondary)]">
              Add these secrets in Settings → Secrets (or your hosting environment variables) so every family member uploads straight to the central owner’s Google Drive folder without repeated prompts.
            </p>
            <div className="divide-y divide-[var(--border-hairline)]">
              {(storageStatus?.envChecklist || []).map((item) => (
                <div key={item.key} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-mono font-medium text-[var(--text-primary)]">{item.key}</p>
                    <p className="text-xs text-[var(--text-muted)]">{item.note}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      item.configured ? 'text-[#286B4D] dark:text-[#7AD3A8]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {item.configured ? 'Configured' : 'Not set'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {section === 'uploads' && (
        <div className="space-y-6">
          <section className="surface-card rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--border-hairline)]">
              <h2 className="font-display text-2xl font-semibold">Failed or paused uploads</h2>
            </div>
            {failedSessions.length === 0 ? (
              <p className="px-6 py-8 text-sm text-[var(--text-secondary)]">No failed upload sessions recorded.</p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {failedSessions.map((s) => (
                  <div key={s.id} className="px-6 py-4 space-y-1">
                    <p className="text-sm font-semibold">
                      {s.filename} · <span className="text-[#A63350] capitalize">{s.status}</span>
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {s.uploaderName} · {s.uploadedChunks}/{s.totalChunks} chunks · {formatDateTime(s.updatedAt)}
                    </p>
                    {s.errorMessage && <p className="text-xs text-[#A63350]">{s.errorMessage}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="surface-card rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--border-hairline)]">
              <h2 className="font-display text-2xl font-semibold">All uploaded media</h2>
            </div>
            {memories.length === 0 ? (
              <p className="px-6 py-8 text-sm text-[var(--text-secondary)]">No media uploaded yet.</p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {memories.map((mem) => (
                  <div key={mem.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{mem.title || mem.originalFilename}</p>
                      <p className="text-xs text-[var(--text-muted)] truncate tabular-nums">
                        {mem.uploaderName} · {mem.mediaType} · {formatBytes(mem.fileSize)} · {mem.storageProvider === 'google_drive' ? 'Google Drive' : 'Local vault'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMemoryToDelete(mem)}
                      aria-label={`Delete ${mem.title || mem.originalFilename}`}
                      className="w-9 h-9 rounded-full hover:bg-[#FCE8EE] text-[#A63350] flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {section === 'logs' && (
        <section className="surface-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-hairline)]">
            <h2 className="font-display text-2xl font-semibold">System activity logs</h2>
          </div>
          {logs.length === 0 ? (
            <p className="px-6 py-8 text-sm text-[var(--text-secondary)]">No audit events recorded yet.</p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {logs.map((log) => (
                <div key={log.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {log.actorName} · {log.action.replace(/_/g, ' ')}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">{log.details}</p>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] whitespace-nowrap">{formatDateTime(log.createdAt)}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title="Remove family member?"
        description={
          memberToRemove
            ? `${memberToRemove.displayName} will lose access to Ishan Memorys immediately.`
            : ''
        }
        confirmLabel="Remove"
        destructive
        busy={busy}
        onConfirm={handleRemoveMember}
        onCancel={() => setMemberToRemove(null)}
      />

      <ConfirmDialog
        open={Boolean(memoryToDelete)}
        title="Delete memory?"
        description={
          memoryToDelete
            ? `"${memoryToDelete.title || memoryToDelete.originalFilename}" will be deleted from the album and storage.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={handleDeleteMemoryConfirmed}
        onCancel={() => setMemoryToDelete(null)}
      />
    </div>
  );
};
