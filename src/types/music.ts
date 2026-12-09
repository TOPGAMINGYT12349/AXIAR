export const GENRES = [
  'Electronic',
  'Lo-Fi',
  'Hip-Hop',
  'Pop',
  'Ambient',
  'Rock',
  'Indie',
  'R&B',
  'House',
  'Acoustic',
  'Other',
] as const;

export type Genre = (typeof GENRES)[number];

export type TrackSourceType = 'builtin' | 'chunks' | 'url' | 'local' | 'youtube';

export type FpsTarget = 60 | 120;

export type QualityTier = 'low' | 'medium' | 'high' | 'peak';

export type RepeatMode = 'off' | 'all' | 'one';

export type AppView =
  | 'discover'
  | 'search'
  | 'albums'
  | 'community'
  | 'library'
  | 'analytics'
  | 'connect'
  | 'host-pulse'
  | 'upload'
  | 'install'
  | 'help'
  | 'settings'
  | 'about';

export interface ListenerPresenceTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  durationSec?: number;
  positionSec?: number;
  positionUpdatedAtMs?: number;
}

export interface ListenerPresence {
  sessionId: string;
  uid: string | null;
  displayName: string;
  email: string | null;
  accountType: 'google' | 'local' | 'guest';
  isHost: boolean;
  platform: 'windows-exe' | 'web-desktop' | 'mobile';
  theme: string;
  qualityTier: string;
  languages: string[];
  isPlaying: boolean;
  currentTrack: ListenerPresenceTrack | null;
  connectedAtMs: number;
  lastActiveMs: number;
}

export interface HostListenersSnapshot {
  totalOnline: number;
  activeListeners: number;
  listeners: ListenerPresence[];
  updatedAtMs: number;
}

export type SoundPresetId =
  | 'off'
  | 'dolby-atmos'
  | 'dolby-cinema'
  | 'spatial-3d'
  | '8d-audio'
  | 'bass-boost'
  | 'vocal-studio'
  | 'hires-flat'
  | 'electronic'
  | 'late-night'
  | 'custom';

export interface SoundEnhancementSettings {
  enabled: boolean;
  preset: SoundPresetId;
  dolbySpatial: boolean;
  audio3D: boolean;
  audio8D: boolean;
  audio8DSpeed: number; // 0.05..0.50 Hz orbit speed
  spatialDepth: number; // 0..100
  bassBoost: number; // 0..12 dB
  vocalClarity: number; // 0..10 dB
  loudnessNorm: boolean;
  eqBands: number[]; // 10 bands, each -12..+12 dB
}

export interface SpotifySavedAlbum {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  releaseDate?: string;
  totalTracks: number;
  sourceUrl?: string;
  tracks: Track[];
}

export interface SpotifyArtistSummary {
  id: string;
  name: string;
  avatarUrl: string;
  genres: string[];
  followers?: number;
  sourceUrl?: string;
}

export interface AlbumCollection {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  releaseYear?: string;
  releaseDate?: string;
  copyright?: string;
  genre: string;
  trackCount: number;
  source: 'library' | 'spotify' | 'global' | 'host';
  tracks: Track[];
  externalAlbumId?: string;
  sourceUrl?: string;
  moreByArtist?: AlbumCollection[];
}

export type ThemeId =
  | 'amoled-dark'
  | 'liquid-glass'
  | 'clear-glass'
  | 'nothing-ui'
  | 'modern-light'
  | 'thor-odinforce'
  | 'marvel-studios'
  | 'marvel-ironman'
  | 'marvel-doom'
  | 'marvel-spiderman'
  | 'marvel-captain'
  | 'marvel-strange'
  | 'batman'
  | 'dc-universe'
  | 'wednesday'
  | 'king-srk'
  | 'dune'
  | 'stranger-hawkins'
  | 'stranger-upsidedown';

export type WidgetMode = 'compact' | 'expanded';

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsResponse {
  found: boolean;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  instrumental: boolean;
  matchedTrack?: string;
  matchedArtist?: string;
  matchedAlbum?: string;
  source: string;
  error?: string;
}

export interface DiscordUserProfile {
  id: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
}

export interface DiscordActivityPayload {
  type: 2;
  name: 'AXIAR';
  details: string;
  state: string;
  timestamps?: {
    start?: number;
    end?: number;
  };
  assets?: {
    large_image?: string;
    large_text?: string;
    small_image?: string;
    small_text?: string;
  };
  buttons?: Array<{ label: string; url: string }>;
}

export interface LocalProfile {
  id: string;
  displayName: string;
  createdAtMs: number;
}

export interface SpotifyUserProfile {
  id: string;
  displayName: string;
  email?: string | null;
  avatarUrl: string | null;
  product?: string | null;
  profileUrl?: string | null;
}

export interface SpotifySyncSummary {
  profile: SpotifyUserProfile;
  likedTracks: Track[];
  topTracks: Track[];
  recentTracks: Track[];
  playlists: ImportedExternalPlaylist[];
  savedAlbums?: SpotifySavedAlbum[];
  topArtists?: SpotifyArtistSummary[];
  syncedAtMs: number;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: 'release' | 'chat' | 'sync' | 'milestone' | 'system';
  createdAtMs: number;
  read: boolean;
  actionView?: AppView;
}

export interface TrackListenStat {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  genre: Genre;
  coverUrl: string;
  playCount: number;
  totalSeconds: number;
  lastPlayedMs: number;
  trackSnapshot?: Track;
}

export interface ListeningAnalyticsState {
  totalSeconds: number;
  totalPlays: number;
  dailySeconds: Record<string, number>; // YYYY-MM-DD -> seconds
  hourlySeconds: Record<string, number>; // "0".."23" -> seconds
  tracks: Record<string, TrackListenStat>;
  artists: Record<string, { name: string; seconds: number; plays: number }>;
  genres: Record<string, { name: string; seconds: number; plays: number }>;
  milestonesUnlocked: number[];
  firstActiveMs: number;
  lastActiveMs: number;
}

export interface ChatSharedTrack {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  audioType: TrackSourceType;
  audioUrl: string;
  durationSec: number;
  genre: Genre;
  album: string;
  youtubeVideoId?: string;
  externalSource?: 'youtube' | 'spotify';
}

export interface ChatMessage {
  id: string;
  room: 'public' | 'private';
  threadUid?: string; // For private 1-on-1 host chat, identifies the listener's UID
  senderUid: string;
  senderName: string;
  senderPhotoUrl?: string | null;
  isHost: boolean;
  text: string;
  sharedTrack?: ChatSharedTrack | null;
  createdAtMs: number;
}

export interface PrivateChatThreadSummary {
  threadUid: string;
  userName: string;
  userPhotoUrl?: string | null;
  lastMessage: string;
  lastMessageAtMs: number;
  messageCount: number;
}

export interface FeedbackEntry {
  id: string;
  visibility: 'public' | 'private';
  category: 'feedback' | 'song-request' | 'bug' | 'feature';
  rating: number;
  message: string;
  authorUid: string;
  authorName: string;
  authorPhotoUrl?: string | null;
  isHost: boolean;
  hostReply?: string | null;
  hostReplyAtMs?: number | null;
  createdAtMs: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: Genre;
  durationSec: number;
  coverUrl: string;
  audioType: TrackSourceType;
  audioUrl: string;
  chunkCount: number;
  mimeType: string;
  fileSizeBytes: number;
  uploaderUid: string;
  uploaderName: string;
  isPublic: boolean;
  playCount: number;
  createdAtMs: number;
  synthPresetIndex?: number;
  youtubeVideoId?: string;
  externalSource?: 'youtube' | 'spotify';
}

export interface ImportedExternalPlaylist {
  id: string;
  source: 'youtube' | 'spotify';
  sourceUrl: string;
  title: string;
  coverUrl: string;
  tracks: Track[];
  importedAtMs: number;
}

export interface UserPlaylist {
  id: string;
  userId: string;
  name: string;
  trackIds: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

/**
 * Validation limits synchronized verbatim with firebase-blueprint.json & firestore.rules.
 */
export const BLUEPRINT_LIMITS = {
  MAX_TITLE_LEN: 120,
  MAX_ARTIST_LEN: 100,
  MAX_ALBUM_LEN: 100,
  MAX_UPLOADER_NAME_LEN: 60,
  MAX_AUDIO_URL_LEN: 2000,
  MAX_COVER_URL_LEN: 120000,
  MAX_FILE_SIZE_BYTES: 10 * 1024 * 1024, // 10 MB safe cap under 12 MB Firestore rule ceiling
  MAX_HOST_FILE_SIZE_BYTES: 15 * 1024 * 1024, // 15 MB chunked AXIAR Host Server upload cap
  RULE_MAX_FILE_SIZE_BYTES: 12582912, // 12 MB exact rule ceiling
  RAW_CHUNK_BYTES: 420 * 1024, // ~560 KB base64 (< 650 KB rule cap, well under 1 MB Firestore limit)
  MAX_CHUNK_B64_LEN: 650000,
  MAX_CHUNK_COUNT: 32,
  MAX_PLAYLIST_NAME_LEN: 80,
  MAX_PLAYLIST_TRACKS: 100,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
} as const;
