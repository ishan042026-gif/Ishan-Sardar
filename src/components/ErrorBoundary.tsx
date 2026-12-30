import React from 'react';
import { HeartHandshake, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Something unexpected happened while opening the album.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Ishan Memorys boundary caught error:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    let friendly = 'We ran into a brief hiccup loading this view.';
    if (this.state.message.includes('Quota exceeded')) {
      friendly = 'The family database reached its daily free usage limit. Quota resets at midnight Pacific.';
    } else if (this.state.message.includes('permission') || this.state.message.includes('PERMISSION_DENIED')) {
      friendly = 'Your account does not currently have permission for this item. Please ask the family admin to check your access.';
    }

    return (
      <div className="min-h-dvh flex items-center justify-center p-6 bg-[var(--surface-canvas)] text-[var(--text-primary)]">
        <div className="surface-card rounded-3xl p-8 max-w-md w-full text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FCEBF2] dark:bg-[#3B2630] flex items-center justify-center text-[#B55D77] dark:text-[#F4B9CF]">
            <HeartHandshake className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-3xl font-semibold">Pause for a moment</h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{friendly}</p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-pastel rounded-full px-6 py-3 text-sm font-semibold inline-flex items-center gap-2 min-h-[44px]"
          >
            <RefreshCw className="w-4 h-4" />
            Reload Album
          </button>
        </div>
      </div>
    );
  }
}
