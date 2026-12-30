import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Heart, ArrowRight, ShieldCheck, UploadCloud, Users } from 'lucide-react';
import { LogoMark } from './LogoMark';
import { PWAInstallButton } from './PWAInstallButton';

interface SplashAndOnboardingProps {
  onSignIn: () => Promise<void>;
  isSigningIn: boolean;
  authError: string | null;
}

const SLIDES = [
  {
    image: '/src/assets/images/onboarding_share_memories_1798630227478.jpg',
    title: 'Share family memories',
    description:
      'Every birthday, Sunday dinner, and quiet moment gathered together in one private album only your family can open.',
    icon: Users,
  },
  {
    image: '/src/assets/images/onboarding_upload_moments_1798630227483.jpg',
    title: 'Upload photos and videos',
    description:
      'Select from your phone gallery or camera in full quality with resumable uploads built for mobile networks.',
    icon: UploadCloud,
  },
  {
    image: '/src/assets/images/hero_family_album_1798630224524.jpg',
    title: 'Preserved together in one vault',
    description:
      'All uploads flow directly into your family’s central Google Drive collection organized by year and month.',
    icon: ShieldCheck,
  },
];

const FLOATING_HEARTS = [
  { left: '8%', top: '16%', size: 16, delay: 0 },
  { left: '86%', top: '20%', size: 20, delay: 1.4 },
  { left: '14%', top: '76%', size: 14, delay: 2.2 },
  { left: '82%', top: '72%', size: 18, delay: 0.7 },
  { left: '50%', top: '10%', size: 12, delay: 3.1 },
];

export const GoogleSignInButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ onClick, disabled, label = 'Sign in with Google' }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="gsi-material-button w-full sm:w-auto"
  >
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
    <span>{disabled ? 'Signing in...' : label}</span>
  </button>
);

export const SplashScreen: React.FC = () => (
  <motion.div
    initial={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
    className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 bg-gradient-to-br from-[#FBE7EF] via-[#FDF8F5] to-[#F4DAE3] dark:from-[#261820] dark:via-[#1D1419] dark:to-[#2C1C24]"
  >
    {FLOATING_HEARTS.map((h, idx) => (
      <Heart
        key={idx}
        aria-hidden="true"
        className="absolute text-[#DF94B0]/35 animate-gentle-float pointer-events-none"
        style={{
          left: h.left,
          top: h.top,
          width: h.size,
          height: h.size,
          animationDelay: `${h.delay}s`,
        }}
        fill="currentColor"
      />
    ))}
    <motion.div
      initial={{ scale: 0.88, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col items-center text-center gap-5"
    >
      <LogoMark size={76} className="shadow-xl shadow-[#D981A0]/25 rounded-[22px]" />
      <div className="space-y-2">
        <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[var(--text-primary)]">
          Ishan Memorys
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)]">
          Our Memories, Forever Together
        </p>
      </div>
      <div className="w-28 h-1 rounded-full bg-[#EED6DF] dark:bg-[#3A2630] overflow-hidden mt-3">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-[#EFA9C3] to-[#B55D77]"
          initial={{ x: '-100%' }}
          animate={{ x: '100%' }}
          transition={{ duration: 1.25, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>
    </motion.div>
  </motion.div>
);

export const OnboardingAndSignIn: React.FC<SplashAndOnboardingProps> = ({
  onSignIn,
  isSigningIn,
  authError,
}) => {
  const [step, setStep] = useState<'welcome' | 'tour'>('welcome');
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    if (step !== 'tour') return;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [step]);

  const currentSlide = SLIDES[slideIndex];
  const SlideIcon = currentSlide.icon;

  return (
    <div className="min-h-dvh relative overflow-hidden bg-gradient-to-br from-[#FCF2F6] via-[#FDF8F5] to-[#F6E9EE] dark:from-[#21151B] dark:via-[#1D1419] dark:to-[#291A22]">
      {/* Subtle floating hearts */}
      {FLOATING_HEARTS.map((h, idx) => (
        <Heart
          key={idx}
          aria-hidden="true"
          className="absolute text-[#E39BB6]/30 animate-gentle-float pointer-events-none"
          style={{
            left: h.left,
            top: h.top,
            width: h.size,
            height: h.size,
            animationDelay: `${h.delay}s`,
          }}
          fill="currentColor"
        />
      ))}

      {/* Clean Top Bar */}
      <header className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <LogoMark size={34} />
          <span className="font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Ishan Memorys
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton compact />
          {step === 'welcome' && (
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="hidden sm:inline-flex items-center px-5 py-2 rounded-full text-sm font-semibold text-[#8C4759] dark:text-[#F4B9CF] hover:bg-[#FCEBF2] dark:hover:bg-[#3A2530] transition-colors min-h-[44px] whitespace-nowrap shrink-0"
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      <main className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8 py-8 lg:py-14">
        <AnimatePresence mode="wait">
          {step === 'welcome' ? (
            <motion.section
              key="welcome"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch"
            >
              {/* Left editorial intro */}
              <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                <p className="text-sm font-medium text-[#B55D77] dark:text-[#F4B9CF]">
                  Private family memory vault
                </p>
                <h1 className="font-display text-5xl sm:text-6xl lg:text-[4rem] leading-[1.06] font-semibold tracking-tight text-[var(--text-primary)]">
                  Our Memories, Forever Together.
                </h1>
                <p className="text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed max-w-xl">
                  Sign in with your Gmail account to browse, upload, and preserve every cherished family photo and video in one shared collection.
                </p>

                {authError && (
                  <p className="text-sm text-[#A63350] dark:text-[#F5A8BC] bg-[#FCE8EE] dark:bg-[#3F202B] rounded-2xl px-4 py-3">
                    {authError}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                  <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} />
                  <button
                    type="button"
                    onClick={() => setStep('tour')}
                    className="inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-[var(--text-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-cream)] transition-colors min-h-[48px] whitespace-nowrap shrink-0"
                  >
                    Get Started
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--text-muted)] pt-2">
                  <span>Private Google Sign-In</span>
                  <span aria-hidden="true">·</span>
                  <span>Central Family Vault</span>
                  <span aria-hidden="true">·</span>
                  <span>Installable on Phone &amp; Desktop</span>
                </div>
              </div>

              {/* Right framed hero photography */}
              <div className="lg:col-span-6">
                <div className="surface-card rounded-[28px] p-3 sm:p-4 h-full flex flex-col">
                  <div className="relative flex-1 min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] rounded-[20px] overflow-hidden bg-[#F3E6EB] dark:bg-[#312128]">
                    <img
                      src="/src/assets/images/hero_family_album_1798630224524.jpg"
                      alt="Open heirloom family photo album with blush pink garden roses"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#24131B]/65 via-transparent to-transparent" />
                    <div className="absolute bottom-5 left-5 right-5 text-white">
                      <p className="font-display text-2xl sm:text-3xl font-medium">Ishan Memorys</p>
                      <p className="text-xs sm:text-sm text-white/85 mt-1">
                        One quiet home for photos and videos across every generation.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </motion.section>
          ) : (
            <motion.section
              key="tour"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-4xl mx-auto space-y-8"
            >
              <div className="surface-card rounded-[28px] overflow-hidden grid md:grid-cols-12 items-stretch">
                <div className="md:col-span-7 relative min-h-[260px] sm:min-h-[340px] bg-[#F3E6EB] dark:bg-[#312128]">
                  <AnimatePresence mode="wait">
                    <motion.img
                      key={currentSlide.image}
                      src={currentSlide.image}
                      alt={currentSlide.title}
                      referrerPolicy="no-referrer"
                      initial={{ opacity: 0, scale: 1.03 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.4 }}
                      className="w-full h-full object-cover absolute inset-0"
                    />
                  </AnimatePresence>
                </div>

                <div className="md:col-span-5 p-7 sm:p-8 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="w-11 h-11 rounded-2xl bg-[#FCEBF2] dark:bg-[#3B2630] flex items-center justify-center text-[#B55D77] dark:text-[#F4B9CF]">
                      <SlideIcon className="w-5 h-5" />
                    </div>
                    <p className="text-xs text-[var(--text-muted)] tabular-nums">
                      Step {slideIndex + 1} of {SLIDES.length}
                    </p>
                    <h2 className="font-display text-3xl font-semibold text-[var(--text-primary)]">
                      {currentSlide.title}
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                      {currentSlide.description}
                    </p>
                  </div>

                  <div className="space-y-5">
                    <div className="flex items-center gap-2">
                      {SLIDES.map((s, idx) => (
                        <button
                          key={s.title}
                          type="button"
                          onClick={() => setSlideIndex(idx)}
                          aria-label={`View step ${idx + 1}`}
                          className={`h-2 rounded-full transition-all ${
                            idx === slideIndex
                              ? 'w-7 bg-[#B55D77] dark:bg-[#F4B9CF]'
                              : 'w-2 bg-[#E9D1DA] dark:bg-[#49313B]'
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex flex-col gap-3">
                      <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} label="Continue with Google" />
                      <button
                        type="button"
                        onClick={() => setStep('welcome')}
                        className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors py-1"
                      >
                        Back to welcome
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {authError && (
                <p className="text-sm text-center text-[#A63350] dark:text-[#F5A8BC] bg-[#FCE8EE] dark:bg-[#3F202B] rounded-2xl px-4 py-3">
                  {authError}
                </p>
              )}
            </motion.section>
          )}
        </AnimatePresence>

        {/* Three-pillar feature row */}
        <section className="grid sm:grid-cols-3 gap-6 pt-12 lg:pt-16">
          {[
            { num: '01.', title: 'Share family memories', text: 'A serene private timeline where authorized family members view every upload together.' },
            { num: '02.', title: 'Upload photos and videos', text: 'Original-quality mobile and desktop uploads with chunked progress and resume support.' },
            { num: '03.', title: 'Central Google Drive vault', text: 'One owner-managed Drive folder organized neatly by year and month—no repeated permissions.' },
          ].map((item) => (
            <div key={item.num} className="space-y-2 border-t border-[var(--border-hairline)] pt-5">
              <p className="text-xs font-semibold text-[#B55D77] dark:text-[#F4B9CF] tabular-nums">{item.num}</p>
              <h3 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{item.title}</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{item.text}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
};
