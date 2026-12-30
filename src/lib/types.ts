import { Timestamp } from 'firebase/firestore';

export type MemberRole = 'admin' | 'member';
export type MemberStatus = 'active' | 'pending' | 'blocked';
export type ThemePreference = 'blush' | 'ivory' | 'rose-dark';
export type MediaType = 'photo' | 'video';
export type StorageProvider = 'google_drive' | 'local_vault';
export type NotificationType =
  | 'member_joined'
  | 'photo_uploaded'
  | 'video_uploaded'
  | 'upload_completed'
  | 'upload_failed'
  | 'access_changed';

export interface VaultSettings {
  autoJoinEnabled: boolean;
  memberLimit: number;
  allowDownloads: boolean;
  driveFolderName: string;
  maxFileSizeMb: number;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface FamilyMember {
  uid: string;
  displayName: string;
  photoURL: string;
  role: MemberRole;
  status: MemberStatus;
  photoCount: number;
  videoCount: number;
  totalCount: number;
  themePreference: ThemePreference;
  notifyUploads: boolean;
  joinedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MemberPrivate {
  uid: string;
  email: string;
  deletionRequested: boolean;
  deletionRequestedAt?: Timestamp;
  privacyShowStats: boolean;
  lastReadNotificationsAt?: Timestamp;
  joinedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MemoryItem {
  id: string;
  originalFilename: string;
  title: string;
  description: string;
  mediaType: MediaType;
  mimeType: string;
  storageProvider: StorageProvider;
  driveFileId: string;
  contentPath: string;
  thumbnailPath: string;
  fileHash: string;
  fileSize: number;
  durationSec: number;
  width: number;
  height: number;
  uploaderUid: string;
  uploaderName: string;
  uploaderPhotoURL: string;
  memoryDate: string;
  year: number;
  month: number;
  likesCount: number;
  uploadedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UploadSessionRecord {
  id: string;
  uploaderUid: string;
  uploaderName: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
  totalChunks: number;
  uploadedChunks: number;
  status: 'uploading' | 'paused' | 'completed' | 'failed';
  errorMessage: string;
  memoryId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  actorUid: string;
  actorName: string;
  recipientScope: string;
  relatedId: string;
  createdAt?: Timestamp;
}

export interface ActivityLog {
  id: string;
  action: string;
  actorUid: string;
  actorName: string;
  targetId: string;
  details: string;
  createdAt?: Timestamp;
}

export type AppTab = 'home' | 'gallery' | 'upload' | 'family' | 'profile' | 'admin';

export interface PublicServerConfig {
  driveConfigured: boolean;
  storageMode: StorageProvider;
  driveFolderName: string;
  chunkSizeBytes: number;
  maxFileSizeBytes: number;
  appUrl: string;
  allowedMimeTypes: string[];
}

export interface AdminStorageStatus {
  adminEmailConfigured: boolean;
  driveStatus: {
    configured: boolean;
    authMode: 'oauth2' | 'service_account' | 'none';
    folderName: string;
    folderId: string | null;
    missingVars: string[];
  };
  localVault: {
    fileCount: number;
    totalBytes: number;
    thumbBytes: number;
  };
  indexedFiles: number;
  driveBackedFiles: number;
  activeTempSessions: number;
  envChecklist: {
    key: string;
    configured: boolean;
    required: boolean;
    note: string;
  }[];
}
