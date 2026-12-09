import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAndroidAutoCatalogPayload,
  computeSafePositionState,
  parseVoicePlayCommand,
} from './androidBridge.ts';
import type { Track } from '../types/music.ts';

function makeTrack(id: string, title: string): Track {
  return {
    id,
    title,
    artist: 'Arijit Singh',
    album: 'Brahmastra',
    genre: 'Pop',
    durationSec: 268,
    coverUrl: '/assets/aistudio/cover.jpg',
    audioType: 'youtube',
    audioUrl: '',
    chunkCount: 0,
    mimeType: 'audio/mpeg',
    fileSizeBytes: 0,
    isPublic: true,
    uploaderUid: 'host',
    uploaderName: 'AXIAR',
    createdAtMs: Date.now(),
    playCount: 10,
  };
}

test('parseVoicePlayCommand parses playback transport and Hindi/English voice queries', () => {
  assert.deepEqual(parseVoicePlayCommand('Play Kesariya by Arijit Singh'), {
    action: 'play',
    query: 'Kesariya by Arijit Singh',
  });
  assert.deepEqual(parseVoicePlayCommand('Hey AXIAR chala de Tum Hi Ho'), {
    action: 'play',
    query: 'Tum Hi Ho',
  });
  assert.deepEqual(parseVoicePlayCommand('next song'), { action: 'next' });
  assert.deepEqual(parseVoicePlayCommand('previous'), { action: 'prev' });
  assert.deepEqual(parseVoicePlayCommand('pause'), { action: 'pause' });
  assert.deepEqual(parseVoicePlayCommand('resume'), { action: 'resume' });
  assert.deepEqual(parseVoicePlayCommand('like this song'), { action: 'like' });
  assert.equal(parseVoicePlayCommand('   '), null);
});

test('computeSafePositionState clamps position within valid duration', () => {
  assert.equal(computeSafePositionState(0, 10), null);
  assert.deepEqual(computeSafePositionState(180, 210), {
    duration: 180,
    position: 180,
    playbackRate: 1,
  });
  assert.deepEqual(computeSafePositionState(240, -5), {
    duration: 240,
    position: 0,
    playbackRate: 1,
  });
});

test('buildAndroidAutoCatalogPayload deduplicates tracks, resolves relative covers, and enforces caps', () => {
  const manyTracks = Array.from({ length: 45 }, (_, i) => makeTrack(`t-${i}`, `Track ${i}`));
  const payload = buildAndroidAutoCatalogPayload({
    likedTracks: [manyTracks[0], manyTracks[0], ...manyTracks.slice(1)],
    recentTracks: manyTracks.slice(0, 5),
    offlineTracks: [manyTracks[2]],
    mixes: [
      {
        id: 'drive-1',
        title: 'Highway Hits',
        tracks: manyTracks,
      },
    ],
  });

  assert.equal(payload.liked.length, 30);
  assert.equal(payload.recent.length, 5);
  assert.equal(payload.offline.length, 1);
  assert.equal(payload.mixes.length, 1);
  assert.equal(payload.mixes[0].tracks.length, 18);
  assert.ok(payload.liked[0].coverUrl.startsWith('https://'));
});
