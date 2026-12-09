import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_THEME_OPTIONS,
  CINEMA_THEME_OPTIONS,
  DC_THEME_OPTIONS,
  DEFAULT_THEME,
  getThemeMeta,
  isCinemaTheme,
  isDarkTheme,
  isDcTheme,
  isMarvelTheme,
  isStrangerTheme,
  MARVEL_THEME_OPTIONS,
  normalizeThemeId,
  STRANGER_THEME_OPTIONS,
  THEME_OPTIONS,
} from './themeConfig';

test('All theme collections expose all 19 AXIAR themes cleanly with unique IDs', () => {
  assert.equal(THEME_OPTIONS.length, 5);
  assert.equal(MARVEL_THEME_OPTIONS.length, 7);
  assert.equal(DC_THEME_OPTIONS.length, 2);
  assert.equal(CINEMA_THEME_OPTIONS.length, 3);
  assert.equal(STRANGER_THEME_OPTIONS.length, 2);
  assert.equal(ALL_THEME_OPTIONS.length, 19);

  const uniqueIds = new Set(ALL_THEME_OPTIONS.map((t) => t.id));
  assert.equal(uniqueIds.size, 19);

  for (const opt of ALL_THEME_OPTIONS) {
    assert.ok(opt.fontLabel.length > 0, `fontLabel missing for ${opt.id}`);
    assert.ok(opt.logoFxLabel.length > 0, `logoFxLabel missing for ${opt.id}`);
  }
});

test('normalizeThemeId validates all 19 themes including Batman, DC, Thor, Wednesday, King SRK, Dune', () => {
  assert.equal(DEFAULT_THEME, 'liquid-glass');
  for (const opt of ALL_THEME_OPTIONS) {
    assert.equal(normalizeThemeId(opt.id), opt.id);
  }
  assert.equal(normalizeThemeId('batman'), 'batman');
  assert.equal(normalizeThemeId('thor-odinforce'), 'thor-odinforce');
  assert.equal(normalizeThemeId('king-srk'), 'king-srk');
  assert.equal(normalizeThemeId('wednesday'), 'wednesday');
  assert.equal(normalizeThemeId('dune'), 'dune');
  assert.equal(normalizeThemeId('unknown-theme'), DEFAULT_THEME);
  assert.equal(normalizeThemeId(null), DEFAULT_THEME);
});

test('Theme helpers classify Marvel, DC, Cinema, Stranger, and Dark themes accurately', () => {
  assert.equal(isDarkTheme('modern-light'), false);
  assert.equal(isDarkTheme('batman'), true);
  assert.equal(isMarvelTheme('thor-odinforce'), true);
  assert.equal(isMarvelTheme('marvel-studios'), true);
  assert.equal(isMarvelTheme('batman'), false);
  assert.equal(isDcTheme('batman'), true);
  assert.equal(isDcTheme('dc-universe'), true);
  assert.equal(isDcTheme('dune'), false);
  assert.equal(isCinemaTheme('wednesday'), true);
  assert.equal(isCinemaTheme('king-srk'), true);
  assert.equal(isCinemaTheme('dune'), true);
  assert.equal(isStrangerTheme('stranger-hawkins'), true);
  assert.equal(getThemeMeta('thor-odinforce').name, 'Thor · Stormbreaker');
  assert.equal(getThemeMeta('batman').name, 'Batman · Dark Knight');
  assert.equal(getThemeMeta('king-srk').name, 'KING · SRK Edition');
});
