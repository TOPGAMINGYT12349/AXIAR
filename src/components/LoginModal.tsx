import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  LogIn,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { NomusLogo } from './NomusLogo';

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onDirectDesktopSignIn?: () => Promise<void>;
  onLocalSignIn: (displayName: string) => void;
  signingIn?: boolean;
  error?: string | null;
  gateMessage?: string | null;
  desktopAuthUrl?: string | null;
  onReopenDesktopAuth?: () => void;
}

const EQ_BARS = [0.45, 0.9, 0.65, 1, 0.55, 0.8, 0.4];

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  onClose,
  onSignIn,
  onDirectDesktopSignIn,
  onLocalSignIn,
  signingIn = false,
  error = null,
  gateMessage = null,
  desktopAuthUrl = null,
  onReopenDesktopAuth,
}) => {
  const [localName, setLocalName] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedAuthUrl, setCopiedAuthUrl] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleLocalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = localName.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2) {
      setLocalError('Enter at least 2 characters for your listener name.');
      return;
    }
    setLocalError(null);
    onLocalSignIn(cleaned);
    setLocalName('');
  };

  const isElectron = typeof window !== 'undefined' && Boolean(window.axiarDesktop?.isElectron);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="login-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            key="login-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="nomus-login-heading"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[0_24px_90px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Brand Header */}
            <div className="relative bg-black px-6 pt-7 pb-6 flex flex-col items-center border-b border-white/10 overflow-hidden">
              <motion.div
                aria-hidden="true"
                animate={{ scale: [1, 1.15, 1], opacity: [0.22, 0.36, 0.22] }}
                transition={{ duration: 9, repeat: Infinity, ease: 'linear' }}
                className="pointer-events-none absolute -top-16 -left-12 w-56 h-56 rounded-full bg-gradient-to-tr from-amber-500/30 via-yellow-300/15 to-transparent blur-3xl"
              />

              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1.5 inset-x-0 flex items-end justify-center gap-2 opacity-20"
              >
                {EQ_BARS.map((peak, idx) => (
                  <motion.span
                    key={idx}
                    animate={{
                      height: [8, Math.round(peak * 30), 10, Math.round(peak * 22), 8],
                    }}
                    transition={{
                      duration: 1.6 + idx * 0.18,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="w-1.5 rounded-full bg-gradient-to-t from-amber-500 to-yellow-200"
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close sign in dialog"
                className="absolute top-3.5 right-3.5 z-10 min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={18} aria-hidden="true" />
              </button>

              <div className="relative z-10 mb-2.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-white/10 border border-amber-300/30 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200">
                <Sparkles size={10} aria-hidden="true" />
                AXIAR v7.0
              </div>

              <div className="relative z-10">
                <NomusLogo variant="lockup" size="md" className="border-none py-1" />
              </div>

              <p className="relative z-10 mt-2 text-xs text-white/70 text-center max-w-xs">
                Instant desktop profile or cloud Google sync — built for speed and sound.
              </p>
            </div>

            {/* Sign-in Actions */}
            <div className="p-6 space-y-4">
              <div className="text-center">
                <h2
                  id="nomus-login-heading"
                  className="font-display text-xl font-bold text-[var(--text-primary)]"
                >
                  Sign in to AXIAR
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                  Sign in with Google for cloud library sync, playlists, chat, and Host features — or use a quick local PC profile.
                </p>
              </div>

              {gateMessage && (
                <div
                  role="status"
                  className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200 leading-relaxed font-medium text-center"
                >
                  {gateMessage}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 leading-relaxed"
                >
                  {error}
                </div>
              )}

              {/* Primary Google Sign-In Button */}
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void onSignIn()}
                className="axiar-press w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-65 text-[var(--accent-contrast)] text-sm font-bold inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-lg"
              >
                <LogIn size={16} aria-hidden="true" />
                <span>
                  {signingIn
                    ? isElectron
                      ? 'Complete Google Sign-In in your browser...'
                      : 'Connecting your Google account...'
                    : isElectron
                      ? 'Continue with Google (Fast Browser Sign-In)'
                      : 'Continue with Google'}
                </span>
              </button>

              {isElectron && onDirectDesktopSignIn && (
                <button
                  type="button"
                  onClick={() => void onDirectDesktopSignIn()}
                  className="axiar-press w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogIn size={13} aria-hidden="true" />
                  <span>Browser blocked? Sign in directly inside AXIAR</span>
                </button>
              )}

              {signingIn && isElectron && (
                <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2.5 text-center">
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    A secure Google sign-in page opened in your browser. Finish signing in there and AXIAR Desktop will unlock automatically.
                  </p>
                  {desktopAuthUrl && (
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      {onReopenDesktopAuth && (
                        <button
                          type="button"
                          onClick={onReopenDesktopAuth}
                          className="min-h-[32px] px-3 py-1 rounded-lg bg-[var(--accent)]/15 hover:bg-[var(--accent)]/25 border border-[var(--accent)]/35 text-[11px] font-semibold text-[var(--accent)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <ExternalLink size={12} aria-hidden="true" />
                          Re-open Browser
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard
                            ?.writeText(desktopAuthUrl)
                            .then(() => {
                              setCopiedAuthUrl(true);
                              window.setTimeout(() => setCopiedAuthUrl(false), 2000);
                            })
                            .catch(() => {});
                        }}
                        className="min-h-[32px] px-3 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {copiedAuthUrl ? (
                          <>
                            <Check size={12} className="text-emerald-400" aria-hidden="true" />
                            Link Copied
                          </>
                        ) : (
                          <>
                            <Copy size={12} aria-hidden="true" />
                            Copy Sign-In Link
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Divider */}
              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-[var(--border-subtle)]" />
                <span className="mx-3 shrink-0 text-[11px] text-[var(--text-muted)]">
                  or instant offline PC profile
                </span>
                <div className="flex-grow border-t border-[var(--border-subtle)]" />
              </div>

              {/* Quick Local Profile Form */}
              <form onSubmit={handleLocalSubmit} className="space-y-2.5">
                <label
                  htmlFor="axiar-local-profile-name"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                >
                  Quick Local Profile
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <UserRound
                      size={15}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="axiar-local-profile-name"
                      type="text"
                      maxLength={40}
                      value={localName}
                      onChange={(e) => {
                        setLocalName(e.target.value);
                        if (localError) setLocalError(null);
                      }}
                      placeholder="Your name (e.g. Pratyaksh)"
                      className="w-full h-11 pl-9 pr-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="axiar-press min-h-[44px] px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Start</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>
                {localError && (
                  <p role="alert" className="text-xs text-rose-400">
                    {localError}
                  </p>
                )}
              </form>

              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                <ShieldCheck size={15} className="shrink-0 mt-0.5 text-[var(--accent)]" aria-hidden="true" />
                <p className="leading-relaxed">
                  Google login syncs your library across devices and unlocks Host tools. Local profiles stay saved privately on this device.
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[34px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                {signingIn ? 'Cancel sign-in' : 'Continue without signing in'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
