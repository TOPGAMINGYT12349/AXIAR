import type { Track } from '../types/music';
import { resolveApiUrl } from './apiBase';
import {
  MUSIC_LANGUAGES,
  formatLanguageNames,
  getSeedArtistsForLanguages,
  type MusicLanguageId,
} from './languageConfig';

export type CuratedCategory = 'made-for-you' | 'desi' | 'mood' | 'global';

export type CuratedChartFeed =
  | 'spotify-vol1'
  | 'ytmusic-vol2'
  | 'hindi-top50'
  | 'english-top50'
  | 'punjabi-top50';

export interface CuratedPlaylistSpec {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  category: CuratedCategory;
  badge: string;
  gradient: string;
  accentHex: string;
  queries: string[];
  languages: MusicLanguageId[];
  tags: string[];
  personalized?: boolean;
  targetCount?: number;
  chartFeed?: CuratedChartFeed;
}

export interface BrowseCategoryTile {
  id: string;
  title: string;
  subtitle: string;
  gradient: string;
  query: string;
  curatedPlaylistId?: string;
}

export const CURATED_CATEGORY_LABELS: { id: 'all' | CuratedCategory; label: string }[] = [
  { id: 'all', label: 'All Mixes' },
  { id: 'made-for-you', label: 'Made For You' },
  { id: 'desi', label: 'Desi & Regional' },
  { id: 'mood', label: 'Mood & Vibe' },
  { id: 'global', label: 'Global & Hip-Hop' },
];

export const SPOTIFY_BROWSE_CATEGORIES: BrowseCategoryTile[] = [
  {
    id: 'browse-made-for-you',
    title: 'Made For You',
    subtitle: 'Daily Mixes & Suggestions',
    gradient: 'from-amber-500 via-orange-600 to-rose-700',
    query: 'Arijit Singh Diljit Dosanjh',
    curatedPlaylistId: 'daily-mix-1',
  },
  {
    id: 'browse-trending-india',
    title: 'Trending India',
    subtitle: 'Top Desi Charts',
    gradient: 'from-emerald-500 via-teal-600 to-cyan-800',
    query: 'Trending Bollywood Hits 2025',
    curatedPlaylistId: 'trending-india',
  },
  {
    id: 'browse-punjabi',
    title: 'Punjabi',
    subtitle: 'Diljit, Karan Aujla, AP',
    gradient: 'from-orange-500 via-red-600 to-rose-800',
    query: 'Karan Aujla Diljit Dosanjh',
    curatedPlaylistId: 'punjabi-drive',
  },
  {
    id: 'browse-haryanvi',
    title: 'Haryanvi Bass',
    subtitle: 'Dhanda Nyoliwala & Desi',
    gradient: 'from-yellow-500 via-amber-600 to-stone-800',
    query: 'Dhanda Nyoliwala Masoom Sharma',
    curatedPlaylistId: 'haryanvi-bass',
  },
  {
    id: 'browse-bollywood',
    title: 'Bollywood Romance',
    subtitle: 'Arijit, Pritam, Shreya',
    gradient: 'from-pink-500 via-rose-600 to-purple-800',
    query: 'Arijit Singh Romantic Hits',
    curatedPlaylistId: 'bollywood-romantic',
  },
  {
    id: 'browse-hiphop',
    title: 'Hip-Hop & Rap',
    subtitle: 'Desi & Global Bars',
    gradient: 'from-violet-600 via-purple-700 to-indigo-900',
    query: 'Travis Scott Drake Seedhe Maut',
    curatedPlaylistId: 'hiphop-central',
  },
  {
    id: 'browse-gym',
    title: 'Workout & Gym',
    subtitle: 'Heavy Bass & Energy',
    gradient: 'from-red-600 via-rose-700 to-neutral-900',
    query: 'Sidhu Moose Wala Eminem Workout',
    curatedPlaylistId: 'gym-beast-mode',
  },
  {
    id: 'browse-lofi',
    title: 'Lo-Fi & Chill',
    subtitle: 'Late Night Study Beats',
    gradient: 'from-sky-500 via-indigo-600 to-slate-900',
    query: 'Bollywood Lofi Chill Beats',
    curatedPlaylistId: 'late-night-lofi',
  },
  {
    id: 'browse-midnight',
    title: 'Midnight Drive',
    subtitle: 'After Hours & R&B',
    gradient: 'from-blue-600 via-indigo-800 to-zinc-950',
    query: 'The Weeknd After Hours Drive',
    curatedPlaylistId: 'midnight-drive',
  },
  {
    id: 'browse-global-pop',
    title: 'Global Pop',
    subtitle: 'Top 50 International',
    gradient: 'from-fuchsia-500 via-purple-600 to-indigo-800',
    query: 'The Weeknd Dua Lipa Billie Eilish',
    curatedPlaylistId: 'global-top-50',
  },
  {
    id: 'browse-90s',
    title: '90s & 2000s Gold',
    subtitle: 'Evergreen Classics',
    gradient: 'from-amber-600 via-yellow-700 to-zinc-900',
    query: 'KK Sonu Nigam Atif Aslam Classics',
    curatedPlaylistId: 'evergreen-classics',
  },
  {
    id: 'browse-party',
    title: 'Party Anthems',
    subtitle: 'Club & Weekend Hits',
    gradient: 'from-lime-500 via-emerald-600 to-teal-900',
    query: 'Badshah Honey Singh Party Hits',
    curatedPlaylistId: 'party-anthems',
  },
];

function cleanUniqueSeeds(raw: string[], max = 6): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const trimmed = String(item || '').trim();
    if (trimmed.length < 2) continue;
    const low = trimmed.toLowerCase();
    if (low === 'unknown artist' || low === 'spotify artist' || low === 'axi ar' || seen.has(low)) {
      continue;
    }
    seen.add(low);
    out.push(trimmed);
    if (out.length >= max) break;
  }
  return out;
}

function getLangName(id: MusicLanguageId): string {
  return MUSIC_LANGUAGES.find((l) => l.id === id)?.name || id;
}

export function buildCuratedPlaylists(params: {
  preferredLanguages?: MusicLanguageId[];
  seedArtists?: string[];
  userName?: string | null;
}): CuratedPlaylistSpec[] {
  const langs = params.preferredLanguages && params.preferredLanguages.length > 0
    ? params.preferredLanguages
    : (['hindi', 'punjabi', 'english'] as MusicLanguageId[]);
  const userSeeds = cleanUniqueSeeds(params.seedArtists || [], 6);
  const langArtists = getSeedArtistsForLanguages(langs);

  const primaryLang = langs[0] || 'hindi';
  const secondaryLang = langs[1] || (primaryLang === 'punjabi' ? 'english' : 'punjabi');
  const primaryLangArtists = getSeedArtistsForLanguages([primaryLang]);
  const secondaryLangArtists = getSeedArtistsForLanguages([secondaryLang]);

  const dailyMix1Seeds = cleanUniqueSeeds(
    [...userSeeds.slice(0, 2), ...primaryLangArtists.slice(0, 4)],
    4
  );
  const dailyMix2Seeds = cleanUniqueSeeds(
    [...userSeeds.slice(2, 4), ...secondaryLangArtists.slice(0, 4)],
    4
  );
  const discoverWeeklySeeds = cleanUniqueSeeds(
    [...userSeeds.slice(1, 3), ...langArtists.slice(2, 6), 'Talwiinder', 'Anuv Jain', 'The Weeknd'],
    4
  );

  const firstName = params.userName?.trim().split(/\s+/)[0] || '';
  const langLabel = formatLanguageNames(langs.slice(0, 2)) || 'Hindi & Punjabi';

  return [
    {
      id: 'top-50-vol-1',
      title: 'Top 50 Vol 1 · Spotify',
      subtitle: '50 Songs · Live Spotify Global & India Top 50',
      description: 'Official Top 50 Vol 1 — 50 verified chart-toppers from Spotify India & Global, auto-updated continuously with brand-new hits.',
      category: 'made-for-you',
      badge: 'TOP 50 · VOL 1',
      gradient: 'from-emerald-500 via-green-600 to-teal-950',
      accentHex: '#1db954',
      queries: [
        'Arijit Singh',
        'The Weeknd',
        'Karan Aujla',
        'Billie Eilish',
        'Diljit Dosanjh',
        'Sabrina Carpenter',
        'Pritam',
        'Bruno Mars',
      ],
      languages: ['hindi', 'english', 'punjabi'],
      tags: ['top 50', 'vol 1', 'spotify', 'charts', 'latest', 'trending', '50 songs'],
      targetCount: 50,
      chartFeed: 'spotify-vol1',
    },
    {
      id: 'top-50-vol-2',
      title: 'Top 50 Vol 2 · YT Music & Spotify',
      subtitle: '50 Songs · YouTube Music & Spotify Viral Drops',
      description: 'Official Top 50 Vol 2 — 50 trending YouTube Music & Spotify viral hits, fresh drops, and non-stop bangers updated live.',
      category: 'made-for-you',
      badge: 'TOP 50 · VOL 2',
      gradient: 'from-rose-500 via-red-600 to-amber-900',
      accentHex: '#ff2d55',
      queries: [
        'AP Dhillon',
        'Shubh',
        'Anirudh Ravichander',
        'Kendrick Lamar',
        'SZA',
        'Talwiinder',
        'Dhanda Nyoliwala',
        'Travis Scott',
      ],
      languages: ['hindi', 'punjabi', 'english'],
      tags: ['top 50', 'vol 2', 'yt music', 'youtube music', 'spotify', 'viral', 'latest', '50 songs'],
      targetCount: 50,
      chartFeed: 'ytmusic-vol2',
    },
    {
      id: 'daily-mix-1',
      title: 'Daily Mix 1',
      subtitle: `${dailyMix1Seeds.slice(0, 3).join(', ')} & more`,
      description: firstName
        ? `Built daily for ${firstName} from your ${getLangName(primaryLang)} vibe and favorite artists.`
        : `Personalized ${getLangName(primaryLang)} rotation refreshed from your listening taste.`,
      category: 'made-for-you',
      badge: 'Daily Mix 01',
      gradient: 'from-amber-500 via-orange-600 to-rose-800',
      accentHex: '#f59e0b',
      queries: dailyMix1Seeds,
      languages: [primaryLang],
      tags: ['daily mix', 'made for you', getLangName(primaryLang).toLowerCase(), ...dailyMix1Seeds.map((s) => s.toLowerCase())],
      personalized: true,
      targetCount: 25,
    },
    {
      id: 'daily-mix-2',
      title: 'Daily Mix 2',
      subtitle: `${dailyMix2Seeds.slice(0, 3).join(', ')} & more`,
      description: `Fresh ${getLangName(secondaryLang)} hits blended with your saved queue and Spotify taste.`,
      category: 'made-for-you',
      badge: 'Daily Mix 02',
      gradient: 'from-cyan-500 via-blue-600 to-indigo-900',
      accentHex: '#06b6d4',
      queries: dailyMix2Seeds,
      languages: [secondaryLang],
      tags: ['daily mix', 'made for you', getLangName(secondaryLang).toLowerCase(), ...dailyMix2Seeds.map((s) => s.toLowerCase())],
      personalized: true,
      targetCount: 25,
    },
    {
      id: 'discover-weekly',
      title: 'Discover Weekly',
      subtitle: `Smart suggestions · ${langLabel}`,
      description: `Hand-picked discoveries and hidden gems matched to your preferred languages and liked songs.`,
      category: 'made-for-you',
      badge: 'Suggested',
      gradient: 'from-fuchsia-500 via-purple-600 to-slate-900',
      accentHex: '#d946ef',
      queries: discoverWeeklySeeds,
      languages: langs.slice(0, 3),
      tags: ['discover', 'weekly', 'recommendations', 'suggestions', ...discoverWeeklySeeds.map((s) => s.toLowerCase())],
      personalized: true,
      targetCount: 30,
    },
    {
      id: 'trending-india',
      title: 'Hindi Top 50 · Latest Bollywood',
      subtitle: '50 Songs · Arijit Singh, Pritam, Shreya Ghoshal, Vishal-Shekhar',
      description: '50 biggest Hindi & Bollywood chart-toppers streaming across India right now — auto-updated with new releases.',
      category: 'desi',
      badge: 'HINDI TOP 50',
      gradient: 'from-emerald-500 via-teal-600 to-slate-900',
      accentHex: '#10b981',
      queries: [
        'Arijit Singh',
        'Pritam',
        'Shreya Ghoshal',
        'Vishal Mishra',
        'Jubin Nautiyal',
        'Sachin-Jigar',
        'Atif Aslam',
        'A.R. Rahman',
      ],
      languages: ['hindi'],
      tags: ['india', 'hindi', 'trending', 'top 50', 'bollywood', 'charts', 'viral', '50 songs'],
      targetCount: 50,
      chartFeed: 'hindi-top50',
    },
    {
      id: 'punjabi-drive',
      title: 'Punjabi Top 50 · Desi Anthems',
      subtitle: '50 Songs · Diljit Dosanjh, Karan Aujla, AP Dhillon, Shubh',
      description: '50 high-octane Punjabi pop hits, highway anthems, and bass-heavy hooks updated live.',
      category: 'desi',
      badge: 'PUNJABI TOP 50',
      gradient: 'from-orange-500 via-red-600 to-zinc-900',
      accentHex: '#f97316',
      queries: [
        'Diljit Dosanjh',
        'Karan Aujla',
        'AP Dhillon',
        'Shubh',
        'Sidhu Moose Wala',
        'Talwiinder',
        'Guru Randhawa',
        'Arjan Dhillon',
      ],
      languages: ['punjabi'],
      tags: ['punjabi', 'top 50', 'drive', 'bhangra', 'diljit', 'karan aujla', 'shubh', 'ap dhillon', '50 songs'],
      targetCount: 50,
      chartFeed: 'punjabi-top50',
    },
    {
      id: 'haryanvi-bass',
      title: 'Haryanvi Bass & Desi Anthems',
      subtitle: 'Dhanda Nyoliwala, Masoom Sharma, KP Kundu',
      description: 'Hard-hitting Haryanvi drops, car bass boosters, and viral desi anthems.',
      category: 'desi',
      badge: 'Desi Bass',
      gradient: 'from-yellow-500 via-amber-600 to-stone-900',
      accentHex: '#eab308',
      queries: ['Dhanda Nyoliwala', 'Masoom Sharma', 'KP Kundu', 'Gulzaar Chhaniwala'],
      languages: ['haryanvi'],
      tags: ['haryanvi', 'desi', 'bass', 'dhanda nyoliwala', 'masoom sharma', 'car'],
    },
    {
      id: 'bollywood-romantic',
      title: 'Bollywood Romantic & Melodic',
      subtitle: 'Arijit Singh, Shreya Ghoshal, Atif Aslam, Jubin Nautiyal',
      description: 'Soulful love ballads, rain-soaked acoustics, and unforgettable cinema melodies.',
      category: 'desi',
      badge: 'Romance',
      gradient: 'from-pink-500 via-rose-600 to-purple-950',
      accentHex: '#ec4899',
      queries: ['Arijit Singh Romantic', 'Shreya Ghoshal', 'Atif Aslam', 'Jubin Nautiyal'],
      languages: ['hindi'],
      tags: ['bollywood', 'romantic', 'love', 'hindi', 'arijit', 'melodic', 'sad'],
    },
    {
      id: 'sufi-coke-studio',
      title: 'Urdu, Sufi & Acoustic Nights',
      subtitle: 'Nusrat Fateh Ali Khan, Ali Sethi, Kaifi Khalil, Anuv Jain',
      description: 'Coke Studio gems, soulful qawwali, and mellow indie-acoustic vocals.',
      category: 'desi',
      badge: 'Sufi & Indie',
      gradient: 'from-amber-700 via-rose-800 to-slate-950',
      accentHex: '#fb7185',
      queries: ['Ali Sethi', 'Kaifi Khalil', 'Nusrat Fateh Ali Khan', 'Anuv Jain'],
      languages: ['urdu', 'hindi'],
      tags: ['urdu', 'sufi', 'coke studio', 'acoustic', 'ghazal', 'indie'],
    },
    {
      id: 'late-night-lofi',
      title: 'Late Night Lo-Fi & Study',
      subtitle: 'Lofi Girl, Slowed & Reverb, Rainy Chill Beats',
      description: 'Warm lo-fi beats and soft slowed melodies engineered for deep focus and midnight coding.',
      category: 'mood',
      badge: 'Focus',
      gradient: 'from-sky-500 via-indigo-700 to-slate-950',
      accentHex: '#38bdf8',
      queries: ['Lofi Girl', 'Bollywood Lofi', 'Jinsang', 'Nujabes'],
      languages: ['lofi', 'hindi'],
      tags: ['lofi', 'study', 'chill', 'focus', 'night', 'relax', 'sleep'],
    },
    {
      id: 'gym-beast-mode',
      title: 'Gym & Beast Mode',
      subtitle: 'Sidhu Moose Wala, Eminem, Travis Scott, KR$NA',
      description: 'Adrenaline-pumping rap, heavy 808s, and unstoppable PR energy for your heaviest sets.',
      category: 'mood',
      badge: 'Workout',
      gradient: 'from-red-600 via-rose-700 to-neutral-950',
      accentHex: '#ef4444',
      queries: ['Sidhu Moose Wala', 'Eminem', 'Travis Scott', 'KRSNA'],
      languages: ['punjabi', 'english', 'hindi'],
      tags: ['gym', 'workout', 'beast mode', 'motivation', 'bass', 'rap', 'phonk'],
    },
    {
      id: 'midnight-drive',
      title: 'Midnight Drive & R&B',
      subtitle: 'The Weeknd, Frank Ocean, SZA, Talwiinder',
      description: 'Neon highway vibes, smooth synthwave, and late-night R&B with spatial 3D clarity.',
      category: 'mood',
      badge: 'Night Drive',
      gradient: 'from-indigo-600 via-violet-800 to-zinc-950',
      accentHex: '#818cf8',
      queries: ['The Weeknd', 'SZA', 'Talwiinder', 'Chase Atlantic'],
      languages: ['english', 'punjabi'],
      tags: ['midnight', 'drive', 'car', 'r&b', 'weeknd', 'night', 'chill'],
    },
    {
      id: 'evergreen-classics',
      title: '90s & 2000s Evergreen Gold',
      subtitle: 'KK, Sonu Nigam, A.R. Rahman, Mohit Chauhan',
      description: 'Timeless Bollywood classics and golden-era anthems that never lose their magic.',
      category: 'mood',
      badge: 'Classics',
      gradient: 'from-amber-600 via-yellow-700 to-stone-950',
      accentHex: '#d97706',
      queries: ['KK Bollywood', 'Sonu Nigam', 'A.R. Rahman', 'Mohit Chauhan'],
      languages: ['hindi'],
      tags: ['90s', '2000s', 'old', 'classic', 'retro', 'kk', 'sonu nigam', 'nostalgia'],
    },
    {
      id: 'global-top-50',
      title: 'English Top 50 · Global Charts',
      subtitle: '50 Songs · The Weeknd, Billie Eilish, Taylor Swift, Dua Lipa',
      description: '50 worldwide English streaming hits and stadium-sized pop anthems updated continuously.',
      category: 'global',
      badge: 'ENGLISH TOP 50',
      gradient: 'from-purple-500 via-fuchsia-600 to-indigo-950',
      accentHex: '#a855f7',
      queries: [
        'The Weeknd',
        'Billie Eilish',
        'Taylor Swift',
        'Dua Lipa',
        'Coldplay',
        'Sabrina Carpenter',
        'Post Malone',
        'Bruno Mars',
      ],
      languages: ['english'],
      tags: ['global', 'pop', 'english', 'international', 'top 50', 'billie eilish', '50 songs'],
      targetCount: 50,
      chartFeed: 'english-top50',
    },
    {
      id: 'hiphop-central',
      title: 'Hip-Hop & Rap Central',
      subtitle: 'Drake, Metro Boomin, Kendrick Lamar, Seedhe Maut',
      description: 'Heavy beats and razor-sharp flows blending global hip-hop icons with Desi hip-hop.',
      category: 'global',
      badge: 'Hip-Hop',
      gradient: 'from-violet-600 via-slate-800 to-black',
      accentHex: '#8b5cf6',
      queries: ['Kendrick Lamar', 'Drake', 'Metro Boomin', 'Seedhe Maut'],
      languages: ['english', 'hindi'],
      tags: ['hip hop', 'rap', 'dhh', 'seedhe maut', 'drake', 'kendrick', 'trap'],
    },
    {
      id: 'party-anthems',
      title: 'Party & Club Anthems',
      subtitle: 'Yo Yo Honey Singh, Badshah, Calvin Harris, David Guetta',
      description: 'Weekend turn-up tracks, dancefloor bangers, and high-energy crowd favorites.',
      category: 'global',
      badge: 'Party',
      gradient: 'from-lime-500 via-emerald-600 to-teal-950',
      accentHex: '#84cc16',
      queries: ['Yo Yo Honey Singh', 'Badshah', 'Calvin Harris', 'David Guetta'],
      languages: ['hindi', 'punjabi', 'english'],
      tags: ['party', 'club', 'dance', 'edm', 'honey singh', 'badshah', 'dj'],
    },
  ];
}

interface CacheEntry {
  at: number;
  tracks: Track[];
}

const CURATED_TRACKS_CACHE = new Map<string, CacheEntry>();
const CURATED_CACHE_TTL_MS = 30 * 60 * 1000;

function mapGenreSafe(raw: unknown): Track['genre'] {
  const g = String(raw || '').toLowerCase();
  if (g.includes('hip') || g.includes('rap')) return 'Hip-Hop';
  if (g.includes('r&b') || g.includes('soul')) return 'R&B';
  if (g.includes('rock') || g.includes('metal') || g.includes('punk')) return 'Rock';
  if (g.includes('electronic') || g.includes('dance') || g.includes('edm')) return 'Electronic';
  if (g.includes('house')) return 'House';
  if (g.includes('indie') || g.includes('alternative')) return 'Indie';
  if (g.includes('acoustic') || g.includes('folk') || g.includes('singer')) return 'Acoustic';
  if (g.includes('ambient') || g.includes('chill')) return 'Ambient';
  if (g.includes('lofi') || g.includes('lo-fi')) return 'Lo-Fi';
  return 'Pop';
}

async function fetchDirectItunesFallback(queries: string[], limit: number): Promise<Track[]> {
  const perQuery = limit >= 40 ? 15 : 10;
  const buckets = await Promise.all(
    queries.slice(0, 8).map(async (q) => {
      try {
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${perQuery}`
        );
        if (!res.ok) return [] as Track[];
        const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
        const items = Array.isArray(data.results) ? data.results : [];
        return items
          .filter((r) => typeof r.trackName === 'string' && typeof r.artistName === 'string')
          .map((r, idx) => {
            const art = String(r.artworkUrl100 || r.artworkUrl60 || '').replace(/100x100bb/i, '600x600bb');
            const ms = Number(r.trackTimeMillis) || 210000;
            return {
              id: `curated_it_${String(r.trackId || `${idx}_${Math.random().toString(36).slice(2, 7)}`)}`,
              title: String(r.trackName),
              artist: String(r.artistName),
              album: String(r.collectionName || 'Single'),
              durationSec: Math.max(30, Math.round(ms / 1000)),
              genre: mapGenreSafe(r.primaryGenreName),
              coverUrl: art,
              audioType: 'youtube' as const,
              audioUrl: '',
              chunkCount: 0,
              mimeType: 'audio/mpeg',
              fileSizeBytes: 0,
              uploaderUid: 'axiar_curated',
              uploaderName: 'AXIAR Curated',
              isPublic: true,
              playCount: 0,
              createdAtMs: Date.now() - idx * 500,
              externalSource: 'spotify' as const,
            } satisfies Track;
          });
      } catch {
        return [] as Track[];
      }
    })
  );

  const merged: Track[] = [];
  const seen = new Set<string>();
  for (let round = 0; round < perQuery && merged.length < limit; round++) {
    for (const bucket of buckets) {
      const item = bucket[round];
      if (!item) continue;
      const key = `${item.title.toLowerCase()}__${item.artist.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= limit) break;
    }
  }
  return merged;
}

export async function fetchCuratedPlaylistTracks(
  playlist: CuratedPlaylistSpec,
  preferredLanguages: MusicLanguageId[] = [],
  limitOverride?: number
): Promise<Track[]> {
  const limit = Math.max(12, Math.min(50, limitOverride ?? playlist.targetCount ?? 24));
  const effectiveLangs = playlist.languages.length > 0 ? playlist.languages : preferredLanguages;
  const cacheKey = `${playlist.id}::${playlist.chartFeed || ''}::${playlist.queries.join('|').toLowerCase()}::${effectiveLangs.join(',')}::${limit}`;
  const cached = CURATED_TRACKS_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.at < CURATED_CACHE_TTL_MS && cached.tracks.length > 0) {
    return cached.tracks;
  }

  let tracks: Track[] = [];
  try {
    const params = new URLSearchParams({
      queries: playlist.queries.join('|'),
      limit: String(limit),
    });
    if (effectiveLangs.length > 0) {
      params.set('languages', effectiveLangs.join(','));
    }
    if (playlist.chartFeed) {
      params.set('chartFeed', playlist.chartFeed);
    }
    const resp = await fetch(resolveApiUrl(`/api/music/curated-playlist?${params.toString()}`));
    if (resp.ok) {
      const data = (await resp.json()) as { tracks?: Track[] };
      if (Array.isArray(data.tracks) && data.tracks.length > 0) {
        tracks = data.tracks;
      }
    }
  } catch {
    tracks = [];
  }

  if (tracks.length < Math.min(limit, 20)) {
    const fallback = await fetchDirectItunesFallback(playlist.queries, limit);
    const seen = new Set(tracks.map((t) => `${t.title.toLowerCase()}__${t.artist.toLowerCase()}`));
    for (const item of fallback) {
      const k = `${item.title.toLowerCase()}__${item.artist.toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      tracks.push(item);
      if (tracks.length >= limit) break;
    }
  }

  if (tracks.length > 0) {
    CURATED_TRACKS_CACHE.set(cacheKey, { at: Date.now(), tracks });
  }
  return tracks;
}
