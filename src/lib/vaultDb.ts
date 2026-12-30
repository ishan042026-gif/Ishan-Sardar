import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  increment,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, OWNER_ADMIN_EMAIL, User } from './firebase';
import type {
  ActivityLog,
  FamilyMember,
  MemberPrivate,
  MemoryItem,
  NotificationItem,
  NotificationType,
  ThemePreference,
  UploadSessionRecord,
  VaultSettings,
} from './types';
import { BLUEPRINT_LIMITS, clampText, safeId } from './format';

export const DEFAULT_VAULT_SETTINGS: VaultSettings = {
  autoJoinEnabled: true,
  memberLimit: 10,
  allowDownloads: true,
  driveFolderName: 'Ishan Memorys',
  maxFileSizeMb: 2048,
  updatedBy: 'system',
};

export async function ensureVaultSettings(uid: string): Promise<VaultSettings> {
  const ref = doc(db, 'config', 'settings');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as VaultSettings;
    }
    return DEFAULT_VAULT_SETTINGS;
  } catch (err) {
    console.warn('Could not read vault settings, using defaults:', err);
    return DEFAULT_VAULT_SETTINGS;
  }
}

export async function saveVaultSettings(
  adminUid: string,
  adminName: string,
  updates: Omit<VaultSettings, 'updatedBy' | 'updatedAt'>
): Promise<void> {
  const ref = doc(db, 'config', 'settings');
  try {
    await setDoc(ref, {
      autoJoinEnabled: Boolean(updates.autoJoinEnabled),
      memberLimit: Math.max(1, Math.min(500, Math.round(updates.memberLimit))),
      allowDownloads: Boolean(updates.allowDownloads),
      driveFolderName: clampText(updates.driveFolderName || 'Ishan Memorys', BLUEPRINT_LIMITS.folderNameMax),
      maxFileSizeMb: Math.max(10, Math.min(5000, Math.round(updates.maxFileSizeMb))),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    await logActivity(adminUid, adminName, 'settings_updated', 'settings', `Auto-join: ${updates.autoJoinEnabled}, Limit: ${updates.memberLimit}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'config/settings');
  }
}

export async function registerOrLoadMember(user: User): Promise<{
  member: FamilyMember;
  privateProfile: MemberPrivate;
  settings: VaultSettings;
  isNew: boolean;
}> {
  const email = (user.email || '').toLowerCase();
  const isOwnerAdmin = Boolean(user.emailVerified && email === OWNER_ADMIN_EMAIL.toLowerCase());
  const settings = await ensureVaultSettings(user.uid);

  const memberRef = doc(db, 'familyMembers', user.uid);
  const privateRef = doc(db, 'memberPrivate', user.uid);

  let existingMember: FamilyMember | null = null;
  let existingPrivate: MemberPrivate | null = null;

  try {
    const [mSnap, pSnap] = await Promise.all([getDoc(memberRef), getDoc(privateRef)]);
    if (mSnap.exists()) existingMember = mSnap.data() as FamilyMember;
    if (pSnap.exists()) existingPrivate = pSnap.data() as MemberPrivate;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `familyMembers/${user.uid}`);
  }

  let isNew = false;

  if (!existingMember) {
    isNew = true;
    const status: FamilyMember['status'] = isOwnerAdmin
      ? 'active'
      : settings.autoJoinEnabled
        ? 'active'
        : 'pending';

    const displayName = clampText(
      user.displayName || email.split('@')[0] || 'Family Member',
      BLUEPRINT_LIMITS.displayNameMax
    );
    const photoURL = (user.photoURL || '').slice(0, 500);

    try {
      await setDoc(memberRef, {
        uid: user.uid,
        displayName,
        photoURL,
        role: isOwnerAdmin ? 'admin' : 'member',
        status,
        photoCount: 0,
        videoCount: 0,
        totalCount: 0,
        themePreference: 'blush',
        notifyUploads: true,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const fresh = await getDoc(memberRef);
      existingMember = fresh.data() as FamilyMember;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `familyMembers/${user.uid}`);
    }

    // Best-effort seed settings doc on very first owner sign-in
    if (isOwnerAdmin) {
      const settingsRef = doc(db, 'config', 'settings');
      try {
        const sSnap = await getDoc(settingsRef);
        if (!sSnap.exists()) {
          await setDoc(settingsRef, {
            autoJoinEnabled: true,
            memberLimit: 10,
            allowDownloads: true,
            driveFolderName: 'Ishan Memorys',
            maxFileSizeMb: 2048,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // non-fatal
      }
    }

    // Notify family & log activity
    try {
      await createNotification({
        type: 'member_joined',
        title: status === 'active' ? 'New family member joined' : 'Access request awaiting approval',
        message:
          status === 'active'
            ? `${displayName} joined Ishan Memorys.`
            : `${displayName} requested access to join the family vault.`,
        actorUid: user.uid,
        actorName: displayName,
        recipientScope: status === 'active' ? 'all' : OWNER_ADMIN_EMAIL,
        relatedId: user.uid,
      });
      await logActivity(user.uid, displayName, 'member_joined', user.uid, `Status: ${status}`);
    } catch {
      // non-fatal
    }
  }

  if (!existingPrivate) {
    try {
      await setDoc(privateRef, {
        uid: user.uid,
        email,
        deletionRequested: false,
        privacyShowStats: true,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const freshPriv = await getDoc(privateRef);
      existingPrivate = freshPriv.data() as MemberPrivate;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `memberPrivate/${user.uid}`);
    }
  }

  return {
    member: existingMember!,
    privateProfile: existingPrivate!,
    settings,
    isNew,
  };
}

export async function listFamilyMembers(): Promise<FamilyMember[]> {
  try {
    const q = query(collection(db, 'familyMembers'), orderBy('joinedAt', 'asc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FamilyMember);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'familyMembers');
  }
}

export async function listMemberPrivateEmails(): Promise<Record<string, MemberPrivate>> {
  try {
    const q = query(collection(db, 'memberPrivate'), limit(150));
    const snap = await getDocs(q);
    const out: Record<string, MemberPrivate> = {};
    snap.docs.forEach((d) => {
      out[d.id] = d.data() as MemberPrivate;
    });
    return out;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'memberPrivate');
  }
}

export async function updateMemberStatus(
  adminUid: string,
  adminName: string,
  targetUid: string,
  status: FamilyMember['status']
): Promise<void> {
  const ref = doc(db, 'familyMembers', targetUid);
  try {
    await updateDoc(ref, { status, updatedAt: serverTimestamp() });
    await createNotification({
      type: 'access_changed',
      title: 'Access permissions updated',
      message: `Your vault access status is now ${status}.`,
      actorUid: adminUid,
      actorName: adminName,
      recipientScope: targetUid,
      relatedId: targetUid,
    });
    await logActivity(adminUid, adminName, 'member_status_changed', targetUid, `Set status to ${status}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `familyMembers/${targetUid}`);
  }
}

export async function removeFamilyMember(
  adminUid: string,
  adminName: string,
  targetUid: string,
  targetName: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'familyMembers', targetUid));
    await deleteDoc(doc(db, 'memberPrivate', targetUid)).catch(() => {});
    await logActivity(adminUid, adminName, 'member_removed', targetUid, `Removed ${targetName}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `familyMembers/${targetUid}`);
  }
}

export async function updateMemberPreferences(
  uid: string,
  prefs: { themePreference?: ThemePreference; notifyUploads?: boolean; privacyShowStats?: boolean; deletionRequested?: boolean }
): Promise<void> {
  if (prefs.themePreference !== undefined || prefs.notifyUploads !== undefined) {
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (prefs.themePreference !== undefined) patch.themePreference = prefs.themePreference;
    if (prefs.notifyUploads !== undefined) patch.notifyUploads = prefs.notifyUploads;
    try {
      await updateDoc(doc(db, 'familyMembers', uid), patch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `familyMembers/${uid}`);
    }
  }

  if (prefs.privacyShowStats !== undefined || prefs.deletionRequested !== undefined) {
    const privPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (prefs.privacyShowStats !== undefined) privPatch.privacyShowStats = prefs.privacyShowStats;
    if (prefs.deletionRequested !== undefined) {
      privPatch.deletionRequested = prefs.deletionRequested;
      if (prefs.deletionRequested) privPatch.deletionRequestedAt = serverTimestamp();
    }
    try {
      await updateDoc(doc(db, 'memberPrivate', uid), privPatch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `memberPrivate/${uid}`);
    }
  }
}

export async function createMemoryRecord(
  memory: Omit<MemoryItem, 'likesCount' | 'uploadedAt' | 'createdAt' | 'updatedAt'>,
  uploader: FamilyMember
): Promise<MemoryItem> {
  const ref = doc(db, 'memories', memory.id);
  const memberRef = doc(db, 'familyMembers', uploader.uid);

  const payload = {
    id: memory.id,
    originalFilename: clampText(memory.originalFilename, BLUEPRINT_LIMITS.filenameMax),
    title: clampText(memory.title, BLUEPRINT_LIMITS.titleMax),
    description: clampText(memory.description, BLUEPRINT_LIMITS.descriptionMax),
    mediaType: memory.mediaType,
    mimeType: memory.mimeType.slice(0, 100),
    storageProvider: memory.storageProvider,
    driveFileId: memory.driveFileId.slice(0, 200),
    contentPath: memory.contentPath.slice(0, 400),
    thumbnailPath: memory.thumbnailPath.slice(0, 400),
    fileHash: memory.fileHash.slice(0, 128),
    fileSize: Math.max(0, Math.round(memory.fileSize)),
    durationSec: Math.max(0, Math.round(memory.durationSec)),
    width: Math.max(0, Math.round(memory.width)),
    height: Math.max(0, Math.round(memory.height)),
    uploaderUid: uploader.uid,
    uploaderName: clampText(uploader.displayName, BLUEPRINT_LIMITS.displayNameMax),
    uploaderPhotoURL: (uploader.photoURL || '').slice(0, 500),
    memoryDate: memory.memoryDate.slice(0, 20),
    year: memory.year,
    month: memory.month,
    likesCount: 0,
    uploadedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(ref, payload);
    batch.update(memberRef, {
      photoCount: increment(memory.mediaType === 'photo' ? 1 : 0),
      videoCount: increment(memory.mediaType === 'video' ? 1 : 0),
      totalCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await createNotification({
      type: memory.mediaType === 'photo' ? 'photo_uploaded' : 'video_uploaded',
      title: memory.mediaType === 'photo' ? 'New family photo added' : 'New family video added',
      message: `${uploader.displayName} shared "${payload.title || payload.originalFilename}".`,
      actorUid: uploader.uid,
      actorName: uploader.displayName,
      recipientScope: 'all',
      relatedId: memory.id,
    });
    await logActivity(
      uploader.uid,
      uploader.displayName,
      'memory_uploaded',
      memory.id,
      `${memory.mediaType} (${memory.storageProvider}) · ${payload.originalFilename}`
    );

    const saved = await getDoc(ref);
    return saved.data() as MemoryItem;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `memories/${memory.id}`);
  }
}

export async function listMemories(maxItems = 120): Promise<MemoryItem[]> {
  try {
    const q = query(collection(db, 'memories'), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MemoryItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'memories');
  }
}

export function subscribeMemories(
  maxItems: number,
  onData: (items: MemoryItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'memories'), orderBy('createdAt', 'desc'), limit(maxItems));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as MemoryItem));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'memories');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateMemoryDetails(
  memoryId: string,
  updates: { title: string; description: string; memoryDate: string }
): Promise<void> {
  const d = new Date(`${updates.memoryDate.slice(0, 10)}T12:00:00Z`);
  const year = Number.isNaN(d.getTime()) ? new Date().getUTCFullYear() : d.getUTCFullYear();
  const month = Number.isNaN(d.getTime()) ? new Date().getUTCMonth() + 1 : d.getUTCMonth() + 1;
  try {
    await updateDoc(doc(db, 'memories', memoryId), {
      title: clampText(updates.title, BLUEPRINT_LIMITS.titleMax),
      description: clampText(updates.description, BLUEPRINT_LIMITS.descriptionMax),
      memoryDate: updates.memoryDate.slice(0, 20),
      year,
      month,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `memories/${memoryId}`);
  }
}

export async function deleteMemoryRecord(
  actorUid: string,
  actorName: string,
  memory: MemoryItem
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'memories', memory.id));
    await logActivity(actorUid, actorName, 'memory_deleted', memory.id, `Deleted ${memory.title || memory.originalFilename}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `memories/${memory.id}`);
  }
}

export async function checkUserLiked(memoryId: string, uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'memories', memoryId, 'likes', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function toggleMemoryLike(
  memoryId: string,
  uid: string,
  currentlyLiked: boolean
): Promise<boolean> {
  const memRef = doc(db, 'memories', memoryId);
  const likeRef = doc(db, 'memories', memoryId, 'likes', uid);
  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(memRef, { likesCount: increment(-1), updatedAt: serverTimestamp() });
    } else {
      batch.set(likeRef, { uid, memoryId, createdAt: serverTimestamp() });
      batch.update(memRef, { likesCount: increment(1), updatedAt: serverTimestamp() });
    }
    await batch.commit();
    return !currentlyLiked;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `memories/${memoryId}/likes/${uid}`);
  }
}

export async function upsertUploadSession(
  record: Omit<UploadSessionRecord, 'createdAt' | 'updatedAt'>,
  isCreate: boolean
): Promise<void> {
  const ref = doc(db, 'uploadSessions', record.id);
  try {
    if (isCreate) {
      await setDoc(ref, {
        ...record,
        filename: clampText(record.filename, BLUEPRINT_LIMITS.filenameMax),
        errorMessage: record.errorMessage.slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        uploadedChunks: record.uploadedChunks,
        totalChunks: record.totalChunks,
        status: record.status,
        errorMessage: record.errorMessage.slice(0, 500),
        memoryId: record.memoryId.slice(0, 128),
        fileHash: record.fileHash.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Upload session sync skipped:', err);
  }
}

export async function listUploadSessions(isAdmin: boolean, uid: string): Promise<UploadSessionRecord[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'uploadSessions'), orderBy('updatedAt', 'desc'), limit(80))
      : query(
          collection(db, 'uploadSessions'),
          where('uploaderUid', '==', uid),
          orderBy('updatedAt', 'desc'),
          limit(40)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UploadSessionRecord);
  } catch (err) {
    console.warn('Could not list upload sessions:', err);
    return [];
  }
}

export async function createNotification(params: {
  type: NotificationType;
  title: string;
  message: string;
  actorUid: string;
  actorName: string;
  recipientScope: string;
  relatedId: string;
}): Promise<void> {
  const id = safeId('ntf');
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      type: params.type,
      title: clampText(params.title, 120),
      message: clampText(params.message, 300),
      actorUid: params.actorUid,
      actorName: clampText(params.actorName, 100),
      recipientScope: params.recipientScope.slice(0, 128),
      relatedId: params.relatedId.slice(0, 128),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Notification create skipped:', err);
  }
}

export async function listNotifications(isAdmin: boolean, uid: string): Promise<NotificationItem[]> {
  try {
    if (isAdmin) {
      const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(50));
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as NotificationItem);
    }
    const [allSnap, personalSnap] = await Promise.all([
      getDocs(query(collection(db, 'notifications'), where('recipientScope', '==', 'all'), limit(40))),
      getDocs(query(collection(db, 'notifications'), where('recipientScope', '==', uid), limit(20))),
    ]);
    const combined = [...allSnap.docs, ...personalSnap.docs].map((d) => d.data() as NotificationItem);
    const dedup = new Map(combined.map((n) => [n.id, n]));
    return Array.from(dedup.values()).sort((a, b) => {
      const at = a.createdAt?.toMillis?.() || 0;
      const bt = b.createdAt?.toMillis?.() || 0;
      return bt - at;
    });
  } catch (err) {
    console.warn('Could not list notifications:', err);
    return [];
  }
}

export async function markNotificationsRead(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'memberPrivate', uid), {
      lastReadNotificationsAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Mark notifications read failed:', err);
  }
}

export async function logActivity(
  actorUid: string,
  actorName: string,
  action: string,
  targetId: string,
  details: string
): Promise<void> {
  const id = safeId('log');
  try {
    await setDoc(doc(db, 'activityLogs', id), {
      id,
      action: clampText(action, 80),
      actorUid,
      actorName: clampText(actorName, 100),
      targetId: targetId.slice(0, 128),
      details: clampText(details, 400),
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

export async function listActivityLogs(): Promise<ActivityLog[]> {
  try {
    const q = query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ActivityLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'activityLogs');
  }
}
