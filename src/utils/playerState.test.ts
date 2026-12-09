import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTime,
  formatFileSize,
  getFrameIntervalMs,
  shouldRenderFrame,
  smoothAmplitude,
  getNextTrackIndex,
  getPrevTrackIndex,
  filterTracks,
  isHostAccount,
} from './playerState';
import type { Track } from '../types/music';

const sampleTracks: Track[] = [
  {
    id: 't1',
    title: 'Midnight Pulse',
    artist: 'Kaelen Vance',
    album: 'Nocturne',
    genre: 'Electronic',
    durationSec: 185,
    coverUrl: '/cover1.jpg',
    audioType: 'builtin',
    audioUrl: '',
    chunkCount: 0,
    mimeType: 'audio/wav',
    fileSizeBytes: 0,
    uploaderUid: 'nomus',
    uploaderName: 'NOMUS Studio',
    isPublic: true,
    playCount: 10,
    createdAtMs: 1000,
  },
  {
    id: 't2',
    title: 'Velvet Echo',
    artist: 'Mireille',
    album: 'Rain Glass',
    genre: 'Lo-Fi',
    durationSec: 142,
    coverUrl: '/cover2.jpg',
    audioType: 'chunks',
    audioUrl: '',
    chunkCount: 2,
    mimeType: 'audio/mpeg',
    fileSizeBytes: 640000,
    uploaderUid: 'user1',
    uploaderName: 'Alex',
    isPublic: true,
    playCount: 3,
    createdAtMs: 2000,
  },
];

test('formatTime and formatFileSize format cleanly', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(204.9), '3:24');
  assert.equal(formatTime(-5), '0:00');
  assert.equal(formatFileSize(0), 'Stream');
  assert.equal(formatFileSize(2_621_440), '2.50 MB');
});

test('60 FPS and 120 FPS frame cadence thresholds work accurately', () => {
  assert.ok(Math.abs(getFrameIntervalMs(60) - 16.6667) < 0.01);
  assert.ok(Math.abs(getFrameIntervalMs(120) - 8.3333) < 0.01);
  assert.equal(shouldRenderFrame(8.2, 60), false);
  assert.equal(shouldRenderFrame(8.2, 120), true);
  assert.equal(shouldRenderFrame(16.5, 60), true);
  assert.ok(smoothAmplitude(0, 1, 8.33) > 0 && smoothAmplitude(0, 1, 8.33) < 1);
});

test('queue navigation handles repeat, shuffle, and previous restart logic', () => {
  assert.equal(getNextTrackIndex(0, 3, 'off', false), 1);
  assert.equal(getNextTrackIndex(2, 3, 'off', false), -1);
  assert.equal(getNextTrackIndex(2, 3, 'all', false), 0);
  assert.equal(getNextTrackIndex(1, 3, 'one', false), 1);
  assert.equal(getNextTrackIndex(1, 3, 'off', true, () => 0.4), 2); // avoids staying on index 1

  assert.deepEqual(getPrevTrackIndex(1, 3, 12, 'off'), { index: 1, restartCurrent: true });
  assert.deepEqual(getPrevTrackIndex(1, 3, 1.5, 'off'), { index: 0, restartCurrent: false });
  assert.deepEqual(getPrevTrackIndex(0, 3, 1.0, 'all'), { index: 2, restartCurrent: false });
});

test('filterTracks filters by query and genre', () => {
  assert.equal(filterTracks(sampleTracks, '', 'All').length, 2);
  assert.equal(filterTracks(sampleTracks, 'mireille', 'All').length, 1);
  assert.equal(filterTracks(sampleTracks, '', 'Electronic').length, 1);
  assert.equal(filterTracks(sampleTracks, 'pulse', 'Lo-Fi').length, 0);
});

test('isHostAccount strictly grants host upload access only to verified host email', () => {
  const host = 'pratyaksh.tyagi24@gmail.com';
  assert.equal(isHostAccount('pratyaksh.tyagi24@gmail.com', true, host), true);
  assert.equal(isHostAccount('PRATYAKSH.TYAGI24@GMAIL.COM', true, host), true);
  assert.equal(isHostAccount('pratyaksh.tyagi24@gmail.com', false, host), false);
  assert.equal(isHostAccount('someoneelse@gmail.com', true, host), false);
  assert.equal(isHostAccount(null, true, host), false);
});
