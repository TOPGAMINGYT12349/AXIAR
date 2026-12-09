import React, { useState } from 'react';
import { Check, Copy, ExternalLink, MessageSquare, Youtube } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { CREATOR_LINKS } from '../utils/languageConfig';

interface CreatorSocialBarProps {
  compact?: boolean;
  onCopied?: (msg: string) => void;
}

export const CreatorSocialBar: React.FC<CreatorSocialBarProps> = ({
  compact = false,
  onCopied,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyDiscordId = async () => {
    triggerHaptic('confirm');
    try {
      await navigator.clipboard.writeText(CREATOR_LINKS.discordId);
      setCopied(true);
      onCopied?.(`Copied Discord ID: ${CREATOR_LINKS.discordId}`);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onCopied?.(`Discord ID: ${CREATOR_LINKS.discordId}`);
    }
  };

  const btnPad = compact ? 'min-h-[34px] px-3 py-1.5 text-[11px]' : 'min-h-[38px] px-3.5 py-2 text-xs';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={CREATOR_LINKS.youtubeUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => triggerHaptic('tap')}
        className={`axiar-press ${btnPad} rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap`}
      >
        <Youtube size={compact ? 13 : 14} aria-hidden="true" />
        <span>YouTube {CREATOR_LINKS.youtubeHandle}</span>
        <ExternalLink size={11} className="opacity-70" aria-hidden="true" />
      </a>

      <a
        href={CREATOR_LINKS.discordServerUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => triggerHaptic('tap')}
        className={`axiar-press ${btnPad} rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/35 text-indigo-300 font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap`}
      >
        <MessageSquare size={compact ? 13 : 14} aria-hidden="true" />
        <span>Join Discord Server</span>
        <ExternalLink size={11} className="opacity-70" aria-hidden="true" />
      </a>

      <button
        type="button"
        onClick={() => void handleCopyDiscordId()}
        title="Click to copy creator Discord username"
        className={`axiar-press ${btnPad} rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--accent)] border border-[var(--border-strong)] text-[var(--text-primary)] font-mono-tabular font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer`}
      >
        {copied ? (
          <>
            <Check size={13} className="text-emerald-400" aria-hidden="true" />
            <span className="text-emerald-400">Copied {CREATOR_LINKS.discordId}</span>
          </>
        ) : (
          <>
            <Copy size={12} className="text-[var(--accent)]" aria-hidden="true" />
            <span>DC: {CREATOR_LINKS.discordId}</span>
          </>
        )}
      </button>
    </div>
  );
};
