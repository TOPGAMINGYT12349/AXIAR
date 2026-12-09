import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractYouTubeCandidatesFromHtml,
  parseDurationLabelToSeconds,
  scoreSaavnCandidate,
  scoreSearchQueryRelevance,
  scoreStreamCandidate,
} from './streamMatcher.ts';

test('parseDurationLabelToSeconds parses mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(parseDurationLabelToSeconds('4:00'), 240);
  assert.equal(parseDurationLabelToSeconds('3:08'), 188);
  assert.equal(parseDurationLabelToSeconds('1:05:10'), 3910);
  assert.equal(parseDurationLabelToSeconds('LIVE'), 0);
});

test('scoreStreamCandidate picks exact Blowin Racks by Chief (4:00) over wrong 3:08 lyric video', () => {
  const exactStudio = {
    videoId: 'exact123456',
    videoTitle: "Blowin' Racks",
    channelName: 'Chief - Topic',
    durationSec: 240,
  };
  const wrongLyricVideo = {
    videoId: 'wrong999999',
    videoTitle: 'Some Other Rap Song (Official Audio Lyrics)',
    channelName: 'Random Lyrics Channel',
    durationSec: 188,
  };
  const target = {
    targetTitle: "Blowin' Racks",
    targetArtist: 'Chief',
    targetDurationSec: 240,
  };

  const exactScore = scoreStreamCandidate(exactStudio, target);
  const wrongScore = scoreStreamCandidate(wrongLyricVideo, target);
  assert.ok(
    exactScore > wrongScore + 100,
    `Expected exact studio match (${exactScore}) to strongly beat wrong video (${wrongScore})`
  );
});

test('scoreStreamCandidate penalizes slowed/remix unless user requested it', () => {
  const original = {
    videoId: 'orig1234567',
    videoTitle: 'Kesariya (Official Audio) - Arijit Singh',
    channelName: 'Sony Music India',
    durationSec: 268,
  };
  const slowed = {
    videoId: 'slow1234567',
    videoTitle: 'Kesariya - Arijit Singh (Slowed + Reverb 8D Audio)',
    channelName: 'Lofi Edits',
    durationSec: 315,
  };
  const target = {
    targetTitle: 'Kesariya',
    targetArtist: 'Arijit Singh',
    targetDurationSec: 268,
  };

  assert.ok(
    scoreStreamCandidate(original, target) > scoreStreamCandidate(slowed, target),
    'Original studio track should outrank slowed+reverb edit when original is requested'
  );
});

test('scoreStreamCandidate strictly rejects wrong language dubs unless requested', () => {
  const hindiOrig = {
    videoId: 'hi123456789',
    videoTitle: 'Kesariya - Brahmāstra | Arijit Singh (Official Audio)',
    channelName: 'Sony Music India',
    durationSec: 268,
  };
  const teluguDub = {
    videoId: 'te123456789',
    videoTitle: 'Kesariya (Telugu Version) - Sid Sriram | Official Audio',
    channelName: 'Sony Music South',
    durationSec: 268,
  };
  const tamilDub = {
    videoId: 'ta123456789',
    videoTitle: 'Kesariya (Tamil) - Official Audio',
    channelName: 'Sony Music South',
    durationSec: 268,
  };

  const hindiTarget = {
    targetTitle: 'Kesariya',
    targetArtist: 'Arijit Singh',
    targetDurationSec: 268,
  };
  assert.ok(scoreStreamCandidate(hindiOrig, hindiTarget) > scoreStreamCandidate(teluguDub, hindiTarget) + 80);
  assert.ok(scoreStreamCandidate(hindiOrig, hindiTarget) > scoreStreamCandidate(tamilDub, hindiTarget) + 80);

  // When user explicitly asks for Telugu, Telugu should win!
  const teluguTarget = {
    targetTitle: 'Kesariya Telugu',
    targetArtist: 'Sid Sriram',
    targetDurationSec: 268,
  };
  assert.ok(scoreStreamCandidate(teluguDub, teluguTarget) > scoreStreamCandidate(hindiOrig, teluguTarget));

  // Foreign-script dub (Telugu script) must be heavily penalized on Latin Hindi query
  const teluguScriptCand = {
    videoId: 'tescript123',
    videoTitle: 'Kesariya తెలుగు పాట - Official Audio',
    channelName: 'Sony Music South',
    durationSec: 268,
  };
  assert.ok(
    scoreStreamCandidate(hindiOrig, hindiTarget) > scoreStreamCandidate(teluguScriptCand, hindiTarget) + 100
  );
});

test('scoreSaavnCandidate accepts exact Hindi studio track and rejects wrong language or short preview', () => {
  const target = {
    targetTitle: 'Tujhe Kitna Chahne Lage',
    targetArtist: 'Arijit Singh',
    targetDurationSec: 284,
  };
  const exact = scoreSaavnCandidate(
    { name: 'Tujhe Kitna Chahne Lage', artists: 'Arijit Singh, Mithoon', language: 'hindi', durationSec: 284 },
    target
  );
  const wrongLang = scoreSaavnCandidate(
    { name: 'Tujhe Kitna Chahne Lage (Tamil)', artists: 'Some Singer', language: 'tamil', durationSec: 284 },
    target
  );
  const preview = scoreSaavnCandidate(
    { name: 'Tujhe Kitna Chahne Lage', artists: 'Arijit Singh', language: 'hindi', durationSec: 30 },
    target
  );

  assert.ok(exact >= 120, `Expected exact score >= 120, got ${exact}`);
  assert.ok(wrongLang < 65, `Expected wrong language score < 65, got ${wrongLang}`);
  assert.ok(preview < 65, `Expected 30s preview score < 65, got ${preview}`);
});

test('scoreSearchQueryRelevance ranks Blowin Racks by Chief far above unrelated noise', () => {
  const good = scoreSearchQueryRelevance(
    { title: "Blowin' Racks", artist: 'Chief', album: 'Racks & Bars - EP' },
    'blowin rack chief'
  );
  const junk = scoreSearchQueryRelevance(
    { title: 'Wahda Be Wahda', artist: 'Mohammad Abdu', album: 'Arabic Classics' },
    'blowin rack chief'
  );
  const junk2 = scoreSearchQueryRelevance(
    { title: 'I Got 5 On It', artist: 'Luniz', album: 'Operation Stackola' },
    'blowin rack chief'
  );

  assert.equal(good.matchedTokens, 3);
  assert.equal(junk.matchedTokens, 0);
  assert.equal(junk2.matchedTokens, 0);
  assert.ok(good.score > 100);
  assert.ok(junk.score < 0);
});

test('extractYouTubeCandidatesFromHtml extracts videoId, title, channel, and duration', () => {
  const sampleHtml =
    'prefix "videoRenderer":{"videoId":"abcdefghijk","title":{"runs":[{"text":"Blowin\\u0027 Racks"}]},"ownerText":{"runs":[{"text":"Chief - Topic"}]},"lengthText":{"accessibility":{"accessibilityData":{"label":"4 minutes"}},"simpleText":"4:00"}} suffix';
  const rows = extractYouTubeCandidatesFromHtml(sampleHtml, 5);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].videoId, 'abcdefghijk');
  assert.equal(rows[0].videoTitle, "Blowin' Racks");
  assert.equal(rows[0].channelName, 'Chief - Topic');
  assert.equal(rows[0].durationSec, 240);
});
