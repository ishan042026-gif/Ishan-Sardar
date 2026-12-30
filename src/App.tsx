import React, { useEffect, useState, useCallback, useRef } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'framer-motion';
import {
  Home,
  Images,
  UploadCloud,
  Users,
  User as UserIcon,
  Bell,
  ShieldCheck,
  WifiOff,
  Clock,
  Ban,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import {
  auth,
  onAuthStateChanged,
  signInWithGoogle,
  logoutUser,
  testConnection,
  OWNER_ADMIN_EMAIL,
  User,
} from './lib/firebase';
import {
  fetchPublicConfig,
  getStreamTicket,
  clearStreamTicket,
  deleteServerMedia,
} from './lib/api';
import {
  registerOrLoadMember,
  listFamilyMembers,
  subscribeMemories,
  updateMemoryDetails,
  deleteMemoryRecord,
  checkUserLiked,
  toggleMemoryLike,
  listNotifications,
  markNotificationsRead,
  updateMemberPreferences,
  DEFAULT_VAULT_SETTINGS,
} from './lib/vaultDb';
import type {
  AppTab,
  FamilyMember,
  MemberPrivate,
  MemoryItem,
  NotificationItem,
  PublicServerConfig,
  ThemePreference,
  VaultSettings,
} from './lib/types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LogoMark } from './components/LogoMark';
import { Avatar } from './components/Avatar';
import { SplashScreen, OnboardingAndSignIn } from './components/SplashAndOnboarding';
import { HomeDashboard } from './components/HomeDashboard';
import { GalleryView } from './components/GalleryView';
import { UploadView } from './components/UploadView';
import { FamilyView } from './components/FamilyView';
import { ProfileView } from './components/ProfileView';
import { AdminDashboard } from './components/AdminDashboard';
import { MediaLightbox } from './components/MediaLightbox';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { useOnlineStatus } from './hooks/usePWAInstall';

export function AppContent() {
  const isOnline = useOnlineStatus();
  const [showSplash, setShowSplash] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [publicConfig, setPublicConfig] = useState<PublicServerConfig | null>(null);
  const [currentMember, setCurrentMember] = useState<FamilyMember | null>(null);
  const [privateProfile, setPrivateProfile] = useState<MemberPrivate | null>(null);
  const [settings, setSettings] = useState<VaultSettings>(DEFAULT_VAULT_SETTINGS);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loadingMemories, setLoadingMemories] = useState(true);
  const [streamTicket, setStreamTicket] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const [lightboxList, setLightboxList] = useState<MemoryItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number>(-1);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  // Apply theme preference to root html
  useEffect(() => {
    const pref = currentMember?.themePreference || 'blush';
    const root = document.documentElement;
    root.classList.remove('dark', 'theme-ivory');
    if (pref === 'rose-dark') root.classList.add('dark');
    if (pref === 'ivory') root.classList.add('theme-ivory');
  }, [currentMember?.themePreference]);

  // Splash & startup checks
  useEffect(() => {
    testConnection();
    fetchPublicConfig().then(setPublicConfig).catch(() => {});
    const timer = window.setTimeout(() => setShowSplash(false), 950);
    return () => window.clearTimeout(timer);
  }, []);

  const loadMemberSession = useCallback(async (user: User) => {
    setAuthError(null);
    const { member, privateProfile: priv, settings: loadedSettings } = await registerOrLoadMember(user);
    setCurrentMember(member);
    setPrivateProfile(priv);
    setSettings(loadedSettings);

    if (member.status === 'active' || member.role === 'admin') {
      const ticket = await getStreamTicket();
      setStreamTicket(ticket);
      const isAdminFlag = Boolean(user.emailVerified && (user.email || '').toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase()) || member.role === 'admin';
      const [famList, notifs] = await Promise.all([
        listFamilyMembers().catch(() => [member]),
        listNotifications(isAdminFlag, user.uid).catch(() => []),
      ]);
      setMembers(famList);
      setNotifications(notifs);
    } else {
      setStreamTicket(null);
    }
  }, []);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await loadMemberSession(user);
        } catch (err) {
          console.error('Session initialization failed:', err);
          setAuthError('Could not load your family profile. Please refresh and sign in again.');
        }
      } else {
        setCurrentMember(null);
        setPrivateProfile(null);
        setMembers([]);
        setMemories([]);
        setNotifications([]);
        setStreamTicket(null);
        clearStreamTicket();
        setLoadingMemories(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadMemberSession]);

  // Refresh signed media ticket periodically while active
  useEffect(() => {
    if (!currentMember || currentMember.status !== 'active') return;
    const interval = window.setInterval(async () => {
      const fresh = await getStreamTicket();
      if (fresh) setStreamTicket(fresh);
    }, 50 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [currentMember?.uid, currentMember?.status]);

  // Live memories subscription for authorized active family members
  useEffect(() => {
    if (!authReady || !currentMember || (currentMember.status !== 'active' && currentMember.role !== 'admin')) {
      setLoadingMemories(false);
      return;
    }
    setLoadingMemories(true);
    const unsub = subscribeMemories(
      120,
      (items) => {
        setMemories(items);
        setLoadingMemories(false);
      },
      () => {
        setLoadingMemories(false);
      }
    );
    return unsub;
  }, [authReady, currentMember?.uid, currentMember?.status, currentMember?.role]);

  // Check liked state when opening lightbox item
  useEffect(() => {
    const item = lightboxIndex >= 0 ? lightboxList[lightboxIndex] : null;
    if (!item || !currentMember) return;
    if (likedMap[item.id] !== undefined) return;
    checkUserLiked(item.id, currentMember.uid).then((liked) => {
      setLikedMap((prev) => ({ ...prev, [item.id]: liked }));
    });
  }, [lightboxIndex, lightboxList, currentMember?.uid]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google Sign-In error:', err);
      setAuthError('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    clearStreamTicket();
    await logoutUser();
    setActiveTab('home');
    setLightboxIndex(-1);
  };

  const isAdmin = Boolean(
    firebaseUser?.emailVerified &&
      (firebaseUser.email || '').toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase()
  ) || currentMember?.role === 'admin';

  const lastReadMs = privateProfile?.lastReadNotificationsAt?.toMillis?.() || 0;
  const unreadCount = notifications.filter((n) => (n.createdAt?.toMillis?.() || 0) > lastReadMs).length;

  const handleOpenNotifications = async () => {
    setNotifOpen(true);
    if (firebaseUser) {
      const fresh = await listNotifications(isAdmin, firebaseUser.uid).catch(() => notifications);
      setNotifications(fresh);
    }
  };

  const handleMarkAllRead = async () => {
    if (!firebaseUser) return;
    await markNotificationsRead(firebaseUser.uid);
    const now = Date.now();
    setPrivateProfile((prev) =>
      prev
        ? {
            ...prev,
            lastReadNotificationsAt: { toMillis: () => now } as MemberPrivate['lastReadNotificationsAt'],
          }
        : prev
    );
  };

  const handleOpenMemory = (list: MemoryItem[], idx: number) => {
    setLightboxList(list);
    setLightboxIndex(idx);
  };

  const handleToggleLike = async (memory: MemoryItem) => {
    if (!currentMember) return;
    const currentlyLiked = Boolean(likedMap[memory.id]);
    setLikedMap((prev) => ({ ...prev, [memory.id]: !currentlyLiked }));
    setLightboxList((prev) =>
      prev.map((m) =>
        m.id === memory.id
          ? { ...m, likesCount: Math.max(0, m.likesCount + (currentlyLiked ? -1 : 1)) }
          : m
      )
    );
    try {
      await toggleMemoryLike(memory.id, currentMember.uid, currentlyLiked);
    } catch {
      setLikedMap((prev) => ({ ...prev, [memory.id]: currentlyLiked }));
      showToast('Could not update heart reaction.');
    }
  };

  const handleUpdateMemory = async (
    memoryId: string,
    updates: { title: string; description: string; memoryDate: string }
  ) => {
    await updateMemoryDetails(memoryId, updates);
    setLightboxList((prev) =>
      prev.map((m) => (m.id === memoryId ? { ...m, ...updates } : m))
    );
    showToast('Memory details saved.');
  };

  const handleDeleteMemory = async (memory: MemoryItem) => {
    if (!currentMember) return;
    const fileKey = memory.driveFileId || memory.contentPath.split('/').slice(-2, -1)[0] || '';
    if (fileKey) {
      await deleteServerMedia(memory.storageProvider, decodeURIComponent(fileKey)).catch(() => {});
    }
    await deleteMemoryRecord(currentMember.uid, currentMember.displayName, memory);
    setLightboxList((prev) => prev.filter((m) => m.id !== memory.id));
    showToast('Memory deleted.');
  };

  const handleUpdatePrefs = async (prefs: {
    themePreference?: ThemePreference;
    notifyUploads?: boolean;
    privacyShowStats?: boolean;
    deletionRequested?: boolean;
  }) => {
    if (!currentMember) return;
    await updateMemberPreferences(currentMember.uid, prefs);
    setCurrentMember((prev) =>
      prev
        ? {
            ...prev,
            ...(prefs.themePreference !== undefined ? { themePreference: prefs.themePreference } : {}),
            ...(prefs.notifyUploads !== undefined ? { notifyUploads: prefs.notifyUploads } : {}),
          }
        : prev
    );
    setPrivateProfile((prev) =>
      prev
        ? {
            ...prev,
            ...(prefs.privacyShowStats !== undefined ? { privacyShowStats: prefs.privacyShowStats } : {}),
            ...(prefs.deletionRequested !== undefined ? { deletionRequested: prefs.deletionRequested } : {}),
          }
        : prev
    );
    showToast(prefs.deletionRequested ? 'Deletion request sent to admin.' : 'Preferences saved.');
  };

  const handleRefreshMembers = async () => {
    const list = await listFamilyMembers().catch(() => members);
    setMembers(list);
  };

  const navItems: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'gallery', label: 'Gallery', icon: Images },
    { id: 'upload', label: 'Upload', icon: UploadCloud },
    { id: 'family', label: 'Family', icon: Users },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  // Signed-out onboarding experience
  if (authReady && !firebaseUser) {
    return (
      <>
        <AnimatePresence>{showSplash && <SplashScreen />}</AnimatePresence>
        <OnboardingAndSignIn
          onSignIn={handleSignIn}
          isSigningIn={isSigningIn}
          authError={authError}
        />
      </>
    );
  }

  // Loading state while auth initializes
  if (!authReady || !currentMember || !privateProfile) {
    return <SplashScreen />;
  }

  // Access gate for pending or blocked accounts
  if (!isAdmin && currentMember.status !== 'active') {
    const isBlocked = currentMember.status === 'blocked';
    return (
      <div className="min-h-dvh flex items-center justify-center p-6 bg-[var(--surface-canvas)]">
        <div className="surface-card rounded-[28px] p-8 max-w-md w-full text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FCEBF2] dark:bg-[#3B2630] text-[#B55D77] dark:text-[#F4B9CF] flex items-center justify-center">
            {isBlocked ? <Ban className="w-7 h-7" /> : <Clock className="w-7 h-7" />}
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold">
              {isBlocked ? 'Access paused' : 'Waiting for approval'}
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {isBlocked
                ? 'Your access to Ishan Memorys is currently blocked by the family administrator.'
                : 'The family administrator uses approval mode for new members. You will see the gallery as soon as your account is approved.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <button
              type="button"
              onClick={() => firebaseUser && loadMemberSession(firebaseUser)}
              className="btn-pastel rounded-full px-5 py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[44px]"
            >
              <RefreshCw className="w-4 h-4" />
              Check status
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-full px-5 py-2.5 text-sm font-semibold bg-[var(--surface-cream)] inline-flex items-center justify-center gap-2 min-h-[44px]"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      <AnimatePresence>{showSplash && <SplashScreen />}</AnimatePresence>

      {/* Clean 3-zone Top Bar */}
      <header className="sticky top-0 z-30 surface-glass border-b h-14 sm:h-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-6">
          {/* Zone 1: Single-line brand */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#B55D77] rounded-lg"
          >
            <LogoMark size={30} />
            <span className="font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Ishan Memorys
            </span>
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-[#B55D77] dark:text-[#F4B9CF] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="desktopNavUnderline"
                      className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-[#B55D77] dark:bg-[#F4B9CF]"
                    />
                  )}
                </button>
              );
            })}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`relative py-1 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'admin'
                    ? 'text-[#B55D77] dark:text-[#F4B9CF] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin
              </button>
            )}
          </nav>

          {/* Zone 3: Notification bell + profile avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenNotifications}
              aria-label="Open notifications"
              className="relative w-10 h-10 rounded-full flex items-center justify-center hover:bg-[#FCEBF2] dark:hover:bg-[#3A2530] transition-colors"
            >
              <Bell className="w-5 h-5 text-[var(--text-primary)]" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C25C79] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label="Open profile"
              className="rounded-full focus-visible:outline-2 focus-visible:outline-[#B55D77]"
            >
              <Avatar src={currentMember.photoURL} name={currentMember.displayName} size="sm" />
            </button>
          </div>
        </div>
      </header>

      {/* Main workspace content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'home' && (
              <HomeDashboard
                currentMember={currentMember}
                members={members}
                memories={memories}
                streamTicket={streamTicket}
                storageMode={publicConfig?.storageMode || 'local_vault'}
                onNavigate={setActiveTab}
                onOpenMemory={(idx) => handleOpenMemory(memories, idx)}
              />
            )}

            {activeTab === 'gallery' && (
              <GalleryView
                memories={memories}
                loading={loadingMemories}
                streamTicket={streamTicket}
                onOpenMemory={handleOpenMemory}
                onGoUpload={() => setActiveTab('upload')}
              />
            )}

            {activeTab === 'upload' && (
              <UploadView
                currentMember={currentMember}
                storageMode={publicConfig?.storageMode || 'local_vault'}
                driveFolderName={settings.driveFolderName || publicConfig?.driveFolderName || 'Ishan Memorys'}
                onUploaded={(mem) => {
                  setCurrentMember((prev) =>
                    prev
                      ? {
                          ...prev,
                          photoCount: prev.photoCount + (mem.mediaType === 'photo' ? 1 : 0),
                          videoCount: prev.videoCount + (mem.mediaType === 'video' ? 1 : 0),
                          totalCount: prev.totalCount + 1,
                        }
                      : prev
                  );
                  showToast(`Saved "${mem.title || mem.originalFilename}" to the family album.`);
                  handleRefreshMembers();
                }}
                onGoGallery={() => setActiveTab('gallery')}
              />
            )}

            {activeTab === 'family' && (
              <FamilyView members={members} memories={memories} settings={settings} />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                currentMember={currentMember}
                privateProfile={privateProfile}
                isAdmin={isAdmin}
                onUpdatePrefs={handleUpdatePrefs}
                onOpenAdmin={() => setActiveTab('admin')}
                onLogout={handleLogout}
              />
            )}

            {activeTab === 'admin' && isAdmin && (
              <AdminDashboard
                adminMember={currentMember}
                members={members}
                memories={memories}
                settings={settings}
                onRefreshMembers={handleRefreshMembers}
                onSettingsSaved={setSettings}
                onDeleteMemory={handleDeleteMemory}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 surface-glass border-t pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-14 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-colors ${
                  active
                    ? 'text-[#B55D77] dark:text-[#F4B9CF]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline banner */}
      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-5 left-4 z-40 rounded-full bg-[#7A4B2A] text-white px-4 py-2 text-xs font-medium shadow-lg inline-flex items-center gap-2">
          <WifiOff className="w-3.5 h-3.5" />
          Offline — showing cached view
        </div>
      )}

      {/* Toast notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#342129] dark:bg-[#F4B9CF] text-white dark:text-[#2A1720] px-5 py-2.5 text-xs sm:text-sm font-medium shadow-xl whitespace-nowrap"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Notifications slide-over */}
      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={notifications}
        lastReadMs={lastReadMs}
        onMarkAllRead={handleMarkAllRead}
      />

      {/* Fullscreen Lightbox */}
      <MediaLightbox
        memories={lightboxList}
        activeIndex={lightboxIndex}
        streamTicket={streamTicket}
        currentUid={currentMember.uid}
        isAdmin={isAdmin}
        allowDownloads={settings.allowDownloads}
        likedMap={likedMap}
        onClose={() => setLightboxIndex(-1)}
        onNavigate={setLightboxIndex}
        onToggleLike={handleToggleLike}
        onUpdateDetails={handleUpdateMemory}
        onDelete={handleDeleteMemory}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AppContent />
      </MotionConfig>
    </ErrorBoundary>
  );
}
