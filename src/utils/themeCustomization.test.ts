import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeContrastText,
  DEFAULT_THEME_CUSTOMIZATION,
  hexToRgbTuple,
  sanitizeThemeCustomization,
} from './themeCustomization';

test('sanitizeThemeCustomization validates values and falls back cleanly on bad input', () => {
  assert.deepEqual(sanitizeThemeCustomization(null), DEFAULT_THEME_CUSTOMIZATION);
  const clean = sanitizeThemeCustomization({
    fontPack: 'chakra-gotham',
    accentOverride: '#F5B700',
    logoFxEnabled: false,
    characterBackdropEnabled: true,
    backdropIntensity: 'balanced',
    glassIntensity: 'ultra',
  });
  assert.equal(clean.fontPack, 'chakra-gotham');
  assert.equal(clean.accentOverride, '#F5B700');
  assert.equal(clean.logoFxEnabled, false);
  assert.equal(clean.backdropIntensity, 'balanced');
  assert.equal(clean.glassIntensity, 'ultra');

  const invalid = sanitizeThemeCustomization({
    fontPack: 'nonexistent',
    accentOverride: 'javascript:alert(1)',
    backdropIntensity: 'extreme',
  });
  assert.equal(invalid.fontPack, 'theme-auto');
  assert.equal(invalid.accentOverride, '');
  assert.equal(invalid.backdropIntensity, 'subtle');
});

test('hexToRgbTuple and computeContrastText produce accessible values', () => {
  assert.equal(hexToRgbTuple('#F5B700'), '245, 183, 0');
  assert.equal(hexToRgbTuple('invalid'), null);
  assert.equal(computeContrastText('#F5B700'), '#07090e');
  assert.equal(computeContrastText('#1E1B4B'), '#ffffff');
});
