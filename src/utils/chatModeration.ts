/**
 * AXIAR Chat Profanity & Abuse Moderation Engine.
 * Detects English and Hindi/Hinglish profanity (including leetspeak & repeated chars),
 * censors abusive terms to `#$##`, and enforces 3-strike temporary muting.
 */

export interface ModerationResult {
  cleanText: string;
  flagged: boolean;
  matchedCount: number;
  warningMessage: string | null;
}

const STRIKE_STORAGE_KEY = 'axiar_chat_moderation_strikes_v1';

interface StrikeRecord {
  strikes: number;
  mutedUntilMs: number;
  lastStrikeMs: number;
}

// Word-boundary matched English & Hindi/Hinglish abusive terms (strictly avoids normal words)
const ABUSIVE_PATTERNS: RegExp[] = [
  // English profanity & slurs
  /\bf+[u*@4]+c+k+(?:e+r+|i+n+g*|e+d+|s+)?\b/gi,
  /\bm+o+t+h+e+r+f+[u*@]+c+k+(?:e+r+|i+n+g*)?\b/gi,
  /\bs+h+[i1!]+t+(?:t+y+|s+)?\b/gi,
  /\bb+[i1!]+t+c+h+(?:e+s+|y+)?\b/gi,
  /\ba+s+s+h+o+l+e+s?\b/gi,
  /\bb+a+s+t+a+r+d+s?\b/gi,
  /\bd+[i1!]+c+k+(?:h+e+a+d+)?s?\b/gi,
  /\bc+u+n+t+s?\b/gi,
  /\bw+h+o+r+e+s?\b/gi,
  /\bs+l+u+t+s?\b/gi,
  /\bp+u+s+s+y+\b/gi,
  /\bp+r+[i1!]+c+k+s?\b/gi,
  /\bf+a+g+(?:g+o+t+)?s?\b/gi,
  /\br+e+t+a+r+d+(?:e+d+)?\b/gi,
  /\bstfu\b/gi,
  /\bgtfo\b/gi,
  /\bwtf\b/gi,
  // Hindi / Hinglish abusive words
  /\bm+a+d+a+r+c+h+o+d+\b/gi,
  /\bm+a+d+e+r+c+h+o+d+\b/gi,
  /\bb+h+e+n+c+h+o+d+\b/gi,
  /\bb+e+h+e+n+c+h+o+d+\b/gi,
  /\bb+e+h+n+c+h+o+d+\b/gi,
  /\bb+h+o+s+d+[i1!]+k+e+\b/gi,
  /\bb+h+o+s+d+[i1!]+w+a+l+e+\b/gi,
  /\bb+h+o+s+d+a+\b/gi,
  /\bc+h+u+t+[i1!]+y+a+(?:p+a+)?\b/gi,
  /\bc+h+u+t+[i1!]+y+e+\b/gi,
  /\bg+a+a*n+d+u+\b/gi,
  /\bg+a+a*n+d+\b/gi,
  /\bh+a+r+a+m+[i1!]+\b/gi,
  /\bh+a+r+a+m+k+h+o+r+\b/gi,
  /\bh+a+r+a+m+z+a+d+[ae]+\b/gi,
  /\bk+a+m+[i1!]+n+[ae]+\b/gi,
  /\bk+u+t+t+[ae]+y*\b/gi,
  /\bk+u+t+[i1!]+y+a+\b/gi,
  /\br+a+n+d+[i1!]+\b/gi,
  /\bl+a+u+d+[ae]+\b/gi,
  /\bl+o+d+[ae]+\b/gi,
  /\bl+a+w+d+[ae]+\b/gi,
  /\bl+u+n+d+\b/gi,
  /\bc+h+o+d+(?:u+|n+a+|d+i+y+a+)?\b/gi,
  /\bs+a+a+l+[ae]+\b/gi,
  /\bn+a+l+l+[ae]+\b/gi,
  /\bb+k+l+\b/gi,
  /\bm+k+c+\b/gi,
  /\bb+k+c+\b/gi,
  /\bt+m+k+c+\b/gi,
  /\bp+k+m+k+b+\b/gi,
  /\bb+s+d+k+\b/gi,
  /\bc+h+u+t+\b/gi,
];

/**
 * Replaces abusive words with `#$##` while preserving spacing and punctuation.
 */
export function moderateChatMessage(rawText: string): ModerationResult {
  const input = String(rawText || '');
  if (!input.trim()) {
    return { cleanText: input, flagged: false, matchedCount: 0, warningMessage: null };
  }

  let matchedCount = 0;
  let cleanText = input;

  for (const pattern of ABUSIVE_PATTERNS) {
    // Reset lastIndex for stateful /g regexes
    pattern.lastIndex = 0;
    cleanText = cleanText.replace(pattern, () => {
      matchedCount += 1;
      return '#$##';
    });
  }

  const flagged = matchedCount > 0;
  return {
    cleanText,
    flagged,
    matchedCount,
    warningMessage: flagged
      ? 'Abusive language detected — replaced with #$##. Please keep AXIAR Lounge respectful!'
      : null,
  };
}

export function getChatStrikeState(nowMs = Date.now()): {
  strikes: number;
  mutedRemainingSec: number;
} {
  try {
    const raw = localStorage.getItem(STRIKE_STORAGE_KEY);
    if (!raw) return { strikes: 0, mutedRemainingSec: 0 };
    const parsed = JSON.parse(raw) as Partial<StrikeRecord>;
    const lastStrikeMs = Number(parsed.lastStrikeMs) || 0;
    // Reset strike history after 15 minutes of good behavior
    if (nowMs - lastStrikeMs > 15 * 60 * 1000) {
      localStorage.removeItem(STRIKE_STORAGE_KEY);
      return { strikes: 0, mutedRemainingSec: 0 };
    }
    const mutedUntilMs = Number(parsed.mutedUntilMs) || 0;
    const mutedRemainingSec = Math.max(0, Math.ceil((mutedUntilMs - nowMs) / 1000));
    return {
      strikes: Math.max(0, Math.min(10, Number(parsed.strikes) || 0)),
      mutedRemainingSec,
    };
  } catch {
    return { strikes: 0, mutedRemainingSec: 0 };
  }
}

export function recordProfanityStrike(nowMs = Date.now()): {
  strikes: number;
  mutedRemainingSec: number;
  warningBanner: string;
} {
  const prev = getChatStrikeState(nowMs);
  const nextStrikes = prev.strikes + 1;
  const shouldMute = nextStrikes >= 3;
  const mutedUntilMs = shouldMute ? nowMs + 60_000 : 0;

  try {
    const record: StrikeRecord = {
      strikes: nextStrikes,
      mutedUntilMs,
      lastStrikeMs: nowMs,
    };
    localStorage.setItem(STRIKE_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage errors
  }

  if (shouldMute) {
    return {
      strikes: nextStrikes,
      mutedRemainingSec: 60,
      warningBanner:
        'Warning (3/3): Repeated abusive language was censored to #$##. Chat paused for 60 seconds.',
    };
  }

  return {
    strikes: nextStrikes,
    mutedRemainingSec: 0,
    warningBanner:
      nextStrikes === 2
        ? 'Final Warning (2/3): Abusive words were replaced with #$##. One more strike pauses chat for 60s.'
        : 'Warning (1/3): Abusive words were automatically censored to #$##. Keep AXIAR friendly!',
  };
}
