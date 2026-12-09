import React from 'react';
import { formatFirestoreFriendlyError } from '../firebase';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  constructor(props: React.PropsWithChildren) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('AXIAR ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      const readable = formatFirestoreFriendlyError(
        new Error(this.state.message),
        'A cloud database permission or connectivity error occurred. Try reloading or signing in again.'
      );

      return (
        <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl nomus-surface border p-6">
            <h1 className="text-xl font-semibold tracking-tight">AXIAR encountered an issue</h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">{readable}</p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
              >
                Reload AXIAR
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    const keysToKeep = new Set(['nomus_theme', 'axiar_lang_onboarding_done_v1']);
                    for (let i = localStorage.length - 1; i >= 0; i--) {
                      const k = localStorage.key(i);
                      if (k && !keysToKeep.has(k)) localStorage.removeItem(k);
                    }
                  } catch {
                    // Ignore storage errors
                  }
                  window.location.reload();
                }}
                className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium hover:border-[var(--accent)] transition-colors cursor-pointer"
              >
                Reset Cache &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
