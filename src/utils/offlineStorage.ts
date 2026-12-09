import type { Track } from '../types/music';

const DB_NAME = 'axiar_offline_audio_v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

export interface OfflineTrackEntry {
  id: string;
  track: Track;
  sizeBytes: number;
  downloadedAtMs: number;
}

interface StoredOfflineRecord extends OfflineTrackEntry {
  blob: Blob;
}

const offlineObjectUrls = new Map<string, string>();
let dbPromise: Promise<IDBDatabase> | null = null;

export function isTrackDownloadable(track: Track | null | undefined): boolean {
  if (!track || !track.id || !track.title) return false;
  return true;
}

function openOfflineDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('Offline storage is unavailable in this browser.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Could not open offline audio database.'));
    };
  });

  return dbPromise;
}

export async function saveTrackOffline(track: Track, blob: Blob): Promise<OfflineTrackEntry> {
  if (!blob || blob.size === 0) {
    throw new Error('Audio data is empty and cannot be saved offline.');
  }
  const db = await openOfflineDb();
  const record: StoredOfflineRecord = {
    id: track.id,
    track: {
      ...track,
      fileSizeBytes: blob.size || track.fileSizeBytes,
    },
    blob,
    sizeBytes: blob.size,
    downloadedAtMs: Date.now(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store offline track.'));
  });

  const prevUrl = offlineObjectUrls.get(track.id);
  if (prevUrl) {
    URL.revokeObjectURL(prevUrl);
  }
  offlineObjectUrls.set(track.id, URL.createObjectURL(blob));

  return {
    id: record.id,
    track: record.track,
    sizeBytes: record.sizeBytes,
    downloadedAtMs: record.downloadedAtMs,
  };
}

export async function getOfflineTrackBlobUrl(trackId: string): Promise<string | null> {
  const cached = offlineObjectUrls.get(trackId);
  if (cached) return cached;

  try {
    const db = await openOfflineDb();
    const record = await new Promise<StoredOfflineRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(trackId);
      req.onsuccess = () => resolve(req.result as StoredOfflineRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!record?.blob || record.blob.size === 0) return null;
    const url = URL.createObjectURL(record.blob);
    offlineObjectUrls.set(trackId, url);
    return url;
  } catch {
    return null;
  }
}

export async function listOfflineTracks(): Promise<OfflineTrackEntry[]> {
  try {
    const db = await openOfflineDb();
    const records = await new Promise<StoredOfflineRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredOfflineRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    return records
      .map(({ id, track, sizeBytes, downloadedAtMs }) => ({
        id,
        track,
        sizeBytes,
        downloadedAtMs,
      }))
      .sort((a, b) => b.downloadedAtMs - a.downloadedAtMs);
  } catch {
    return [];
  }
}

export async function deleteOfflineTrack(trackId: string): Promise<void> {
  const prevUrl = offlineObjectUrls.get(trackId);
  if (prevUrl) {
    URL.revokeObjectURL(prevUrl);
    offlineObjectUrls.delete(trackId);
  }
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore delete failures if DB unavailable
  }
}

export function getOfflineStorageBytes(entries: OfflineTrackEntry[]): number {
  return entries.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
}
