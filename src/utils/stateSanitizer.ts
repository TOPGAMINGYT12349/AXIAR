import type {
  ImportedExternalPlaylist,
  SpotifyArtistSummary,
  SpotifySavedAlbum,
  SpotifySyncSummary,
  Track,
  UserPlaylist,
} from '../types/music';

/**
 * Pure defensive sanitizers for cached localStorage & remote API payloads so
 * partial or legacy objects can NEVER trigger "Cannot read properties of undefined (reading 'length')".
 */
export function sanitizeTrackArray(raw: unknown): Track[] {
  if (!Array.isArray(raw)) return [];
  const out: Track[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<Track>;
    if (typeof rec.id !== 'string' || !rec.id.trim()) continue;
    out.push({
      id: rec.id,
      title: typeof rec.title === 'string' && rec.title.trim() ? rec.title : 'Untitled Track',
      artist: typeof rec.artist === 'string' && rec.artist.trim() ? rec.artist : 'Unknown Artist',
      album: typeof rec.album === 'string' ? rec.album : 'Single',
      genre: rec.genre || 'Other',
      durationSec: typeof rec.durationSec === 'number' && Number.isFinite(rec.durationSec) ? rec.durationSec : 180,
      coverUrl: typeof rec.coverUrl === 'string' ? rec.coverUrl : '',
      audioType: rec.audioType || 'url',
      audioUrl: typeof rec.audioUrl === 'string' ? rec.audioUrl : '',
      chunkCount: typeof rec.chunkCount === 'number' ? rec.chunkCount : 0,
      mimeType: typeof rec.mimeType === 'string' ? rec.mimeType : 'audio/mpeg',
      fileSizeBytes: typeof rec.fileSizeBytes === 'number' ? rec.fileSizeBytes : 0,
      uploaderUid: typeof rec.uploaderUid === 'string' ? rec.uploaderUid : '',
      uploaderName: typeof rec.uploaderName === 'string' ? rec.uploaderName : 'AXIAR',
      isPublic: rec.isPublic !== false,
      playCount: typeof rec.playCount === 'number' ? rec.playCount : 0,
      createdAtMs: typeof rec.createdAtMs === 'number' ? rec.createdAtMs : Date.now(),
      synthPresetIndex: rec.synthPresetIndex,
      youtubeVideoId: typeof rec.youtubeVideoId === 'string' ? rec.youtubeVideoId : undefined,
      externalSource: rec.externalSource,
    });
  }
  return out;
}

export function sanitizeUserPlaylists(raw: unknown): UserPlaylist[] {
  if (!Array.isArray(raw)) return [];
  const out: UserPlaylist[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<UserPlaylist>;
    if (typeof rec.id !== 'string' || !rec.id.trim()) continue;
    out.push({
      id: rec.id,
      userId: typeof rec.userId === 'string' ? rec.userId : '',
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name : 'My Playlist',
      trackIds: Array.isArray(rec.trackIds)
        ? rec.trackIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : [],
      createdAtMs: typeof rec.createdAtMs === 'number' ? rec.createdAtMs : Date.now(),
      updatedAtMs: typeof rec.updatedAtMs === 'number' ? rec.updatedAtMs : Date.now(),
    });
  }
  return out;
}

export function sanitizeExternalPlaylists(raw: unknown): ImportedExternalPlaylist[] {
  if (!Array.isArray(raw)) return [];
  const out: ImportedExternalPlaylist[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<ImportedExternalPlaylist>;
    if (typeof rec.id !== 'string' || !rec.id.trim()) continue;
    out.push({
      id: rec.id,
      source: rec.source === 'youtube' ? 'youtube' : 'spotify',
      sourceUrl: typeof rec.sourceUrl === 'string' ? rec.sourceUrl : '',
      title: typeof rec.title === 'string' && rec.title.trim() ? rec.title : 'Imported Playlist',
      coverUrl: typeof rec.coverUrl === 'string' ? rec.coverUrl : '',
      tracks: sanitizeTrackArray(rec.tracks),
      importedAtMs: typeof rec.importedAtMs === 'number' ? rec.importedAtMs : Date.now(),
    });
  }
  return out;
}

export function sanitizeSavedAlbums(raw: unknown): SpotifySavedAlbum[] {
  if (!Array.isArray(raw)) return [];
  const out: SpotifySavedAlbum[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<SpotifySavedAlbum>;
    if (typeof rec.id !== 'string' || !rec.id.trim()) continue;
    const tracks = sanitizeTrackArray(rec.tracks);
    out.push({
      id: rec.id,
      title: typeof rec.title === 'string' && rec.title.trim() ? rec.title : 'Untitled Album',
      artist: typeof rec.artist === 'string' && rec.artist.trim() ? rec.artist : 'Unknown Artist',
      coverUrl: typeof rec.coverUrl === 'string' ? rec.coverUrl : '',
      releaseDate: typeof rec.releaseDate === 'string' ? rec.releaseDate : undefined,
      totalTracks:
        typeof rec.totalTracks === 'number' && Number.isFinite(rec.totalTracks)
          ? Math.max(rec.totalTracks, tracks.length)
          : tracks.length,
      sourceUrl: typeof rec.sourceUrl === 'string' ? rec.sourceUrl : undefined,
      tracks,
    });
  }
  return out;
}

export function sanitizeTopArtists(raw: unknown): SpotifyArtistSummary[] {
  if (!Array.isArray(raw)) return [];
  const out: SpotifyArtistSummary[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<SpotifyArtistSummary>;
    if (typeof rec.name !== 'string' || !rec.name.trim()) continue;
    out.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id : `artist_${out.length}`,
      name: rec.name.trim(),
      avatarUrl: typeof rec.avatarUrl === 'string' ? rec.avatarUrl : '',
      genres: Array.isArray(rec.genres)
        ? rec.genres.filter((g): g is string => typeof g === 'string' && g.length > 0)
        : [],
      followers: typeof rec.followers === 'number' ? rec.followers : undefined,
      sourceUrl: typeof rec.sourceUrl === 'string' ? rec.sourceUrl : undefined,
    });
  }
  return out;
}

export function sanitizeSpotifySyncSummary(raw: unknown): SpotifySyncSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<SpotifySyncSummary>;
  const rawProfile = rec.profile && typeof rec.profile === 'object' ? rec.profile : null;
  return {
    profile: {
      id: typeof rawProfile?.id === 'string' && rawProfile.id ? rawProfile.id : 'spotify_user',
      displayName:
        typeof rawProfile?.displayName === 'string' && rawProfile.displayName.trim()
          ? rawProfile.displayName.trim()
          : 'Spotify Listener',
      email: typeof rawProfile?.email === 'string' ? rawProfile.email : null,
      avatarUrl: typeof rawProfile?.avatarUrl === 'string' ? rawProfile.avatarUrl : null,
      product: typeof rawProfile?.product === 'string' ? rawProfile.product : null,
      profileUrl: typeof rawProfile?.profileUrl === 'string' ? rawProfile.profileUrl : null,
    },
    likedTracks: sanitizeTrackArray(rec.likedTracks),
    topTracks: sanitizeTrackArray(rec.topTracks),
    recentTracks: sanitizeTrackArray(rec.recentTracks),
    playlists: sanitizeExternalPlaylists(rec.playlists),
    savedAlbums: sanitizeSavedAlbums(rec.savedAlbums),
    topArtists: sanitizeTopArtists(rec.topArtists),
    syncedAtMs: typeof rec.syncedAtMs === 'number' ? rec.syncedAtMs : Date.now(),
  };
}
