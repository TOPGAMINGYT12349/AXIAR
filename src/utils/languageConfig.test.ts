import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLanguageAwareSearchQuery,
  CREATOR_LINKS,
  formatLanguageNames,
  getQuickSearchPicksForLanguages,
  getSearchStorefrontForLanguages,
  getSeedArtistsForLanguages,
  MUSIC_LANGUAGES,
  normalizeLanguageList,
  scoreTrackForLanguages,
} from './languageConfig';

test('normalizeLanguageList filters unknown IDs, deduplicates, and handles invalid inputs safely', () => {
  assert.deepEqual(normalizeLanguageList(['hindi', 'HINDI', 'punjabi', 'unknown']), [
    'hindi',
    'punjabi',
  ]);
  assert.deepEqual(normalizeLanguageList([]), []);
  assert.deepEqual(normalizeLanguageList('invalid'), []);
});

test('getSeedArtistsForLanguages blends selected languages cleanly without duplicates', () => {
  const seeds = getSeedArtistsForLanguages(['haryanvi', 'punjabi']);
  assert.ok(seeds.length >= 6);
  assert.ok(seeds.includes('Dhanda Nyoliwala'));
  assert.ok(seeds.includes('Diljit Dosanjh'));
  assert.equal(new Set(seeds).size, seeds.length);
  // Empty selection falls back to balanced default seed pool
  assert.ok(getSeedArtistsForLanguages([]).length >= 8);
});

test('formatLanguageNames formats readable display labels for UI and telemetry', () => {
  assert.equal(formatLanguageNames(['hindi', 'english']), 'Hindi, English');
  assert.equal(
    formatLanguageNames(['hindi', 'punjabi', 'english', 'haryanvi']),
    'Hindi, Punjabi, English, Haryanvi'
  );
  assert.equal(formatLanguageNames([]), 'Global Mix');
  assert.equal(MUSIC_LANGUAGES.length, 10);
  assert.equal(CREATOR_LINKS.discordId, 'system_w2');
  assert.equal(CREATOR_LINKS.youtubeUrl, 'https://youtube.com/@no_needyt');
  assert.equal(CREATOR_LINKS.discordServerUrl, 'https://discord.gg/Ad8JkVQf6e');
});

test('getSearchStorefrontForLanguages resolves regional iTunes storefronts accurately', () => {
  assert.equal(getSearchStorefrontForLanguages(['hindi']), 'IN');
  assert.equal(getSearchStorefrontForLanguages(['punjabi', 'english']), 'IN');
  assert.equal(getSearchStorefrontForLanguages(['kpop']), 'KR');
  assert.equal(getSearchStorefrontForLanguages(['spanish']), 'MX');
  assert.equal(getSearchStorefrontForLanguages(['english']), 'US');
  assert.equal(getSearchStorefrontForLanguages([]), 'IN');
});

test('buildLanguageAwareSearchQuery enriches generic mood searches without altering specific artists', () => {
  const moodRes = buildLanguageAwareSearchQuery('sad songs', ['punjabi']);
  assert.equal(moodRes.enriched, true);
  assert.equal(moodRes.itunesTerm, 'sad songs Punjabi');
  assert.ok(moodRes.youtubeQuery.includes('Punjabi'));

  const alreadyLang = buildLanguageAwareSearchQuery('Hindi sad songs', ['hindi']);
  assert.equal(alreadyLang.enriched, false);
  assert.equal(alreadyLang.itunesTerm, 'Hindi sad songs');

  const specificArtist = buildLanguageAwareSearchQuery('Blinding Lights', ['hindi']);
  assert.equal(specificArtist.enriched, false);
  assert.equal(specificArtist.itunesTerm, 'Blinding Lights');
});

test('scoreTrackForLanguages prioritizes preferred language artists over unrelated results', () => {
  const punjabiScore = scoreTrackForLanguages(
    { title: 'Softly', artist: 'Karan Aujla', album: 'Making Memories', genre: 'Punjabi' },
    ['punjabi', 'hindi'],
    'softly'
  );
  const unrelatedScore = scoreTrackForLanguages(
    { title: 'Softly', artist: 'Random Band', album: 'Acoustic', genre: 'Folk' },
    ['punjabi', 'hindi'],
    'softly'
  );
  assert.ok(punjabiScore > unrelatedScore);
});

test('getQuickSearchPicksForLanguages returns up to 8 unique language-tailored picks', () => {
  const picks = getQuickSearchPicksForLanguages(['haryanvi', 'punjabi']);
  assert.ok(picks.length >= 6 && picks.length <= 8);
  assert.ok(picks.some((p) => p.query === 'Dhanda Nyoliwala'));
  assert.ok(picks.some((p) => p.query === 'Diljit Dosanjh'));
  const uniqueQueries = new Set(picks.map((p) => p.query.toLowerCase()));
  assert.equal(uniqueQueries.size, picks.length);
});
