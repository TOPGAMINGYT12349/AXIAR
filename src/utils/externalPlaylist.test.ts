import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAxiarSharePlaylistLink,
  cleanExternalTrackMeta,
  extractImportUrlFromSearch,
  parseExternalPlaylistUrl,
} from './externalPlaylist';

test('parseExternalPlaylistUrl accepts valid YouTube Music, YouTube, and Spotify links', () => {
  const ytMusic = parseExternalPlaylistUrl(
    'https://music.youtube.com/playlist?list=PL1234567890abcdef'
  );
  assert.ok(ytMusic);
  assert.equal(ytMusic.source, 'youtube');
  assert.equal(ytMusic.playlistId, 'PL1234567890abcdef');

  const shortYt = parseExternalPlaylistUrl('https://youtu.be/dQw4w9WgXcQ');
  assert.ok(shortYt);
  assert.equal(shortYt.source, 'youtube');
  assert.equal(shortYt.videoId, 'dQw4w9WgXcQ');

  const sp = parseExternalPlaylistUrl(
    'https://open.spotify.com/intl-en/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc123'
  );
  assert.ok(sp);
  assert.equal(sp.source, 'spotify');
  assert.equal(sp.spotifyType, 'playlist');
  assert.equal(sp.spotifyId, '37i9dQZF1DXcBWIGoYBM5M');
});

test('parseExternalPlaylistUrl rejects non-allowlisted hosts, private IPs, and unsafe schemes', () => {
  assert.equal(parseExternalPlaylistUrl('http://169.254.169.254/latest/meta-data/'), null);
  assert.equal(parseExternalPlaylistUrl('http://127.0.0.1:3000/api/host/tracks'), null);
  assert.equal(parseExternalPlaylistUrl('javascript:alert(1)'), null);
  assert.equal(parseExternalPlaylistUrl('https://evil.example.com/playlist?list=PL123456'), null);
});

test('buildAxiarSharePlaylistLink and extractImportUrlFromSearch round-trip safely', () => {
  const link = buildAxiarSharePlaylistLink(
    'https://axiar.app',
    'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
  );
  const url = new URL(link);
  const extracted = extractImportUrlFromSearch(url.search);
  assert.equal(extracted, 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
  assert.equal(extractImportUrlFromSearch('?importUrl=http://127.0.0.1/secret'), null);
});

test('cleanExternalTrackMeta trims YouTube Topic and Official Audio suffixes', () => {
  const cleaned = cleanExternalTrackMeta(
    'Blinding Lights (Official Audio)',
    'The Weeknd - Topic'
  );
  assert.equal(cleaned.title, 'Blinding Lights');
  assert.equal(cleaned.artist, 'The Weeknd');
});
