import React, { useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all min-h-[44px] whitespace-nowrap shrink-0 ${
          compact
            ? 'px-4 py-2 text-xs bg-[#FCEBF2] text-[#8C4759] dark:bg-[#3A2530] dark:text-[#F4B9CF] hover:brightness-97'
            : 'px-5 py-2.5 text-sm btn-pastel'
        }`}
      >
        <Download className="w-4 h-4" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold bg-[#FCEBF2] text-[#8C4759] dark:bg-[#3A2530] dark:text-[#F4B9CF] min-h-[44px] whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Install on iPhone
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[#26141C]/45 backdrop-blur-xs"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="surface-card rounded-3xl p-6 max-w-sm w-full space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-2xl font-semibold">Add to Home Screen</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-[var(--surface-cream)]"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                Install Ishan Memorys on your iPhone or iPad for instant album access:
              </p>
              <ol className="space-y-3 text-sm text-[var(--text-primary)]">
                <li className="flex items-center gap-3">
                  <Share className="w-5 h-5 text-[#B55D77] shrink-0" />
                  <span>Tap the Share button in Safari.</span>
                </li>
                <li className="flex items-center gap-3">
                  <PlusSquare className="w-5 h-5 text-[#B55D77] shrink-0" />
                  <span>Scroll down and select Add to Home Screen.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="btn-pastel w-full rounded-full py-3 text-sm font-semibold min-h-[44px]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
