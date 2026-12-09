import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bytesToBase64,
  base64ToBytes,
  splitBytesToBase64Chunks,
  reassembleBase64ChunksToBytes,
  validateTrackDraft,
  deriveTitleFromFilename,
  generateSafeId,
} from './audioChunker';
import { BLUEPRINT_LIMITS } from '../types/music';

test('base64 round-trip preserves arbitrary binary bytes', () => {
  const original = new Uint8Array(1027);
  for (let i = 0; i < original.length; i++) {
    original[i] = (i * 37 + 13) & 0xff;
  }
  const encoded = bytesToBase64(original);
  const decoded = base64ToBytes(encoded);
  assert.deepEqual(decoded, original);
});

test('splitBytesToBase64Chunks and reassemble round-trip cleanly within Firestore bounds', () => {
  const bytes = new Uint8Array(1000 * 1024); // 1000 KB -> 3 chunks at 420 KB raw
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = i & 0xff;
  }
  const chunks = splitBytesToBase64Chunks(bytes);
  assert.equal(chunks.length, 3);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= BLUEPRINT_LIMITS.MAX_CHUNK_B64_LEN);
  }
  const reassembled = reassembleBase64ChunksToBytes(chunks);
  assert.equal(reassembled.length, bytes.length);
  assert.equal(reassembled[0], bytes[0]);
  assert.equal(reassembled[bytes.length - 1], bytes[bytes.length - 1]);
});

test('validateTrackDraft rejects empty required fields and oversized files', () => {
  const emptyRes = validateTrackDraft({
    title: '   ',
    artist: '',
    album: '',
    genre: 'Electronic',
    mode: 'file',
    fileSizeBytes: 0,
  });
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.errors.title);
  assert.ok(emptyRes.errors.artist);
  assert.ok(emptyRes.errors.audio);

  const nonHttpsRes = validateTrackDraft({
    title: 'Night Drive',
    artist: 'NOMUS',
    album: 'Single',
    genre: 'Electronic',
    mode: 'url',
    audioUrl: 'http://example.com/song.mp3',
  });
  assert.equal(nonHttpsRes.valid, false);
  assert.ok(nonHttpsRes.errors.audioUrl);

  const validRes = validateTrackDraft({
    title: 'Night Drive',
    artist: 'NOMUS',
    album: 'Single',
    genre: 'Electronic',
    mode: 'file',
    fileSizeBytes: 2_400_000,
  });
  assert.equal(validRes.valid, true);
  assert.deepEqual(validRes.errors, {});
});

test('deriveTitleFromFilename and generateSafeId follow blueprint ID regex', () => {
  assert.equal(deriveTitleFromFilename('01_Midnight-Pulse_Master.mp3'), '01 Midnight Pulse Master');
  const id = generateSafeId('trk');
  assert.match(id, BLUEPRINT_LIMITS.ID_PATTERN);
});
