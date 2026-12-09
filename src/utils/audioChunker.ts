import { BLUEPRINT_LIMITS, GENRES, type Genre } from '../types/music';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let output = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;
    output += BASE64_CHARS[(triplet >> 18) & 0x3f];
    output += BASE64_CHARS[(triplet >> 12) & 0x3f];
    output += has1 ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    output += has2 ? BASE64_CHARS[triplet & 0x3f] : '=';
  }
  return output;
}

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  if (clean.length === 0) return new Uint8Array(0);

  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;

  const byteLength = Math.floor((clean.length * 3) / 4) - padding;
  const out = new Uint8Array(byteLength);

  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);

    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < byteLength) out[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < byteLength) out[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < byteLength) out[outIdx++] = triplet & 0xff;
  }
  return out;
}

export function splitBytesToBase64Chunks(
  bytes: Uint8Array,
  rawChunkSize: number = BLUEPRINT_LIMITS.RAW_CHUNK_BYTES
): string[] {
  if (bytes.length === 0) {
    throw new Error('Audio file is empty.');
  }
  if (bytes.length > BLUEPRINT_LIMITS.RULE_MAX_FILE_SIZE_BYTES) {
    throw new Error('Audio file exceeds the 12 MB cloud storage limit.');
  }

  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += rawChunkSize) {
    const slice = bytes.subarray(offset, Math.min(offset + rawChunkSize, bytes.length));
    const encoded = bytesToBase64(slice);
    if (encoded.length > BLUEPRINT_LIMITS.MAX_CHUNK_B64_LEN) {
      throw new Error('Encoded chunk exceeded Firestore document size boundary.');
    }
    chunks.push(encoded);
  }

  if (chunks.length > BLUEPRINT_LIMITS.MAX_CHUNK_COUNT) {
    throw new Error(`Audio file requires ${chunks.length} chunks, exceeding limit of ${BLUEPRINT_LIMITS.MAX_CHUNK_COUNT}.`);
  }

  return chunks;
}

export function reassembleBase64ChunksToBytes(chunks: string[]): Uint8Array {
  const decodedParts = chunks.map((chunk) => base64ToBytes(chunk));
  const totalLength = decodedParts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const part of decodedParts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

export interface TrackUploadDraft {
  title: string;
  artist: string;
  album: string;
  genre: string;
  mode: 'file' | 'url';
  fileSizeBytes?: number;
  audioUrl?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateTrackDraft(draft: TrackUploadDraft): ValidationResult {
  const errors: Record<string, string> = {};
  const title = draft.title.trim();
  const artist = draft.artist.trim();
  const album = draft.album.trim();

  if (!title) {
    errors.title = 'Song title is required.';
  } else if (title.length > BLUEPRINT_LIMITS.MAX_TITLE_LEN) {
    errors.title = `Title must be ${BLUEPRINT_LIMITS.MAX_TITLE_LEN} characters or fewer.`;
  }

  if (!artist) {
    errors.artist = 'Artist name is required.';
  } else if (artist.length > BLUEPRINT_LIMITS.MAX_ARTIST_LEN) {
    errors.artist = `Artist name must be ${BLUEPRINT_LIMITS.MAX_ARTIST_LEN} characters or fewer.`;
  }

  if (album.length > BLUEPRINT_LIMITS.MAX_ALBUM_LEN) {
    errors.album = `Album name must be ${BLUEPRINT_LIMITS.MAX_ALBUM_LEN} characters or fewer.`;
  }

  if (!GENRES.includes(draft.genre as Genre)) {
    errors.genre = 'Please select a valid genre.';
  }

  if (draft.mode === 'file') {
    if (!draft.fileSizeBytes || draft.fileSizeBytes <= 0) {
      errors.audio = 'Please select an audio file (MP3, WAV, OGG, M4A, or FLAC).';
    } else if (draft.fileSizeBytes > BLUEPRINT_LIMITS.MAX_HOST_FILE_SIZE_BYTES) {
      errors.audio = 'Audio file must be 15 MB or smaller (or use Direct HTTPS URL mode).';
    }
  } else {
    const url = (draft.audioUrl ?? '').trim();
    if (!url) {
      errors.audioUrl = 'Please enter an HTTPS audio URL.';
    } else if (!url.startsWith('https://')) {
      errors.audioUrl = 'Audio URL must start with https://.';
    } else if (url.length > BLUEPRINT_LIMITS.MAX_AUDIO_URL_LEN) {
      errors.audioUrl = 'Audio URL is too long.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function generateSafeId(prefix: string = 'trk'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'trk';
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 10);
  return `${safePrefix}_${timePart}_${randPart}`;
}

export function deriveTitleFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const cleaned = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, BLUEPRINT_LIMITS.MAX_TITLE_LEN);
}
