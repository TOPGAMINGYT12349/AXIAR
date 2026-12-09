import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Globe, Sparkles, X } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { MUSIC_LANGUAGES, type MusicLanguageId } from '../utils/languageConfig';

interface LanguageOnboardingModalProps {
  open: boolean;
  initialSelected: MusicLanguageId[];
  isFirstRun?: boolean;
  onSave: (languages: MusicLanguageId[]) => void;
  onSkip: () => void;
}

export const LanguageOnboardingModal: React.FC<LanguageOnboardingModalProps> = ({
  open,
  initialSelected,
  isFirstRun = false,
  onSave,
  onSkip,
}) => {
  const [selected, setSelected] = useState<MusicLanguageId[]>(
    initialSelected.length > 0 ? initialSelected : ['hindi', 'punjabi', 'english']
  );

  useEffect(() => {
    if (open) {
      setSelected(initialSelected.length > 0 ? initialSelected : ['hindi', 'punjabi', 'english']);
    }
  }, [open, initialSelected]);

  const toggleLanguage = (id: MusicLanguageId) => {
    triggerHaptic('tap');
    setSelected((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev; // Keep at least 1 language active
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="lang-onboarding-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-md p-4"
        >
          <motion.div
            key="lang-onboarding-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lang-onboarding-title"
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="w-full max-w-2xl rounded-2xl nomus-surface border border-[var(--border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* Header */}
            <div className="px-6 py-5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular uppercase tracking-[0.2em] text-[var(--accent)]">
                  <Globe size={13} aria-hidden="true" />
                  Personalized Music Taste
                </p>
                <h2
                  id="lang-onboarding-title"
                  className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)] tracking-tight"
                >
                  Choose Your Preferred Music Languages
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                  Pick one or more languages — AXIAR will tailor your Discover suggestions, world albums, and best-quality recommendations right away.
                </p>
              </div>
              {!isFirstRun && (
                <button
                  type="button"
                  onClick={onSkip}
                  aria-label="Close language picker"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Language Grid */}
            <div className="p-5 sm:p-6 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {MUSIC_LANGUAGES.map((lang) => {
                const isSelected = selected.includes(lang.id);
                return (
                  <button
                    key={lang.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleLanguage(lang.id)}
                    className={`axiar-press relative text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] ring-1 ring-[var(--accent)]'
                        : 'bg-[var(--bg-elevated)]/70 border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                        {lang.name}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                          isSelected
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-contrast)]'
                            : 'border-[var(--border-strong)] text-transparent'
                        }`}
                      >
                        <Check size={12} strokeWidth={3} aria-hidden="true" />
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-[var(--accent)] truncate">
                      {lang.nativeLabel}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)] line-clamp-1">
                      {lang.regionHint}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-muted)]">
                <strong className="text-[var(--text-primary)]">{selected.length}</strong> language
                {selected.length === 1 ? '' : 's'} selected · Change anytime in Settings
              </p>
              <div className="flex items-center gap-2.5 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    onSkip();
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {isFirstRun ? 'Skip for now' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('confirm');
                    onSave(selected);
                  }}
                  className="axiar-press min-h-[40px] px-5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles size={14} aria-hidden="true" />
                  Save &amp; Personalize Feed
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
