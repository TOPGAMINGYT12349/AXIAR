import test from 'node:test';
import assert from 'node:assert/strict';
import { findActiveLyricIndex, parsePlainLyrics, parseSyncedLyrics } from './lyricsParser';

test('parseSyncedLyrics parses standard and multi-timestamp LRC lines chronologically', () => {
  const sample = [
    '[00:10.50]Second line',
    '[00:02.00][00:25.25]Opening and chorus',
    '[00:18.000]Third line',
    '[ar:Artist Metadata Tag Ignored]',
  ].join('\n');

  const lines = parseSyncedLyrics(sample);
  assert.equal(lines.length, 4);
  assert.equal(lines[0].timeSec, 2);
  assert.equal(lines[0].text, 'Opening and chorus');
  assert.equal(lines[1].timeSec, 10.5);
  assert.equal(lines[1].text, 'Second line');
  assert.equal(lines[2].timeSec, 18);
  assert.equal(lines[3].timeSec, 25.25);
});

test('findActiveLyricIndex tracks playback timestamp accurately', () => {
  const lines = [
    { timeSec: 5, text: 'Line 1' },
    { timeSec: 12, text: 'Line 2' },
    { timeSec: 20, text: 'Line 3' },
  ];

  assert.equal(findActiveLyricIndex(lines, 1), -1);
  assert.equal(findActiveLyricIndex(lines, 5.1), 0);
  assert.equal(findActiveLyricIndex(lines, 12), 1);
  assert.equal(findActiveLyricIndex(lines, 19.5), 1);
  assert.equal(findActiveLyricIndex(lines, 24), 2);
  assert.equal(findActiveLyricIndex([], 10), -1);
});

test('parsePlainLyrics preserves verse breaks while trimming extra whitespace', () => {
  const plain = '  First line \n\n\nSecond line  ';
  const lines = parsePlainLyrics(plain);
  assert.deepEqual(lines, ['First line', '', 'Second line']);
});
