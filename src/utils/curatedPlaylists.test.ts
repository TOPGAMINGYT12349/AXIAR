import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCuratedPlaylists,
  SPOTIFY_BROWSE_CATEGORIES,
} from './curatedPlaylists.ts';

test('buildCuratedPlaylists generates 17 unique playlists including Top 50 Vol 1 & Vol 2', () => {
  const playlists = buildCuratedPlaylists({
    preferredLanguages: ['haryanvi', 'punjabi'],
    seedArtists: ['Dhanda Nyoliwala', 'Karan Aujla'],
    userName: 'Pratyaksh Tyagi',
  });

  assert.equal(playlists.length, 17);
  const ids = new Set(playlists.map((p) => p.id));
  assert.equal(ids.size, 17, 'all curated playlist IDs must be unique');

  const vol1 = playlists.find((p) => p.id === 'top-50-vol-1');
  const vol2 = playlists.find((p) => p.id === 'top-50-vol-2');
  assert.ok(vol1 && vol1.targetCount === 50);
  assert.ok(vol2 && vol2.targetCount === 50);

  for (const pl of playlists) {
    assert.ok(pl.title.length >= 3, `title missing for ${pl.id}`);
    assert.ok(pl.queries.length >= 2, `queries missing for ${pl.id}`);
    assert.ok(pl.gradient.includes('from-'), `gradient missing for ${pl.id}`);
  }
});

test('Daily Mix 1 and 2 adapt dynamically to preferred languages and user seed artists', () => {
  const playlists = buildCuratedPlaylists({
    preferredLanguages: ['haryanvi', 'english'],
    seedArtists: ['Dhanda Nyoliwala', 'The Weeknd'],
    userName: 'Pratyaksh',
  });

  const mix1 = playlists.find((p) => p.id === 'daily-mix-1');
  const mix2 = playlists.find((p) => p.id === 'daily-mix-2');
  assert.ok(mix1 && mix2);
  assert.ok(mix1.queries.includes('Dhanda Nyoliwala'));
  assert.ok(mix1.description.includes('Pratyaksh'));
  assert.ok(mix1.description.includes('Haryanvi'));
  assert.ok(mix2.description.includes('English'));
});

test('SPOTIFY_BROWSE_CATEGORIES links cleanly to curated playlists', () => {
  const playlists = buildCuratedPlaylists({});
  const playlistIds = new Set(playlists.map((p) => p.id));
  assert.ok(SPOTIFY_BROWSE_CATEGORIES.length >= 10);
  for (const tile of SPOTIFY_BROWSE_CATEGORIES) {
    assert.ok(tile.title.length > 0);
    assert.ok(tile.query.length > 0);
    if (tile.curatedPlaylistId) {
      assert.ok(
        playlistIds.has(tile.curatedPlaylistId),
        `Browse tile ${tile.id} references missing curated playlist ${tile.curatedPlaylistId}`
      );
    }
  }
});
