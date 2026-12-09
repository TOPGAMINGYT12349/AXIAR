import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampSoundSettings,
  clampVolume,
  DEFAULT_SOUND_SETTINGS,
  EQ_FREQUENCIES,
  getActivePresetLabel,
  getPresetSettings,
  MAX_VOLUME_BOOST,
  SOUND_PRESETS,
} from './audioDsp';
import { getQualityProfile, normalizeQualityTier, QUALITY_PROFILES } from './qualityConfig';

test('audioDsp presets include Dolby Atmos, Dolby Cinema, Spatial 3D, 8D Audio, Hi-Res Flat, and Off', () => {
  const ids = SOUND_PRESETS.map((p) => p.id);
  assert.ok(ids.includes('dolby-atmos'));
  assert.ok(ids.includes('dolby-cinema'));
  assert.ok(ids.includes('spatial-3d'));
  assert.ok(ids.includes('8d-audio'));
  assert.ok(ids.includes('hires-flat'));
  assert.ok(ids.includes('off'));
});

test('getPresetSettings returns calibrated 10-band curves, 8D/3D flags, and active labels', () => {
  const atmos = getPresetSettings('dolby-atmos');
  assert.equal(atmos.enabled, true);
  assert.equal(atmos.preset, 'dolby-atmos');
  assert.equal(atmos.dolbySpatial, true);
  assert.equal(atmos.audio3D, true);
  assert.equal(atmos.audio8D, false);
  assert.equal(atmos.eqBands.length, EQ_FREQUENCIES.length);
  assert.ok(atmos.spatialDepth >= 60);
  assert.equal(getActivePresetLabel(atmos), 'Dolby Atmos');

  const eightD = getPresetSettings('8d-audio');
  assert.equal(eightD.enabled, true);
  assert.equal(eightD.audio8D, true);
  assert.equal(eightD.audio3D, true);
  assert.ok(eightD.audio8DSpeed >= 0.06 && eightD.audio8DSpeed <= 0.44);
  assert.equal(getActivePresetLabel(eightD), '8D Concert Orbit');

  const off = getPresetSettings('off');
  assert.equal(off.enabled, false);
  assert.equal(getActivePresetLabel(off), 'Off');
});

test('clampSoundSettings safely clamps out-of-range EQ, bass, vocal, 8D speed, and spatial values', () => {
  const clamped = clampSoundSettings({
    ...DEFAULT_SOUND_SETTINGS,
    enabled: true,
    preset: 'custom',
    audio3D: false,
    audio8D: false,
    audio8DSpeed: 99,
    spatialDepth: 999,
    bassBoost: 45,
    vocalClarity: -25,
    eqBands: [99, -99, 5],
  });

  assert.equal(clamped.spatialDepth, 100);
  assert.equal(clamped.bassBoost, 12);
  assert.equal(clamped.vocalClarity, 0);
  assert.equal(clamped.audio8DSpeed, 0.5);
  assert.equal(clamped.eqBands.length, 10);
  assert.equal(clamped.eqBands[0], 12);
  assert.equal(clamped.eqBands[1], -12);
  assert.equal(clamped.eqBands[2], 5);
  assert.equal(clamped.eqBands[9], 0);
  assert.equal(getActivePresetLabel(clamped), 'Dolby 3D Custom');

  const custom8D = clampSoundSettings({
    ...DEFAULT_SOUND_SETTINGS,
    enabled: true,
    preset: 'custom',
    audio8D: true,
    audio8DSpeed: 0.001,
  });
  assert.equal(custom8D.audio8DSpeed, 0.05);
  assert.equal(getActivePresetLabel(custom8D), '8D Custom');
});

test('qualityConfig exposes Low (128k), Medium, High, and Peak tiers with safe normalization', () => {
  assert.equal(QUALITY_PROFILES.length, 4);
  assert.equal(getQualityProfile('low').bitrateKbps, 128);
  assert.equal(getQualityProfile('low').ambientFx, false);
  assert.equal(getQualityProfile('low').blurEnabled, false);
  assert.equal(getQualityProfile('medium').bitrateKbps, 192);
  assert.equal(getQualityProfile('high').bitrateKbps, 320);
  assert.equal(getQualityProfile('peak').bitrateKbps, 1411);
  assert.equal(getQualityProfile('peak').fpsCap, 120);
  assert.equal(normalizeQualityTier('invalid-tier'), 'high');
});

test('clampVolume supports distortion-free volume boost up to 145% and clamps invalid values', () => {
  assert.equal(MAX_VOLUME_BOOST, 1.45);
  assert.equal(clampVolume(0), 0);
  assert.equal(clampVolume(-0.4), 0);
  assert.equal(clampVolume(0.85), 0.85);
  assert.equal(clampVolume(1.45), 1.45);
  assert.equal(clampVolume(2.5), 1.45);
  assert.equal(clampVolume(Number.NaN), 0.85);
});
