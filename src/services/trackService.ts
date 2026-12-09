import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatFirestoreFriendlyError,
  handleFirestoreError,
  HOST_EMAIL,
  isQuotaExceededError,
  OperationType,
} from '../firebase';
import {
  BLUEPRINT_LIMITS,
  type Genre,
  type ImportedExternalPlaylist,
  type Track,
  type UserPlaylist,
} from '../types/music';
import { resolveApiUrl, resolveMediaUrl } from '../utils/apiBase';
import {
  generateSafeId,
  reassembleBase64ChunksToBytes,
} from '../utils/audioChunker';
import {
  getOfflineTrackBlobUrl,
  isTrackDownloadable,
  saveTrackOffline,
  type OfflineTrackEntry,
} from '../utils/offlineStorage';
import { isHostAccount } from '../utils/playerState';
import { getSynthTrackBlobUrl } from '../utils/synthAudio';

const cloudAudioBlobCache = new Map<string, string>();
const FIRESTORE_WRITE_TIMEOUT_MS = 4_500;
const QUOTA_DAY_STORAGE_KEY = 'axiar_fs_write_quota_pt_day';
let firestoreQuotaCircuitOpen = false;

/**
 * Firebase free-tier daily Firestore quotas reset at midnight Pacific Time (America/Los_Angeles).
 */
function getPacificDayKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function isFirestoreWriteQuotaExhausted(): boolean {
  if (firestoreQuotaCircuitOpen) return true;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (window.localStorage.getItem(QUOTA_DAY_STORAGE_KEY) === getPacificDayKey()) {
        firestoreQuotaCircuitOpen = true;
        return true;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return false;
}

function markFirestoreWriteQuotaExhausted(): void {
  firestoreQuotaCircuitOpen = true;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(QUOTA_DAY_STORAGE_KEY, getPacificDayKey());
    }
  } catch {
    // Ignore storage write errors
  }
}

export function isFirestoreQuotaExhausted(): boolean {
  return isFirestoreWriteQuotaExhausted();
}

function withTimeout<T>(promise: Promise<T>, ms: number, code: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(code)), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export async function fetchHostServerTracks(): Promise<Track[]> {
  try {
    const resp = await fetch(resolveApiUrl('/api/host/tracks'), { cache: 'no-store' });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { tracks?: Track[] };
    return Array.isArray(data.tracks)
      ? data.tracks.map((t) => ({ ...t, audioUrl: resolveMediaUrl(t.audioUrl) }))
      : [];
  } catch {
    return [];
  }
}

export function subscribePublicTracks(
  onTracks: (tracks: Track[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'tracks';
  const q = query(collection(db, path), where('isPublic', '==', true));

  return onSnapshot(
    q,
    (snapshot) => {
      const tracks: Track[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        return {
          id: snap.id,
          title: String(d.title ?? 'Untitled'),
          artist: String(d.artist ?? 'Unknown Artist'),
          album: String(d.album ?? 'Single'),
          genre: (d.genre as Genre) ?? 'Other',
          durationSec: Number(d.durationSec ?? 180),
          coverUrl: String(d.coverUrl ?? ''),
          audioType: d.audioType === 'url' ? 'url' : 'chunks',
          audioUrl: String(d.audioUrl ?? ''),
          chunkCount: Number(d.chunkCount ?? 0),
          mimeType: String(d.mimeType ?? 'audio/mpeg'),
          fileSizeBytes: Number(d.fileSizeBytes ?? 0),
          uploaderUid: String(d.uploaderUid ?? ''),
          uploaderName: String(d.uploaderName ?? 'AXIAR Creator'),
          isPublic: Boolean(d.isPublic),
          playCount: Number(d.playCount ?? 0),
          createdAtMs: timestampToMs(d.createdAt),
        };
      });
      tracks.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onTracks(tracks);
    },
    (error) => {
      if (isQuotaExceededError(error)) {
        markFirestoreWriteQuotaExhausted();
        onError?.(new Error(formatFirestoreFriendlyError(error)));
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export interface UploadTrackPayload {
  title: string;
  artist: string;
  album: string;
  genre: Genre;
  durationSec: number;
  coverUrl: string;
  mode: 'file' | 'url';
  file?: File;
  audioUrl?: string;
}

export interface UploadTrackResult {
  trackId: string;
  storage: 'firestore' | 'server';
  track: Track;
}

export async function uploadTrackToHostServer(
  payload: UploadTrackPayload,
  onProgress?: (percent: number, stage: string) => void
): Promise<UploadTrackResult> {
  const user = auth.currentUser;
  if (!user || !isHostAccount(user.email, user.emailVerified, HOST_EMAIL)) {
    throw new Error('Only the verified AXIAR host account can upload songs.');
  }

  onProgress?.(12, 'Verifying host session...');
  const idToken = await user.getIdToken(true);
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };

  const cleanTitle = payload.title.trim().slice(0, BLUEPRINT_LIMITS.MAX_TITLE_LEN);
  const cleanArtist = payload.artist.trim().slice(0, BLUEPRINT_LIMITS.MAX_ARTIST_LEN);
  const cleanAlbum = (payload.album.trim() || 'Single').slice(0, BLUEPRINT_LIMITS.MAX_ALBUM_LEN);
  const cleanDuration = Math.max(1, Math.min(3600, Math.round(payload.durationSec || 180)));
  const cleanCover = payload.coverUrl.slice(0, BLUEPRINT_LIMITS.MAX_COVER_URL_LEN);

  if (payload.mode === 'url') {
    onProgress?.(60, 'Publishing URL track to AXIAR Host Server...');
    const resp = await fetch(resolveApiUrl('/api/host/tracks'), {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: cleanTitle,
        artist: cleanArtist,
        album: cleanAlbum,
        genre: payload.genre,
        durationSec: cleanDuration,
        coverUrl: cleanCover,
        mode: 'url',
        audioUrl: (payload.audioUrl ?? '').trim(),
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as { track?: Track; error?: string };
    if (!resp.ok || !data.track) {
      throw new Error(data.error || `Host upload failed (HTTP ${resp.status}).`);
    }
    onProgress?.(100, 'Verified & live on AXIAR Host Server');
    return {
      trackId: data.track.id,
      storage: 'server',
      track: { ...data.track, audioUrl: resolveMediaUrl(data.track.audioUrl) },
    };
  }

  // Chunked 512 KB slice upload — immune to reverse proxy / Cloud Run HTTP 413 limits
  if (!payload.file) {
    throw new Error('No audio file selected.');
  }

  const rawBytes = new Uint8Array(await payload.file.arrayBuffer());
  if (rawBytes.length === 0 || rawBytes.length > BLUEPRINT_LIMITS.MAX_HOST_FILE_SIZE_BYTES) {
    throw new Error('Audio file must be between 1 byte and 15 MB.');
  }

  const mimeType = (/^audio\//i.test(payload.file.type) ? payload.file.type : 'audio/mpeg').slice(0, 64);
  const CHUNK_SIZE = 512 * 1024;
  const totalChunks = Math.ceil(rawBytes.length / CHUNK_SIZE);

  onProgress?.(18, 'Initializing verified host upload...');
  const initResp = await fetch(resolveApiUrl('/api/host/tracks/upload-init'), {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      title: cleanTitle,
      artist: cleanArtist,
      album: cleanAlbum,
      genre: payload.genre,
      durationSec: cleanDuration,
      coverUrl: cleanCover,
      mimeType,
      totalChunks,
      totalBytes: rawBytes.length,
    }),
  });
  const initData = (await initResp.json().catch(() => ({}))) as {
    uploadId?: string;
    error?: string;
  };
  if (!initResp.ok || !initData.uploadId) {
    throw new Error(initData.error || `Could not start upload (HTTP ${initResp.status}).`);
  }

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const slice = rawBytes.subarray(start, Math.min(start + CHUNK_SIZE, rawBytes.length));
    const sliceBase64 = bytesToBase64(slice);
    const pct = 20 + Math.round(((i + 0.5) / totalChunks) * 70);
    onProgress?.(pct, `Uploading audio slice ${i + 1} of ${totalChunks}...`);

    const chunkResp = await fetch(resolveApiUrl('/api/host/tracks/upload-chunk'), {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        uploadId: initData.uploadId,
        index: i,
        dataBase64: sliceBase64,
      }),
    });
    if (!chunkResp.ok) {
      const errData = (await chunkResp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `Audio slice ${i + 1} failed (HTTP ${chunkResp.status}).`);
    }
  }

  onProgress?.(94, 'Verifying audio file on AXIAR Host Server...');
  const completeResp = await fetch(resolveApiUrl('/api/host/tracks/upload-complete'), {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ uploadId: initData.uploadId }),
  });
  const completeData = (await completeResp.json().catch(() => ({}))) as {
    track?: Track;
    error?: string;
  };
  if (!completeResp.ok || !completeData.track) {
    throw new Error(completeData.error || `Finalizing upload failed (HTTP ${completeResp.status}).`);
  }

  onProgress?.(100, 'Verified & live on AXIAR Host Server');
  return {
    trackId: completeData.track.id,
    storage: 'server',
    track: { ...completeData.track, audioUrl: resolveMediaUrl(completeData.track.audioUrl) },
  };
}

export async function deleteHostServerTrack(trackId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isHostAccount(user.email, user.emailVerified, HOST_EMAIL)) {
    throw new Error('Only the verified AXIAR host account can delete tracks.');
  }
  const idToken = await user.getIdToken(true);
  const resp = await fetch(resolveApiUrl(`/api/host/tracks/${encodeURIComponent(trackId)}`), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Could not delete host track (HTTP ${resp.status}).`);
  }
}

export async function uploadTrackToCloud(
  payload: UploadTrackPayload,
  onProgress?: (percent: number, stage: string) => void
): Promise<UploadTrackResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with the AXIAR host Google account to upload songs.');
  }
  if (!isHostAccount(user.email, user.emailVerified, HOST_EMAIL)) {
    throw new Error('Only the verified AXIAR host account can upload songs.');
  }

  // Publish directly via the verified AXIAR Host Server (Firebase ID token verified server-side,
  // 512 KB chunked uploads up to 15 MB, atomic catalog persistence, HTTP Range streaming, and
  // zero Firestore daily write-unit consumption).
  return uploadTrackToHostServer(payload, onProgress);
}

interface ServerPlaylistDto {
  id: string;
  source: 'youtube' | 'spotify';
  sourceUrl: string;
  title: string;
  coverUrl: string;
  publishedBy?: string;
  publishedAtMs?: number;
  tracks: Array<{
    id: string;
    title: string;
    artist: string;
    album: string;
    durationSec: number;
    coverUrl: string;
    youtubeVideoId?: string;
    externalSource: 'youtube' | 'spotify';
  }>;
}

function hydrateExternalPlaylistDto(dto: ServerPlaylistDto, isHostPublic = false): ImportedExternalPlaylist {
  const now = dto.publishedAtMs || Date.now();
  const tracks: Track[] = (dto.tracks || []).map((item) => ({
    id: item.id,
    title: item.title,
    artist: item.artist,
    album: item.album,
    genre: 'Other',
    durationSec: item.durationSec || 195,
    coverUrl: item.coverUrl || dto.coverUrl || '',
    audioType: 'youtube',
    audioUrl: dto.sourceUrl,
    chunkCount: 0,
    mimeType: 'audio/mpeg',
    fileSizeBytes: 0,
    uploaderUid: isHostPublic ? 'host' : 'external',
    uploaderName: isHostPublic
      ? `${dto.publishedBy || 'AXIAR Host'} · ${item.externalSource === 'spotify' ? 'Spotify' : 'YT Music'}`
      : item.externalSource === 'spotify'
        ? 'Spotify'
        : 'YouTube Music',
    isPublic: isHostPublic,
    playCount: 0,
    createdAtMs: now,
    youtubeVideoId: item.youtubeVideoId,
    externalSource: item.externalSource,
  }));

  return {
    id: dto.id || generateSafeId(dto.source === 'spotify' ? 'sppl' : 'ytpl'),
    source: dto.source,
    sourceUrl: dto.sourceUrl,
    title: dto.title,
    coverUrl: dto.coverUrl,
    tracks,
    importedAtMs: now,
  };
}

export async function fetchHostPublicPlaylists(): Promise<ImportedExternalPlaylist[]> {
  try {
    const resp = await fetch(resolveApiUrl('/api/host/playlists'), { cache: 'no-store' });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { playlists?: ServerPlaylistDto[] };
    return Array.isArray(data.playlists)
      ? data.playlists.map((pl) => hydrateExternalPlaylistDto(pl, true))
      : [];
  } catch {
    return [];
  }
}

export async function publishHostPublicPlaylist(
  url: string,
  customTitle?: string
): Promise<ImportedExternalPlaylist> {
  const user = auth.currentUser;
  if (!user || !isHostAccount(user.email, user.emailVerified, HOST_EMAIL)) {
    throw new Error('Only the verified AXIAR host account can publish playlists for everyone.');
  }
  const idToken = await user.getIdToken(true);
  const resp = await fetch(resolveApiUrl('/api/host/playlists'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ url: url.trim(), title: customTitle?.trim() || undefined }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    playlist?: ServerPlaylistDto;
    error?: string;
  };
  if (!resp.ok || !data.playlist) {
    throw new Error(data.error || `Could not publish playlist (HTTP ${resp.status}).`);
  }
  return hydrateExternalPlaylistDto(data.playlist, true);
}

export async function deleteHostPublicPlaylist(playlistId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isHostAccount(user.email, user.emailVerified, HOST_EMAIL)) {
    throw new Error('Only the verified AXIAR host account can delete host playlists.');
  }
  const idToken = await user.getIdToken(true);
  const resp = await fetch(resolveApiUrl(`/api/host/playlists/${encodeURIComponent(playlistId)}`), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Could not delete host playlist (HTTP ${resp.status}).`);
  }
}

export async function importExternalPlaylistFromServer(
  url: string
): Promise<ImportedExternalPlaylist> {
  const resp = await fetch(resolveApiUrl('/api/playlist/import'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    playlist?: Omit<ServerPlaylistDto, 'id'>;
  };

  if (!resp.ok || !data.playlist) {
    throw new Error(data.error || 'Unable to import this playlist link.');
  }

  return hydrateExternalPlaylistDto(
    {
      ...data.playlist,
      id: generateSafeId(data.playlist.source === 'spotify' ? 'sppl' : 'ytpl'),
    },
    false
  );
}

export async function resolveExternalTrackStream(
  title: string,
  artist: string,
  durationSec?: number
): Promise<{ videoId: string; videoIds: string[]; coverUrl: string }> {
  const params = new URLSearchParams({ title, artist });
  if (typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0) {
    params.set('durationSec', String(Math.round(durationSec)));
  }
  const resp = await fetch(resolveApiUrl(`/api/playlist/resolve-stream?${params.toString()}`));
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    videoId?: string;
    videoIds?: string[];
    coverUrl?: string;
    error?: string;
  };
  if (!resp.ok || !data.videoId) {
    throw new Error(data.error || `Could not locate stream for "${title}".`);
  }
  const videoIds =
    Array.isArray(data.videoIds) && data.videoIds.length > 0
      ? data.videoIds.filter((id): id is string => typeof id === 'string' && id.length === 11)
      : [data.videoId];
  return {
    videoId: data.videoId,
    videoIds: videoIds.length > 0 ? videoIds : [data.videoId],
    coverUrl: data.coverUrl || '',
  };
}

export async function resolveTrackAudioUrl(
  track: Track,
  options?: { skipOfflineCache?: boolean }
): Promise<string> {
  // Always prefer locally downloaded IndexedDB audio first so offline playback works seamlessly!
  if (!options?.skipOfflineCache) {
    const offlineUrl = await getOfflineTrackBlobUrl(track.id);
    if (offlineUrl) return offlineUrl;
  }

  if (track.audioType === 'builtin') {
    return getSynthTrackBlobUrl(track.synthPresetIndex ?? 0);
  }
  if (track.audioType === 'local' || track.audioType === 'url') {
    if (!track.audioUrl || !track.audioUrl.trim()) {
      throw new Error('Audio stream URL is missing for this track.');
    }
    return resolveMediaUrl(track.audioUrl);
  }

  const cached = cloudAudioBlobCache.get(track.id);
  if (cached) return cached;

  const chunksPath = `tracks/${track.id}/chunks`;
  try {
    const q = query(collection(db, chunksPath), where('isPublic', '==', true));
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      throw new Error('Audio stream chunks could not be found for this track.');
    }
    const ordered = snapshot.docs
      .map((d) => ({
        index: Number(d.data().index ?? 0),
        data: String(d.data().data ?? ''),
      }))
      .sort((a, b) => a.index - b.index);

    const bytes = reassembleBase64ChunksToBytes(ordered.map((o) => o.data));
    if (bytes.length === 0) {
      throw new Error('Audio stream data is empty for this track.');
    }
    const safeMime = /^audio\//i.test(track.mimeType || '') ? track.mimeType : 'audio/mpeg';
    const blob = new Blob([bytes.slice().buffer], { type: safeMime });
    const url = URL.createObjectURL(blob);
    cloudAudioBlobCache.set(track.id, url);
    return url;
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreWriteQuotaExhausted();
      throw new Error(formatFirestoreFriendlyError(error));
    }
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }
}

export async function downloadTrackForOffline(track: Track): Promise<OfflineTrackEntry> {
  if (!isTrackDownloadable(track)) {
    throw new Error('This track cannot be downloaded for offline play.');
  }

  let sourceUrl: string;
  if (track.audioType === 'youtube') {
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist || '',
    });
    if (track.youtubeVideoId) params.set('videoId', track.youtubeVideoId);
    if (track.durationSec > 0) params.set('durationSec', String(Math.round(track.durationSec)));
    sourceUrl = resolveApiUrl(`/api/audio/offline-stream?${params.toString()}`);
  } else {
    sourceUrl = await resolveTrackAudioUrl(track, { skipOfflineCache: true });
  }

  const resp = await fetch(sourceUrl);
  if (!resp.ok) {
    let serverErr = '';
    try {
      const errJson = (await resp.json()) as { error?: string };
      serverErr = errJson.error || '';
    } catch {
      // Non-JSON error
    }
    throw new Error(serverErr || `Could not download "${track.title}" (HTTP ${resp.status}).`);
  }
  const blob = await resp.blob();
  if (!blob || blob.size === 0) {
    throw new Error(`Downloaded audio file for "${track.title}" was empty.`);
  }
  return saveTrackOffline(track, blob);
}

export async function incrementTrackPlayCount(_track: Track): Promise<void> {
  // Intentionally a no-op to avoid consuming Firestore daily free write units on playback.
  return;
}

export async function deleteCloudTrack(track: Track): Promise<void> {
  const user = auth.currentUser;
  if (!user || !isHostAccount(user.email, user.emailVerified, HOST_EMAIL)) {
    throw new Error('Only the verified AXIAR host account can delete tracks.');
  }

  if (track.id.startsWith('host_')) {
    await deleteHostServerTrack(track.id);
    return;
  }

  if (isFirestoreWriteQuotaExhausted()) {
    throw new Error(
      formatFirestoreFriendlyError(new Error('resource-exhausted: Firestore daily quota reached'))
    );
  }

  if (track.audioType === 'chunks' && track.chunkCount > 0) {
    const chunksPath = `tracks/${track.id}/chunks`;
    try {
      const q = query(collection(db, chunksPath), where('isPublic', '==', true));
      const snap = await getDocs(q);
      for (const chunkDoc of snap.docs) {
        await withTimeout(
          deleteDoc(chunkDoc.ref),
          FIRESTORE_WRITE_TIMEOUT_MS,
          'resource-exhausted: Firestore write timed out'
        );
      }
    } catch (error) {
      if (isQuotaExceededError(error)) {
        markFirestoreWriteQuotaExhausted();
        throw new Error(formatFirestoreFriendlyError(error));
      }
      handleFirestoreError(error, OperationType.DELETE, chunksPath);
    }
  }

  const trackPath = `tracks/${track.id}`;
  try {
    await withTimeout(
      deleteDoc(doc(db, 'tracks', track.id)),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'resource-exhausted: Firestore write timed out'
    );
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreWriteQuotaExhausted();
      throw new Error(formatFirestoreFriendlyError(error));
    }
    handleFirestoreError(error, OperationType.DELETE, trackPath);
  }

  const cached = cloudAudioBlobCache.get(track.id);
  if (cached) {
    URL.revokeObjectURL(cached);
    cloudAudioBlobCache.delete(track.id);
  }
}

export function subscribeUserLikes(
  userId: string,
  onLikes: (likedIds: Set<string>) => void,
  onQuotaFallback?: () => void
): Unsubscribe {
  const path = `users/${userId}/likes`;
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const next = new Set<string>();
      snap.docs.forEach((d) => next.add(d.id));
      onLikes(next);
    },
    (error) => {
      if (isQuotaExceededError(error)) {
        markFirestoreWriteQuotaExhausted();
        onQuotaFallback?.();
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        onQuotaFallback?.();
      }
    }
  );
}

export async function toggleUserLikeCloud(
  userId: string,
  trackId: string,
  currentlyLiked: boolean
): Promise<void> {
  if (isFirestoreWriteQuotaExhausted()) {
    throw new Error('resource-exhausted: Firestore daily quota reached');
  }
  const likePath = `users/${userId}/likes/${trackId}`;
  try {
    if (currentlyLiked) {
      await withTimeout(
        deleteDoc(doc(db, 'users', userId, 'likes', trackId)),
        FIRESTORE_WRITE_TIMEOUT_MS,
        'resource-exhausted: Firestore daily quota reached'
      );
    } else {
      await withTimeout(
        setDoc(doc(db, 'users', userId, 'likes', trackId), {
          userId,
          trackId,
          createdAt: serverTimestamp(),
        }),
        FIRESTORE_WRITE_TIMEOUT_MS,
        'resource-exhausted: Firestore daily quota reached'
      );
    }
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreWriteQuotaExhausted();
      throw error;
    }
    handleFirestoreError(
      error,
      currentlyLiked ? OperationType.DELETE : OperationType.CREATE,
      likePath
    );
  }
}

export function subscribeUserPlaylists(
  userId: string,
  onPlaylists: (playlists: UserPlaylist[]) => void,
  onQuotaFallback?: () => void
): Unsubscribe {
  const path = `users/${userId}/playlists`;
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const list: UserPlaylist[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? userId),
          name: String(data.name ?? 'Untitled Playlist'),
          trackIds: Array.isArray(data.trackIds) ? data.trackIds.map(String) : [],
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onPlaylists(list);
    },
    (error) => {
      if (isQuotaExceededError(error)) {
        markFirestoreWriteQuotaExhausted();
        onQuotaFallback?.();
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        onQuotaFallback?.();
      }
    }
  );
}

export async function createUserPlaylistCloud(
  userId: string,
  name: string,
  initialTrackIds: string[] = []
): Promise<string> {
  if (isFirestoreWriteQuotaExhausted()) {
    throw new Error('resource-exhausted: Firestore daily quota reached');
  }
  const playlistId = generateSafeId('pl');
  const cleanName = name.trim().slice(0, BLUEPRINT_LIMITS.MAX_PLAYLIST_NAME_LEN);
  const trackIds = initialTrackIds.slice(0, BLUEPRINT_LIMITS.MAX_PLAYLIST_TRACKS);
  const path = `users/${userId}/playlists/${playlistId}`;
  try {
    await withTimeout(
      setDoc(doc(db, 'users', userId, 'playlists', playlistId), {
        userId,
        name: cleanName,
        trackIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'resource-exhausted: Firestore daily quota reached'
    );
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreWriteQuotaExhausted();
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return playlistId;
}

export async function addTrackToPlaylistCloud(
  userId: string,
  playlist: UserPlaylist,
  trackId: string
): Promise<void> {
  if (playlist.trackIds.includes(trackId)) return;
  if (isFirestoreWriteQuotaExhausted()) {
    throw new Error('resource-exhausted: Firestore daily quota reached');
  }
  const nextIds = [...playlist.trackIds, trackId].slice(0, BLUEPRINT_LIMITS.MAX_PLAYLIST_TRACKS);
  const path = `users/${userId}/playlists/${playlist.id}`;
  try {
    await withTimeout(
      updateDoc(doc(db, 'users', userId, 'playlists', playlist.id), {
        trackIds: nextIds,
        updatedAt: serverTimestamp(),
      }),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'resource-exhausted: Firestore daily quota reached'
    );
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreWriteQuotaExhausted();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeTrackFromPlaylistCloud(
  userId: string,
  playlist: UserPlaylist,
  trackId: string
): Promise<void> {
  if (isFirestoreWriteQuotaExhausted()) {
    throw new Error('resource-exhausted: Firestore daily quota reached');
  }
  const nextIds = playlist.trackIds.filter((id) => id !== trackId);
  const path = `users/${userId}/playlists/${playlist.id}`;
  try {
    await withTimeout(
      updateDoc(doc(db, 'users', userId, 'playlists', playlist.id), {
        trackIds: nextIds,
        updatedAt: serverTimestamp(),
      }),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'resource-exhausted: Firestore daily quota reached'
    );
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreWriteQuotaExhausted();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renameUserPlaylistCloud(
  userId: string,
  playlistId: string,
  newName: string
): Promise<void> {
  const cleanName = newName.trim().slice(0, BLUEPRINT_LIMITS.MAX_PLAYLIST_NAME_LEN);
  if (!cleanName) return;
  if (isFirestoreWriteQuotaExhausted()) {
    throw new Error('resource-exhausted: Firestore daily quota reached');
  }
  const path = `users/${userId}/playlists/${playlistId}`;
  try {
    await withTimeout(
      updateDoc(doc(db, 'users', userId, 'playlists', playlistId), {
        name: cleanName,
        updatedAt: serverTimestamp(),
      }),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'resource-exhausted: Firestore daily quota reached'
    );
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreWriteQuotaExhausted();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserPlaylistCloud(userId: string, playlistId: string): Promise<void> {
  if (isFirestoreWriteQuotaExhausted()) {
    throw new Error('resource-exhausted: Firestore daily quota reached');
  }
  const path = `users/${userId}/playlists/${playlistId}`;
  try {
    await withTimeout(
      deleteDoc(doc(db, 'users', userId, 'playlists', playlistId)),
      FIRESTORE_WRITE_TIMEOUT_MS,
      'resource-exhausted: Firestore daily quota reached'
    );
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreWriteQuotaExhausted();
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Resizes and compresses a user-selected cover image file to a crisp 320x320 JPEG Data URL
 * strictly under the blueprint coverUrl limit.
 */
export async function compressCoverImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const size = 320;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not initialize image canvas.'));
        return;
      }
      const minDim = Math.min(img.width, img.height);
      const sx = (img.width - minDim) / 2;
      const sy = (img.height - minDim) / 2;
      ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      if (dataUrl.length > BLUEPRINT_LIMITS.MAX_COVER_URL_LEN) {
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      } else {
        resolve(dataUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Could not read the selected cover image.'));
    };
    img.src = objUrl;
  });
}

export async function readAudioFileDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    const cleanup = () => URL.revokeObjectURL(url);
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration) : 180;
      cleanup();
      resolve(Math.max(1, Math.min(3600, dur)));
    };
    audio.onerror = () => {
      cleanup();
      resolve(180);
    };
    audio.src = url;
  });
}
