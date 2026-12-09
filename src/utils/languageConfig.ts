export type MusicLanguageId =
  | 'hindi'
  | 'punjabi'
  | 'english'
  | 'haryanvi'
  | 'tamil'
  | 'telugu'
  | 'urdu'
  | 'kpop'
  | 'spanish'
  | 'lofi';

export interface MusicLanguageOption {
  id: MusicLanguageId;
  name: string;
  nativeLabel: string;
  regionHint: string;
  seedArtists: string[];
}

export const MUSIC_LANGUAGES: MusicLanguageOption[] = [
  {
    id: 'hindi',
    name: 'Hindi',
    nativeLabel: 'हिन्दी',
    regionHint: 'Bollywood, Indie & Melodic',
    seedArtists: ['Arijit Singh', 'Pritam', 'Shreya Ghoshal', 'Vishal-Shekhar', 'Atif Aslam', 'A.R. Rahman', 'Jubin Nautiyal', 'Darshan Raval'],
  },
  {
    id: 'punjabi',
    name: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ',
    regionHint: 'Punjabi Pop, Hip-Hop & Bhangra',
    seedArtists: ['Diljit Dosanjh', 'Karan Aujla', 'AP Dhillon', 'Sidhu Moose Wala', 'Shubh', 'Guru Randhawa', 'Talwiinder', 'B Praak'],
  },
  {
    id: 'english',
    name: 'English',
    nativeLabel: 'Global Pop & Hip-Hop',
    regionHint: 'International Charts & R&B',
    seedArtists: ['The Weeknd', 'Travis Scott', 'Billie Eilish', 'Taylor Swift', 'Drake', 'Coldplay', 'Metro Boomin', 'Dua Lipa'],
  },
  {
    id: 'haryanvi',
    name: 'Haryanvi',
    nativeLabel: 'हरियाणवी',
    regionHint: 'Desi Bass & Haryanvi Anthems',
    seedArtists: ['Dhanda Nyoliwala', 'Masoom Sharma', 'KP Kundu', 'Sapna Choudhary', 'Gulzaar Chhaniwala', 'Khasa Aala Chahar'],
  },
  {
    id: 'tamil',
    name: 'Tamil',
    nativeLabel: 'தமிழ்',
    regionHint: 'Kollywood & Anirudh Hits',
    seedArtists: ['Anirudh Ravichander', 'A.R. Rahman', 'Sid Sriram', 'Yuvan Shankar Raja', 'G.V. Prakash Kumar'],
  },
  {
    id: 'telugu',
    name: 'Telugu',
    nativeLabel: 'తెలుగు',
    regionHint: 'Tollywood & Mass Beats',
    seedArtists: ['Devi Sri Prasad', 'Thaman S', 'Sid Sriram', 'Anirudh Ravichander', 'Hesham Abdul Wahab'],
  },
  {
    id: 'urdu',
    name: 'Urdu & Sufi',
    nativeLabel: 'اردو',
    regionHint: 'Coke Studio, Ghazals & Indie',
    seedArtists: ['Atif Aslam', 'Nusrat Fateh Ali Khan', 'Ali Sethi', 'Kaifi Khalil', 'Hasan Raheem', 'Talha Anjum'],
  },
  {
    id: 'kpop',
    name: 'Korean (K-Pop)',
    nativeLabel: '한국어',
    regionHint: 'Seoul Pop & Global Groups',
    seedArtists: ['BTS', 'BLACKPINK', 'Jung Kook', 'NewJeans', 'Stray Kids', 'TWICE'],
  },
  {
    id: 'spanish',
    name: 'Spanish & Latin',
    nativeLabel: 'Español',
    regionHint: 'Reggaeton & Latin Pop',
    seedArtists: ['Bad Bunny', 'Feid', 'Karol G', 'Peso Pluma', 'J Balvin', 'Rosalía'],
  },
  {
    id: 'lofi',
    name: 'Lo-Fi & Chill',
    nativeLabel: 'Instrumental',
    regionHint: 'Focus, Study & Late-Night Beats',
    seedArtists: ['Lofi Girl', 'Nujabes', 'Jinsang', 'Idealism', 'Kudasaibeats', 'Kupla'],
  },
];

export const CREATOR_LINKS = {
  creatorName: 'Pratyaksh Tyagi',
  brandName: 'NO NEED',
  discordId: 'system_w2',
  youtubeUrl: 'https://youtube.com/@no_needyt',
  youtubeHandle: '@no_needyt',
  discordServerUrl: 'https://discord.gg/Ad8JkVQf6e',
  brandBannerPath: '/assets/aistudio/ChatGPT_Image_Feb_23__2026__10_02_03_PM_97962b6b.png',
} as const;

const LANGUAGES_STORAGE_KEY = 'axiar_preferred_languages_v1';
const ONBOARDING_DONE_KEY = 'axiar_lang_onboarding_done_v1';

const VALID_IDS = new Set<string>(MUSIC_LANGUAGES.map((l) => l.id));

export function normalizeLanguageList(raw: unknown): MusicLanguageId[] {
  if (!Array.isArray(raw)) return [];
  const out: MusicLanguageId[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const normalized = item.trim().toLowerCase();
      if (VALID_IDS.has(normalized) && !out.includes(normalized as MusicLanguageId)) {
        out.push(normalized as MusicLanguageId);
      }
    }
  }
  return out;
}

export function loadPreferredLanguages(): MusicLanguageId[] {
  try {
    const raw = localStorage.getItem(LANGUAGES_STORAGE_KEY);
    if (!raw) return [];
    return normalizeLanguageList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function savePreferredLanguages(langs: MusicLanguageId[]): void {
  const clean = normalizeLanguageList(langs);
  try {
    localStorage.setItem(LANGUAGES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export function hasCompletedLanguageOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markLanguageOnboardingDone(): void {
  try {
    localStorage.setItem(ONBOARDING_DONE_KEY, '1');
  } catch {
    // Ignore storage quota errors
  }
}

export function getSeedArtistsForLanguages(langs: MusicLanguageId[]): string[] {
  const clean = normalizeLanguageList(langs);
  const selected = clean.length > 0 ? clean : (['hindi', 'punjabi', 'english'] as MusicLanguageId[]);
  const buckets = selected
    .map((id) => MUSIC_LANGUAGES.find((l) => l.id === id)?.seedArtists ?? [])
    .filter((b) => b.length > 0);

  const interleaved: string[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
      const artist = bucket[i];
      if (!artist) continue;
      const key = artist.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      interleaved.push(artist);
    }
  }
  return interleaved;
}

export function formatLanguageNames(langs: MusicLanguageId[]): string {
  const clean = normalizeLanguageList(langs);
  if (clean.length === 0) return 'Global Mix';
  return clean
    .map((id) => MUSIC_LANGUAGES.find((l) => l.id === id)?.name || id)
    .join(', ');
}

const INDIAN_LANGUAGES = new Set<MusicLanguageId>([
  'hindi',
  'punjabi',
  'haryanvi',
  'tamil',
  'telugu',
  'urdu',
]);

export function getSearchStorefrontForLanguages(langs: MusicLanguageId[]): string {
  const clean = normalizeLanguageList(langs);
  if (clean.length === 0) return 'IN';
  const primary = clean[0];
  if (INDIAN_LANGUAGES.has(primary)) return 'IN';
  if (primary === 'kpop') return 'KR';
  if (primary === 'spanish') return 'MX';
  if (clean.some((l) => INDIAN_LANGUAGES.has(l))) return 'IN';
  return 'US';
}

const GENERIC_MOOD_WORDS = new Set([
  'sad',
  'love',
  'romantic',
  'party',
  'hits',
  'hit',
  'top',
  'best',
  'new',
  'latest',
  'trending',
  'viral',
  'remix',
  'mashup',
  'lofi',
  'chill',
  'gym',
  'workout',
  'drive',
  'car',
  'bass',
  'slowed',
  'reverb',
  'unplugged',
  'acoustic',
  'song',
  'songs',
  'music',
  'playlist',
  'mood',
  'vibe',
  'vibes',
  'night',
  'rain',
  'heartbreak',
  'dance',
  'dj',
  'wedding',
  'rap',
  'hiphop',
  'pop',
]);

const LANGUAGE_QUERY_KEYWORD: Record<MusicLanguageId, string> = {
  hindi: 'Hindi Bollywood',
  punjabi: 'Punjabi',
  english: 'English',
  haryanvi: 'Haryanvi',
  tamil: 'Tamil',
  telugu: 'Telugu',
  urdu: 'Urdu',
  kpop: 'K-Pop Korean',
  spanish: 'Spanish Latin',
  lofi: 'Lo-Fi Chill',
};

export function buildLanguageAwareSearchQuery(
  rawQuery: string,
  langs: MusicLanguageId[]
): { itunesTerm: string; youtubeQuery: string; enriched: boolean } {
  const query = rawQuery.trim();
  const clean = normalizeLanguageList(langs);
  if (!query || clean.length === 0) {
    return { itunesTerm: query, youtubeQuery: `${query} song audio`, enriched: false };
  }

  const lower = query.toLowerCase();
  const tokens = lower.split(/\s+/).filter(Boolean);
  const alreadyMentionsLanguage = clean.some((id) => {
    const kw = LANGUAGE_QUERY_KEYWORD[id].toLowerCase().split(/\s+/);
    return kw.some((w) => lower.includes(w));
  });

  const isGenericMood =
    !alreadyMentionsLanguage &&
    tokens.length <= 3 &&
    tokens.some((tok) => GENERIC_MOOD_WORDS.has(tok));

  if (isGenericMood) {
    const primaryKeyword = LANGUAGE_QUERY_KEYWORD[clean[0]].split(' ')[0];
    return {
      itunesTerm: `${query} ${primaryKeyword}`,
      youtubeQuery: `${query} ${primaryKeyword} song audio`,
      enriched: true,
    };
  }

  return {
    itunesTerm: query,
    youtubeQuery: `${query} song audio`,
    enriched: false,
  };
}

export function scoreTrackForLanguages(
  track: { title: string; artist: string; album?: string; genre?: string },
  langs: MusicLanguageId[],
  query = ''
): number {
  const clean = normalizeLanguageList(langs);
  let score = 0;

  const qLower = query.trim().toLowerCase();
  const titleLower = (track.title || '').toLowerCase();
  const artistLower = (track.artist || '').toLowerCase();
  const albumLower = (track.album || '').toLowerCase();

  if (qLower) {
    if (titleLower === qLower || artistLower === qLower) score += 60;
    else if (titleLower.startsWith(qLower) || artistLower.startsWith(qLower)) score += 35;
    else if (titleLower.includes(qLower) || artistLower.includes(qLower)) score += 18;
  }

  if (clean.length === 0) return score;

  const haystack = `${titleLower} ${artistLower} ${albumLower} ${(track.genre || '').toLowerCase()}`;

  clean.forEach((langId, rankIdx) => {
    const opt = MUSIC_LANGUAGES.find((l) => l.id === langId);
    if (!opt) return;
    const weight = Math.max(12, 32 - rankIdx * 6);

    if (
      opt.seedArtists.some((seed) => {
        const s = seed.toLowerCase();
        return artistLower.includes(s) || haystack.includes(s);
      })
    ) {
      score += weight;
    }

    const kw = LANGUAGE_QUERY_KEYWORD[langId].toLowerCase().split(/\s+/);
    if (kw.some((w) => w.length >= 3 && haystack.includes(w))) {
      score += Math.round(weight * 0.6);
    }
  });

  return score;
}

const QUICK_PICKS_BY_LANGUAGE: Record<MusicLanguageId, Array<{ label: string; query: string }>> = {
  hindi: [
    { label: 'Arijit Singh Hits', query: 'Arijit Singh' },
    { label: 'Bollywood Romantic', query: 'Bollywood romantic' },
    { label: 'Pritam Classics', query: 'Pritam' },
  ],
  punjabi: [
    { label: 'Diljit Dosanjh', query: 'Diljit Dosanjh' },
    { label: 'Karan Aujla', query: 'Karan Aujla' },
    { label: 'AP Dhillon', query: 'AP Dhillon' },
  ],
  haryanvi: [
    { label: 'Dhanda Nyoliwala', query: 'Dhanda Nyoliwala' },
    { label: 'Masoom Sharma', query: 'Masoom Sharma' },
    { label: 'Haryanvi Bass', query: 'Haryanvi hits' },
  ],
  english: [
    { label: 'The Weeknd', query: 'The Weeknd' },
    { label: 'Travis Scott', query: 'Travis Scott' },
    { label: 'Billie Eilish', query: 'Billie Eilish' },
  ],
  tamil: [
    { label: 'Anirudh Hits', query: 'Anirudh Ravichander' },
    { label: 'A.R. Rahman', query: 'A.R. Rahman Tamil' },
    { label: 'Sid Sriram', query: 'Sid Sriram Tamil' },
  ],
  telugu: [
    { label: 'Devi Sri Prasad', query: 'Devi Sri Prasad' },
    { label: 'Thaman S Mass', query: 'Thaman S Telugu' },
    { label: 'Telugu Hits', query: 'Telugu latest hits' },
  ],
  urdu: [
    { label: 'Atif Aslam', query: 'Atif Aslam' },
    { label: 'Coke Studio', query: 'Coke Studio Pakistan' },
    { label: 'Talha Anjum', query: 'Talha Anjum' },
  ],
  kpop: [
    { label: 'BTS Hits', query: 'BTS' },
    { label: 'BLACKPINK', query: 'BLACKPINK' },
    { label: 'NewJeans', query: 'NewJeans' },
  ],
  spanish: [
    { label: 'Bad Bunny', query: 'Bad Bunny' },
    { label: 'Karol G', query: 'Karol G' },
    { label: 'Feid', query: 'Feid' },
  ],
  lofi: [
    { label: 'Midnight Lo-Fi', query: 'Lofi chill beats' },
    { label: 'Phonk Drift', query: 'Phonk' },
    { label: 'Study Beats', query: 'Lofi study instrumental' },
  ],
};

export function getQuickSearchPicksForLanguages(
  langs: MusicLanguageId[]
): Array<{ label: string; query: string }> {
  const clean = normalizeLanguageList(langs);
  const effective: MusicLanguageId[] =
    clean.length > 0 ? clean : ['hindi', 'punjabi', 'english', 'lofi'];
  const out: Array<{ label: string; query: string }> = [];
  const seen = new Set<string>();

  for (let round = 0; round < 3 && out.length < 8; round++) {
    for (const id of effective) {
      const pick = QUICK_PICKS_BY_LANGUAGE[id]?.[round];
      if (!pick) continue;
      const key = pick.query.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(pick);
      if (out.length >= 8) break;
    }
  }
  return out;
}
