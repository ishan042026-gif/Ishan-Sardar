# Ishan Memorys Security Specification

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unspecified document path denies read and write access.
2. **Verified Admin Identity**: Admin privileges require `request.auth != null`, `request.auth.token.email_verified == true`, and matching email (`ishan042026@gmail.com`) or existence in `/admins/{uid}`.
3. **PII Isolation**: User email addresses reside exclusively in `/memberPrivate/{uid}`, readable only by the owner (`request.auth.uid == uid`) or admin. Non-PII family cards live in `/familyMembers/{uid}`.
4. **No Self-Role Escalation**: A non-admin creating `/familyMembers/{uid}` must set `role == 'member'` and cannot self-promote to `'admin'` or bypass `'blocked'` status.
5. **Active Member Gate**: Only `active` family members or admins can list or read `/memories`, create memories, or toggle likes.
6. **Immutable Provenance**: Once created, `uploaderUid`, `fileHash`, `storageProvider`, `driveFileId`, and `createdAt` on `/memories/{memoryId}` cannot be altered by non-admins.
7. **Atomic Likes**: Heart likes in `/memories/{memoryId}/likes/{uid}` require matching `uid == request.auth.uid` and an atomic `likesCount` update on the parent memory.
8. **Upload Session Privacy**: Users can only read/write their own `/uploadSessions/{sessionId}`; admins can inspect all sessions (including failed uploads).
9. **Audit Log Confidentiality**: Only admins can read `/activityLogs/{logId}`. Logs are append-only by authenticated verified users for their own actions (`actorUid == request.auth.uid`).

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Admin Spoofing (Unverified Email)**: Signed-in user with `email: 'ishan042026@gmail.com'` and `email_verified: false` attempts to update `/config/settings` → `PERMISSION_DENIED`.
2. **Self-Promotion to Admin**: New user creates `/familyMembers/{uid}` with `role: 'admin'` → `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Active user updates `/familyMembers/{uid}` with extra field `isVerified: true` → `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Active member reads `/memberPrivate/{otherUid}` → `PERMISSION_DENIED`.
5. **Blocked Member Gallery Read**: User with `/familyMembers/{uid}.status == 'blocked'` reads `/memories/{id}` → `PERMISSION_DENIED`.
6. **Memory Ownership Spoofing**: Member creates `/memories/{id}` with `uploaderUid: 'someoneElse'` → `PERMISSION_DENIED`.
7. **Immutable Field Tampering**: Uploader updates `/memories/{id}` changing `fileHash` or `createdAt` → `PERMISSION_DENIED`.
8. **Oversized ID Poisoning**: Client writes to `/memories/{1500_char_id}` → `PERMISSION_DENIED`.
9. **Value Poisoning on Title**: Uploader updates `title` to a 5,000-character string → `PERMISSION_DENIED`.
10. **Cross-User Session Read**: Member lists/reads another member's `/uploadSessions/{sessionId}` → `PERMISSION_DENIED`.
11. **Member Reading Audit Logs**: Non-admin reads `/activityLogs` → `PERMISSION_DENIED`.
12. **Forged Notification Actor**: Member creates `/notifications/{id}` with `actorUid: 'adminUid'` → `PERMISSION_DENIED`.
