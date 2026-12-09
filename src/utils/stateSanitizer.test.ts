import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeExternalPlaylists,
  sanitizeSpotifySyncSummary,
  sanitizeTrackArray,
  sanitizeUserPlaylists,
} from './stateSanitizer';

test('sanitizeSpotifySyncSummary handles partial legacy cached objects without undefined arrays', () => {
  const legacyPartial = {
    profile: { id: 'u1', displayName: 'Pratyaksh' },
    // likedTracks, topTracks, recentTracks, playlists, savedAlbums, topArtists all missing!
  };
  const clean = sanitizeSpotifySyncSummary(legacyPartial);
  assert.ok(clean);
  assert.equal(clean.profile.displayName, 'Pratyaksh');
  assert.equal(clean.likedTracks.length, 0);
  assert.equal(clean.topTracks.length, 0);
  assert.equal(clean.recentTracks.length, 0);
  assert.equal(clean.playlists.length, 0);
  assert.equal((clean.savedAlbums || []).length, 0);
  assert.equal((clean.topArtists || []).length, 0);
});

test('sanitizeUserPlaylists & sanitizeExternalPlaylists guarantee trackIds and tracks arrays', () => {
  const userPls = sanitizeUserPlaylists([
    { id: 'pl1', name: 'Old Playlist' }, // missing trackIds
    null,
    { id: 'pl2', name: 'Valid', trackIds: ['t1', 123, 't2'] },
  ]);
  assert.equal(userPls.length, 2);
  assert.deepEqual(userPls[0].trackIds, []);
  assert.deepEqual(userPls[1].trackIds, ['t1', 't2']);

  const extPls = sanitizeExternalPlaylists([
    { id: 'e1', title: 'Missing tracks array' },
    { id: 'e2', title: 'Has track', tracks: [{ id: 't1', title: 'Song 1', artist: 'Artist' }, null] },
  ]);
  assert.equal(extPls.length, 2);
  assert.equal(extPls[0].tracks.length, 0);
  assert.equal(extPls[1].tracks.length, 1);
});

test('sanitizeTrackArray filters malformed entries safely', () => {
  const tracks = sanitizeTrackArray([null, undefined, {}, { id: 'ok1', title: 'Test' }]);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].artist, 'Unknown Artist');
});
