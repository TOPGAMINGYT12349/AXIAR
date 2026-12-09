export interface StreamCandidate {
  videoId: string;
  videoTitle: string;
  channelName: string;
  durationSec: number;
}

export interface TargetTrackSpec {
  targetTitle: string;
  targetArtist: string;
  targetDurationSec?: number;
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'of',
  'in',
  'on',
  'at',
  'to',
  'for',
  'by',
  'with',
  'from',
  'feat',
  'ft',
  'featuring',
  'official',
  'audio',
  'video',
  'music',
  'song',
  'songs',
  'lyric',
  'lyrics',
  'hd',
  'hq',
  '4k',
  'full',
  'version',
  'single',
  'ep',
  'album',
]);

const LANGUAGE_DUB_PENALTIES = [
  'tamil',
  'telugu',
  'malayalam',
  'kannada',
  'bengali',
  'marathi',
  'gujarati',
  'bhojpuri',
  'odia',
  'assamese',
  'hindi version',
  'english version',
  'punjabi version',
  'spanish',
  'french',
  'korean',
  'japanese',
  'arabic',
  'russian',
  'turkish',
  'portuguese',
  'german',
  'italian',
  'indonesian',
  'thai',
  'dubbed',
];

const MODIFIER_PENALTIES = [
  'slowed',
  'reverb',
  '8d',
  'sped up',
  'nightcore',
  'karaoke',
  'instrumental',
  'cover',
  'remix',
  'mashup',
  'reaction',
  'shorts',
  'status',
  'ringtone',
  'tutorial',
  'piano',
  'guitar',
  'drum cover',
  'bass boosted',
  'type beat',
  'beat',
  'live',
  'concert',
  'interview',
  'podcast',
  'review',
  'lofi',
  'lo fi',
  'unplugged',
  'acoustic',
  'reprise',
  'female version',
  'male version',
  'teaser',
  'trailer',
  'promo',
  'jukebox',
  'full album',
  '1 hour',
  'dialogue',
  'bgm',
  'chipmunk',
];

export function normalizeMatchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Non-Latin scripts that indicate a wrong-language dub when target query is purely Latin/Hinglish
// (Excludes Devanagari \u0900-\u097F & Gurmukhi \u0A00-\u0A7F which legitimately appear alongside Hindi/Punjabi titles)
const FOREIGN_SCRIPT_RE =
  /[\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F\u0980-\u09FF\u0A80-\u0AFF\u0600-\u06FF\uAC00-\uD7AF\u3040-\u30FF\u4E00-\u9FFF\u0400-\u04FF]/;

export function hasForeignScriptMismatch(candidateText: string, targetText: string): boolean {
  if (!candidateText) return false;
  if (FOREIGN_SCRIPT_RE.test(targetText || '')) return false;
  return FOREIGN_SCRIPT_RE.test(candidateText);
}

export function tokenizeMatchText(raw: string, stripStopWords = true): string[] {
  const norm = normalizeMatchText(raw);
  if (!norm) return [];
  const words = norm.split(' ').filter((w) => w.length >= 2 || /^\d+$/.test(w));
  if (!stripStopWords) return words;
  const filtered = words.filter((w) => !STOP_WORDS.has(w));
  return filtered.length > 0 ? filtered : words;
}

function tokenMatchesWord(queryToken: string, candidateWords: string[], candidateWhole: string): number {
  if (candidateWords.includes(queryToken)) return 1.0;
  // Stem/plural tolerance (e.g. "rack" <-> "racks", "blowin" <-> "blowing")
  for (const cw of candidateWords) {
    if (cw.startsWith(queryToken) && queryToken.length >= 3) return 0.9;
    if (queryToken.startsWith(cw) && cw.length >= 3) return 0.85;
  }
  if (queryToken.length >= 4 && candidateWhole.includes(queryToken)) return 0.75;
  return 0;
}

export function parseDurationLabelToSeconds(label: string): number {
  const clean = String(label || '').trim();
  if (!/^\d+(:\d{1,2}){1,2}$/.test(clean)) return 0;
  const parts = clean.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function extractYouTubeCandidatesFromHtml(html: string, limit = 18): StreamCandidate[] {
  if (!html) return [];
  const out: StreamCandidate[] = [];
  const seen = new Set<string>();
  const parts = html.split('"videoRenderer":{');

  for (let i = 1; i < parts.length && out.length < limit; i++) {
    const chunk = parts[i].slice(0, 3400);
    const idMatch = /^"videoId":"([a-zA-Z0-9_-]{11})"/.exec(chunk);
    if (!idMatch) continue;
    const videoId = idMatch[1];
    if (seen.has(videoId)) continue;
    seen.add(videoId);

    const titleMatch =
      /"title":\{"runs":\[\{"text":"((?:\\.|[^"\\]){1,180})"/.exec(chunk) ||
      /"title":\{"simpleText":"((?:\\.|[^"\\]){1,180})"/.exec(chunk);
    const channelMatch =
      /"ownerText":\{"runs":\[\{"text":"((?:\\.|[^"\\]){1,120})"/.exec(chunk) ||
      /"longBylineText":\{"runs":\[\{"text":"((?:\\.|[^"\\]){1,120})"/.exec(chunk);
    const lengthMatch =
      /"lengthText":\{[\s\S]{0,260}?"simpleText":"(\d+(?::\d{2}){1,2})"/.exec(chunk);

    const decode = (s?: string) =>
      (s || '')
        .replace(/\\u0026/g, '&')
        .replace(/\\u0027/g, "'")
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\')
        .trim();

    out.push({
      videoId,
      videoTitle: decode(titleMatch?.[1]),
      channelName: decode(channelMatch?.[1]),
      durationSec: parseDurationLabelToSeconds(lengthMatch?.[1] || ''),
    });
  }
  return out;
}

export function scoreStreamCandidate(
  candidate: StreamCandidate,
  target: TargetTrackSpec
): number {
  const normVidTitle = normalizeMatchText(candidate.videoTitle);
  const normChannel = normalizeMatchText(candidate.channelName);
  const combinedNorm = `${normVidTitle} ${normChannel}`.trim();
  const vidWords = tokenizeMatchText(candidate.videoTitle, false);
  const combinedWords = tokenizeMatchText(combinedNorm, false);

  // Strip parenthetical clutter like "(feat. X)" from target title for core matching
  const coreTitle = String(target.targetTitle || '')
    .replace(/\((?:feat|ft|with|from|remix|official|audio|video)[^)]*\)/gi, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .trim();
  const normTargetTitle = normalizeMatchText(coreTitle || target.targetTitle);
  const titleTokens = tokenizeMatchText(coreTitle || target.targetTitle, true);

  const primaryArtist = String(target.targetArtist || '')
    .split(/[,&]|feat\.|ft\.|x\s/i)[0]
    ?.trim() || '';
  const normArtist = normalizeMatchText(primaryArtist);
  const artistTokens = tokenizeMatchText(primaryArtist, true);

  let score = 0;

  // 1. Song Title Match (highest weight — prevents playing the wrong song!)
  if (normTargetTitle && normVidTitle.includes(normTargetTitle)) {
    score += 70;
  }
  if (titleTokens.length > 0) {
    let matchedSum = 0;
    for (const tk of titleTokens) {
      matchedSum += tokenMatchesWord(tk, vidWords, normVidTitle);
    }
    const ratio = matchedSum / titleTokens.length;
    score += Math.round(ratio * 55);
    if (ratio < 0.45) {
      score -= 65;
    }
  }

  // 2. Artist Match (checked across video title + channel name)
  const hasRealArtist =
    normArtist.length >= 2 &&
    normArtist !== 'unknown artist' &&
    normArtist !== 'various artists' &&
    normArtist !== 'youtube music';

  if (hasRealArtist) {
    if (combinedNorm.includes(normArtist)) {
      score += 48;
      if (normChannel.includes(`${normArtist} topic`) || normChannel.includes(`${normArtist}vevo`)) {
        score += 24;
      }
    } else if (artistTokens.length > 0) {
      let artSum = 0;
      for (const atk of artistTokens) {
        artSum += tokenMatchesWord(atk, combinedWords, combinedNorm);
      }
      const artRatio = artSum / artistTokens.length;
      score += Math.round(artRatio * 34);
      if (artRatio === 0) {
        score -= 40;
      }
    }
  }

  // 3. Duration Proximity Match (kills wrong songs, shorts, and 1-hour mixes!)
  const expectedDur = Number(target.targetDurationSec) || 0;
  if (expectedDur >= 30 && candidate.durationSec > 0) {
    const diff = Math.abs(candidate.durationSec - expectedDur);
    if (diff <= 6) score += 32;
    else if (diff <= 15) score += 20;
    else if (diff <= 30) score += 8;
    else if (diff > 90) score -= 45;
    else if (diff > 50) score -= 22;

    if (expectedDur < 420 && candidate.durationSec > 720) {
      score -= 75;
    }
    if (candidate.durationSec < 40 && expectedDur > 90) {
      score -= 60;
    }
  } else if (candidate.durationSec > 900) {
    score -= 50;
  }

  // 4. Studio Audio / Official Topic bonus vs Unwanted Variant penalties
  if (normChannel.endsWith(' topic')) score += 16;
  if (normVidTitle.includes('official audio') || normVidTitle.includes('provided to youtube')) {
    score += 14;
  } else if (normVidTitle.includes('audio') || normVidTitle.includes('lyrics')) {
    score += 6;
  }

  const rawTargetLower = normalizeMatchText(`${target.targetTitle} ${target.targetArtist}`);
  const paddedCombined = ` ${combinedNorm} `;
  const paddedTarget = ` ${rawTargetLower} `;

  // Strictly reject wrong language dubs/versions unless explicitly requested in title or artist
  for (const lang of LANGUAGE_DUB_PENALTIES) {
    if (paddedCombined.includes(` ${lang} `) && !paddedTarget.includes(` ${lang} `)) {
      score -= 95;
    }
  }

  // Strictly reject foreign-script dubs (Tamil/Telugu/Kannada/Malayalam/Arabic/CJK/Cyrillic) on Latin queries
  if (
    hasForeignScriptMismatch(
      `${candidate.videoTitle} ${candidate.channelName}`,
      `${target.targetTitle} ${target.targetArtist}`
    )
  ) {
    score -= 110;
  }

  for (const mod of MODIFIER_PENALTIES) {
    if (paddedCombined.includes(` ${mod} `) && !paddedTarget.includes(` ${mod} `)) {
      score -=
        mod === 'shorts' ||
        mod === 'reaction' ||
        mod === 'karaoke' ||
        mod === 'type beat' ||
        mod === 'teaser' ||
        mod === 'trailer' ||
        mod === 'jukebox' ||
        mod === '1 hour'
          ? 48
          : 26;
    }
  }

  return score;
}

export interface SaavnCandidate {
  name: string;
  artists: string;
  language?: string;
  durationSec: number;
}

/**
 * Strict scorer for JioSaavn full-song candidates so we NEVER play a wrong language dub
 * (e.g. Telugu/Tamil version when Hindi was requested) or a completely different artist's song.
 */
export function scoreSaavnCandidate(
  candidate: SaavnCandidate,
  target: TargetTrackSpec
): number {
  const synthCandidate: StreamCandidate = {
    videoId: 'saavn',
    videoTitle: `${candidate.name}${candidate.language ? ` ${candidate.language}` : ''}`.trim(),
    channelName: candidate.artists || '',
    durationSec: candidate.durationSec || 0,
  };
  let score = scoreStreamCandidate(synthCandidate, target);

  // Reject short previews/teasers under 45s when full track expected
  if (candidate.durationSec > 0 && candidate.durationSec < 45 && (target.targetDurationSec || 120) > 60) {
    score -= 90;
  }

  const paddedCand = ` ${normalizeMatchText(`${candidate.name} ${candidate.language || ''}`)} `;
  const paddedTarget = ` ${normalizeMatchText(`${target.targetTitle} ${target.targetArtist}`)} `;
  const hasWrongLangDub = LANGUAGE_DUB_PENALTIES.some(
    (lang) => paddedCand.includes(` ${lang} `) && !paddedTarget.includes(` ${lang} `)
  );

  // Exact core title match bonus (only when language wasn't mismatched)
  if (!hasWrongLangDub) {
    const cleanCandName = normalizeMatchText(
      String(candidate.name || '')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
    );
    const cleanTargetName = normalizeMatchText(
      String(target.targetTitle || '')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
    );
    if (cleanCandName && cleanTargetName && cleanCandName === cleanTargetName) {
      score += 24;
    }
  }

  return score;
}

/**
 * Multi-token fuzzy search relevance scorer for Spotify-grade search quality.
 * Ensures searching "blowin rack chief" returns "Blowin' Racks - Chief" & Chief Keef tracks,
 * and filters out completely unrelated fuzzy noise like Arabic tracks or random hip-hop!
 */
export function scoreSearchQueryRelevance(
  track: { title: string; artist: string; album?: string },
  rawQuery: string
): { score: number; matchedRatio: number; matchedTokens: number } {
  const normQ = normalizeMatchText(rawQuery);
  const qTokens = tokenizeMatchText(rawQuery, true);
  if (!normQ || qTokens.length === 0) {
    return { score: 0, matchedRatio: 1, matchedTokens: 0 };
  }

  const normTitle = normalizeMatchText(track.title);
  const normArtist = normalizeMatchText(track.artist);
  const normAlbum = normalizeMatchText(track.album || '');
  const titleWords = tokenizeMatchText(track.title, false);
  const artistWords = tokenizeMatchText(track.artist, false);
  const albumWords = tokenizeMatchText(track.album || '', false);

  let score = 0;
  if (normTitle === normQ || normArtist === normQ) score += 120;
  else if (normTitle.startsWith(normQ) || normArtist.startsWith(normQ)) score += 75;
  else if (normTitle.includes(normQ) || normArtist.includes(normQ)) score += 52;
  else if (`${normTitle} ${normArtist}`.includes(normQ) || `${normArtist} ${normTitle}`.includes(normQ)) {
    score += 68;
  }

  let matchedCount = 0;
  let weightedSum = 0;
  let titleHits = 0;
  let artistHits = 0;

  for (const tk of qTokens) {
    const tHit = tokenMatchesWord(tk, titleWords, normTitle);
    const aHit = tokenMatchesWord(tk, artistWords, normArtist);
    const albHit = tokenMatchesWord(tk, albumWords, normAlbum);
    const best = Math.max(tHit, aHit, albHit * 0.75);
    if (best >= 0.75) {
      matchedCount += 1;
      weightedSum += best;
      if (tHit >= 0.75) titleHits += 1;
      if (aHit >= 0.75) artistHits += 1;
    }
  }

  const matchedRatio = matchedCount / qTokens.length;
  score += Math.round(weightedSum * 34);

  // Huge boost when ALL query tokens match across title + artist (e.g. "blowin rack chief" -> Blowin' Racks by Chief)
  if (matchedCount === qTokens.length) {
    score += 65;
    if (titleHits > 0 && artistHits > 0) score += 28;
  } else if (matchedCount === 0) {
    score -= 90;
  } else if (qTokens.length >= 3 && matchedRatio < 0.5) {
    score -= 35;
  }

  return { score, matchedRatio, matchedTokens: matchedCount };
}
