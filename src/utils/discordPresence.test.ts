import test from 'node:test';
import assert from 'node:assert/strict';
import type { Track } from '../types/music';
import { buildDiscordListeningActivity } from './discordPresence';

const sampleTrack: Track = {
  id: 'trk_test_1',
  title: 'Midnight Pulse',
  artist: 'Kaelen Vance',
  album: 'Monolith Sessions',
  genre: 'Electronic',
  durationSec: 180,
  coverUrl: '/src/assets/images/cover.jpg',
  audioType: 'builtin',
  audioUrl: '',
  chunkCount: 0,
  mimeType: 'audio/wav',
  fileSizeBytes: 0,
  uploaderUid: 'host',
  uploaderName: 'Host',
  isPublic: true,
  playCount: 10,
  createdAtMs: 1700000000000,
};

test('buildDiscordListeningActivity formats official AXIAR Listening payload with timestamps', () => {
  const now = 1_700_000_000_000;
  const payload = buildDiscordListeningActivity({
    enabled: true,
    track: sampleTrack,
    isPlaying: true,
    currentTimeSec: 30,
    durationSec: 180,
    originUrl: 'https://axiar.example.com',
    nowMs: now,
  });

  assert.ok(payload);
  assert.equal(payload.type, 2);
  assert.equal(payload.name, 'AXIAR');
  assert.equal(payload.details, 'Midnight Pulse');
  assert.equal(payload.state, 'by Kaelen Vance · Monolith Sessions');
  assert.equal(payload.timestamps?.start, now - 30_000);
  assert.equal(payload.timestamps?.end, now + 150_000);
  assert.equal(payload.assets?.large_image, 'https://axiar.example.com/src/assets/images/cover.jpg');
  assert.equal(payload.assets?.small_text, 'AXIAR v7.0 · 60 FPS');
  assert.equal(payload.buttons?.[0]?.label, 'Listen Along Live');
  assert.ok(payload.buttons?.[0]?.url.includes('listenAlong=1'));
  assert.ok(payload.buttons?.[0]?.url.includes('t=30'));
  assert.equal(payload.buttons?.[1]?.label, 'Play on AXIAR');
  assert.ok(payload.buttons?.[1]?.url.includes('playTitle=Midnight+Pulse'));
});

test('buildDiscordListeningActivity returns null when paused or disabled', () => {
  assert.equal(
    buildDiscordListeningActivity({
      enabled: true,
      track: sampleTrack,
      isPlaying: false,
      currentTimeSec: 10,
      durationSec: 180,
    }),
    null
  );

  assert.equal(
    buildDiscordListeningActivity({
      enabled: false,
      track: sampleTrack,
      isPlaying: true,
      currentTimeSec: 10,
      durationSec: 180,
    }),
    null
  );
});
