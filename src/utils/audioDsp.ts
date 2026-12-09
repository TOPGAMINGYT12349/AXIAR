import type { QualityTier, SoundEnhancementSettings, SoundPresetId } from '../types/music';
import { getQualityProfile } from './qualityConfig';

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'] as const;

export const MAX_VOLUME_BOOST = 1.45;

export function clampVolume(vol: number): number {
  if (!Number.isFinite(vol)) return 0.85;
  return Math.max(0, Math.min(MAX_VOLUME_BOOST, Math.round(vol * 100) / 100));
}

export interface SoundPresetDefinition {
  id: Exclude<SoundPresetId, 'custom'>;
  name: string;
  tagline: string;
  badge: string;
  settings: Omit<SoundEnhancementSettings, 'preset'>;
}

export const SOUND_PRESETS: SoundPresetDefinition[] = [
  {
    id: 'dolby-atmos',
    name: 'Dolby Atmos',
    tagline: '360° immersive soundstage with deep sub-bass, airy highs, and dynamic loudness.',
    badge: 'ATMOS',
    settings: {
      enabled: true,
      dolbySpatial: true,
      audio3D: true,
      audio8D: false,
      audio8DSpeed: 0.16,
      spatialDepth: 68,
      bassBoost: 4.5,
      vocalClarity: 3.0,
      loudnessNorm: true,
      eqBands: [4.5, 4.0, 2.0, 0.5, -0.5, 1.0, 2.5, 3.5, 4.5, 5.0],
    },
  },
  {
    id: '8d-audio',
    name: '8D Concert Orbit',
    tagline: 'Smooth 360° L↔R head-orbit rotation with hall ambience — best on headphones.',
    badge: '8D ORBIT',
    settings: {
      enabled: true,
      dolbySpatial: true,
      audio3D: true,
      audio8D: true,
      audio8DSpeed: 0.18,
      spatialDepth: 86,
      bassBoost: 3.5,
      vocalClarity: 2.5,
      loudnessNorm: true,
      eqBands: [3.5, 3.0, 1.5, 0.0, 0.0, 1.0, 2.5, 4.0, 5.0, 5.5],
    },
  },
  {
    id: 'spatial-3d',
    name: '3D Spatial Stage',
    tagline: 'Ultra-wide 3D stereo acoustic room expansion for headphones and speakers.',
    badge: '3D AUDIO',
    settings: {
      enabled: true,
      dolbySpatial: true,
      audio3D: true,
      audio8D: false,
      audio8DSpeed: 0.14,
      spatialDepth: 92,
      bassBoost: 2.5,
      vocalClarity: 2.0,
      loudnessNorm: false,
      eqBands: [2.5, 2.0, 1.0, 0.0, 0.0, 1.0, 2.0, 3.5, 5.0, 5.5],
    },
  },
  {
    id: 'dolby-cinema',
    name: 'Dolby Cinema',
    tagline: 'Theatre-grade punchy low-end rumble and wide surround atmosphere.',
    badge: 'CINEMA',
    settings: {
      enabled: true,
      dolbySpatial: true,
      audio3D: true,
      audio8D: false,
      audio8DSpeed: 0.14,
      spatialDepth: 82,
      bassBoost: 6.0,
      vocalClarity: 2.5,
      loudnessNorm: true,
      eqBands: [6.0, 5.0, 3.0, 1.0, -1.0, 0.5, 2.0, 3.0, 3.5, 4.0],
    },
  },
  {
    id: 'bass-boost',
    name: 'Bass Boost+',
    tagline: 'Heavy sub-bass impact tuned for hip-hop, phonk, and Punjabi bangers.',
    badge: 'SUB+',
    settings: {
      enabled: true,
      dolbySpatial: true,
      audio3D: false,
      audio8D: false,
      audio8DSpeed: 0.14,
      spatialDepth: 35,
      bassBoost: 8.5,
      vocalClarity: 1.5,
      loudnessNorm: true,
      eqBands: [7.5, 6.5, 4.5, 1.5, -1.0, 0.0, 1.0, 2.0, 2.5, 2.0],
    },
  },
  {
    id: 'vocal-studio',
    name: 'Vocal Studio',
    tagline: 'Crystal-clear lead vocals and intimate acoustic presence.',
    badge: 'VOCAL',
    settings: {
      enabled: true,
      dolbySpatial: true,
      audio3D: false,
      audio8D: false,
      audio8DSpeed: 0.14,
      spatialDepth: 30,
      bassBoost: 1.0,
      vocalClarity: 6.0,
      loudnessNorm: true,
      eqBands: [-1.0, 0.0, 0.5, 1.5, 2.5, 4.0, 4.5, 3.5, 2.0, 1.5],
    },
  },
  {
    id: 'electronic',
    name: 'Club & EDM',
    tagline: 'V-shaped festival curve with crisp hi-hats and tight kick punch.',
    badge: 'CLUB',
    settings: {
      enabled: true,
      dolbySpatial: true,
      audio3D: true,
      audio8D: false,
      audio8DSpeed: 0.18,
      spatialDepth: 55,
      bassBoost: 5.5,
      vocalClarity: 1.0,
      loudnessNorm: true,
      eqBands: [5.5, 4.5, 2.0, -1.0, -2.0, 0.5, 2.0, 4.0, 5.0, 4.5],
    },
  },
  {
    id: 'late-night',
    name: 'Late Night',
    tagline: 'Warm, smooth dynamics that keep detail clear at low volume.',
    badge: 'NIGHT',
    settings: {
      enabled: true,
      dolbySpatial: true,
      audio3D: false,
      audio8D: false,
      audio8DSpeed: 0.12,
      spatialDepth: 40,
      bassBoost: 3.0,
      vocalClarity: 3.5,
      loudnessNorm: true,
      eqBands: [3.0, 2.5, 1.5, 1.0, 0.5, 1.0, 1.5, 0.5, -1.0, -2.0],
    },
  },
  {
    id: 'hires-flat',
    name: 'Hi-Res Studio',
    tagline: 'Pure reference flat EQ with subtle studio mastering limiter.',
    badge: 'FLAT',
    settings: {
      enabled: true,
      dolbySpatial: false,
      audio3D: false,
      audio8D: false,
      audio8DSpeed: 0.14,
      spatialDepth: 0,
      bassBoost: 0,
      vocalClarity: 0,
      loudnessNorm: false,
      eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    },
  },
  {
    id: 'off',
    name: 'Bypass (Off)',
    tagline: 'Unprocessed original audio stream with zero DSP coloration.',
    badge: 'OFF',
    settings: {
      enabled: false,
      dolbySpatial: false,
      audio3D: false,
      audio8D: false,
      audio8DSpeed: 0.14,
      spatialDepth: 0,
      bassBoost: 0,
      vocalClarity: 0,
      loudnessNorm: false,
      eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    },
  },
];

export const SOUND_STORAGE_KEY = 'axiar_sound_dsp_v1';

export const DEFAULT_SOUND_SETTINGS: SoundEnhancementSettings = {
  preset: 'dolby-atmos',
  ...SOUND_PRESETS[0].settings,
  eqBands: [...SOUND_PRESETS[0].settings.eqBands],
};

export function clampSoundSettings(input: Partial<SoundEnhancementSettings>): SoundEnhancementSettings {
  const base = DEFAULT_SOUND_SETTINGS;
  const rawBands = Array.isArray(input.eqBands) ? input.eqBands : base.eqBands;
  const eqBands = EQ_FREQUENCIES.map((_, idx) => {
    const v = Number(rawBands[idx]);
    if (!Number.isFinite(v)) return 0;
    return Math.max(-12, Math.min(12, Math.round(v * 2) / 2));
  });

  const validPresets: SoundPresetId[] = [
    'off',
    'dolby-atmos',
    'dolby-cinema',
    'spatial-3d',
    '8d-audio',
    'bass-boost',
    'vocal-studio',
    'hires-flat',
    'electronic',
    'late-night',
    'custom',
  ];
  const preset = validPresets.includes(input.preset as SoundPresetId)
    ? (input.preset as SoundPresetId)
    : base.preset;

  const rawSpeed = Number(input.audio8DSpeed ?? base.audio8DSpeed);
  const audio8DSpeed = Number.isFinite(rawSpeed)
    ? Math.max(0.05, Math.min(0.5, Math.round(rawSpeed * 100) / 100))
    : base.audio8DSpeed;

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : base.enabled,
    preset,
    dolbySpatial: typeof input.dolbySpatial === 'boolean' ? input.dolbySpatial : base.dolbySpatial,
    audio3D: typeof input.audio3D === 'boolean' ? input.audio3D : Boolean(input.dolbySpatial ?? base.audio3D),
    audio8D: typeof input.audio8D === 'boolean' ? input.audio8D : false,
    audio8DSpeed,
    spatialDepth: Math.max(0, Math.min(100, Math.round(Number(input.spatialDepth ?? base.spatialDepth) || 0))),
    bassBoost: Math.max(0, Math.min(12, Math.round((Number(input.bassBoost ?? base.bassBoost) || 0) * 2) / 2)),
    vocalClarity: Math.max(
      0,
      Math.min(10, Math.round((Number(input.vocalClarity ?? base.vocalClarity) || 0) * 2) / 2)
    ),
    loudnessNorm: typeof input.loudnessNorm === 'boolean' ? input.loudnessNorm : base.loudnessNorm,
    eqBands,
  };
}

export function getPresetSettings(presetId: Exclude<SoundPresetId, 'custom'>): SoundEnhancementSettings {
  const found = SOUND_PRESETS.find((p) => p.id === presetId) || SOUND_PRESETS[0];
  return {
    preset: found.id,
    ...found.settings,
    eqBands: [...found.settings.eqBands],
  };
}

export function loadSoundSettings(): SoundEnhancementSettings {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SOUND_SETTINGS, eqBands: [...DEFAULT_SOUND_SETTINGS.eqBands] };
    return clampSoundSettings(JSON.parse(raw) as Partial<SoundEnhancementSettings>);
  } catch {
    return { ...DEFAULT_SOUND_SETTINGS, eqBands: [...DEFAULT_SOUND_SETTINGS.eqBands] };
  }
}

export function saveSoundSettings(settings: SoundEnhancementSettings): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(clampSoundSettings(settings)));
  } catch {
    // Ignore storage quota errors
  }
}

export function getActivePresetLabel(settings: SoundEnhancementSettings): string {
  if (!settings.enabled || settings.preset === 'off') return 'Off';
  if (settings.preset === 'custom') {
    if (settings.audio8D) return '8D Custom';
    if (settings.audio3D || settings.dolbySpatial) return 'Dolby 3D Custom';
    return 'Custom EQ';
  }
  const preset = SOUND_PRESETS.find((p) => p.id === settings.preset);
  return preset ? preset.name : 'Dolby Atmos';
}

/**
 * Synthesize a subtle, phase-coherent studio spatial room impulse response for 3D / 8D Spatial Audio.
 */
function createSpatialImpulseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const durationSec = 0.42;
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  let seed = 133742;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  let lpL = 0;
  let lpR = 0;
  const alpha = 0.28;

  for (let i = 0; i < length; i++) {
    const t = i / length;
    const decay = Math.pow(1 - t, 2.8);
    const earlyL = i === Math.floor(sampleRate * 0.014) ? 0.35 : i === Math.floor(sampleRate * 0.029) ? 0.22 : 0;
    const earlyR = i === Math.floor(sampleRate * 0.019) ? 0.35 : i === Math.floor(sampleRate * 0.036) ? 0.22 : 0;

    lpL = lpL + alpha * (nextRand() * 0.22 * decay - lpL);
    lpR = lpR + alpha * (nextRand() * 0.22 * decay - lpR);

    left[i] = lpL + earlyL;
    right[i] = lpR + earlyR;
  }

  return buffer;
}

/**
 * Smooth transparent mastering soft-clipper curve so volume boost up to 145%
 * stays punchy and loud with zero harsh digital clipping or speaker distortion.
 */
function createTransparentSoftClipCurve(samples = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const drive = 1.15;
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

/**
 * Real-time Web Audio API Mastering, Dolby Atmos, 3D Spatial & 8D Auto-Orbit DSP Chain.
 * Zero-overhead native AudioParam LFO drives the 8D StereoPannerNode smoothly on the audio thread!
 */
export class AxiarDspEngine {
  readonly input: GainNode;
  readonly output: GainNode;

  private readonly ctx: AudioContext;
  private readonly preGain: GainNode;
  private readonly eqFilters: BiquadFilterNode[];
  private readonly bassFilter: BiquadFilterNode;
  private readonly vocalFilter: BiquadFilterNode;
  private readonly airFilter: BiquadFilterNode;
  private readonly dryGain: GainNode;
  private readonly wetGain: GainNode;
  private readonly haasDelayR: DelayNode;
  private readonly convolver: ConvolverNode;
  private readonly panner8D: StereoPannerNode | null;
  private readonly lfo8D: OscillatorNode | null;
  private readonly lfo8DDepth: GainNode | null;
  private readonly compressor: DynamicsCompressorNode;
  private readonly volumeBoostGain: GainNode;
  private readonly softClipper: WaveShaperNode;
  private readonly safetyLimiter: DynamicsCompressorNode;
  private qualityTier: QualityTier = 'high';
  private volumeBoost = 1.0;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.preGain = ctx.createGain();
    this.output = ctx.createGain();

    // 10-band graphic EQ
    this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      f.frequency.value = freq;
      if (idx === 0) {
        f.type = 'lowshelf';
      } else if (idx === EQ_FREQUENCIES.length - 1) {
        f.type = 'highshelf';
      } else {
        f.type = 'peaking';
        f.Q.value = 1.4;
      }
      f.gain.value = 0;
      return f;
    });

    // Dedicated Bass Boost, Vocal Clarity & Dolby Air presence shelves
    this.bassFilter = ctx.createBiquadFilter();
    this.bassFilter.type = 'lowshelf';
    this.bassFilter.frequency.value = 72;
    this.bassFilter.gain.value = 0;

    this.vocalFilter = ctx.createBiquadFilter();
    this.vocalFilter.type = 'peaking';
    this.vocalFilter.frequency.value = 3100;
    this.vocalFilter.Q.value = 1.15;
    this.vocalFilter.gain.value = 0;

    this.airFilter = ctx.createBiquadFilter();
    this.airFilter.type = 'highshelf';
    this.airFilter.frequency.value = 10800;
    this.airFilter.gain.value = 0;

    // 3D Spatial parallel stage (Haas stereo width + room ambience)
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);
    this.haasDelayR = ctx.createDelay(0.05);
    this.haasDelayR.delayTime.value = 0.011;

    this.convolver = ctx.createConvolver();
    this.convolver.normalize = true;
    try {
      this.convolver.buffer = createSpatialImpulseBuffer(ctx);
    } catch {
      // Ignore convolver fallback on restricted audio contexts
    }

    // Native Audio-Thread 8D Auto-Orbit Stereo Panner (0% main-thread CPU cost!)
    if (typeof ctx.createStereoPanner === 'function') {
      this.panner8D = ctx.createStereoPanner();
      this.panner8D.pan.value = 0;
      this.lfo8D = ctx.createOscillator();
      this.lfo8D.type = 'sine';
      this.lfo8D.frequency.value = 0.16;
      this.lfo8DDepth = ctx.createGain();
      this.lfo8DDepth.gain.value = 0;
      this.lfo8D.connect(this.lfo8DDepth);
      this.lfo8DDepth.connect(this.panner8D.pan);
      this.lfo8D.start();
    } else {
      this.panner8D = null;
      this.lfo8D = null;
      this.lfo8DDepth = null;
    }

    // Studio Loudness Normalizer / Dynamics Compressor
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3.2;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.18;

    // 100% -> 145% Clean Mastering Boost Stage (Soft-Clip WaveShaper + Brickwall Limiter)
    this.volumeBoostGain = ctx.createGain();
    this.volumeBoostGain.gain.value = 1.0;

    this.softClipper = ctx.createWaveShaper();
    this.softClipper.curve = createTransparentSoftClipCurve();
    this.softClipper.oversample = '2x';

    this.safetyLimiter = ctx.createDynamicsCompressor();
    this.safetyLimiter.threshold.value = -1.5;
    this.safetyLimiter.knee.value = 4;
    this.safetyLimiter.ratio.value = 16;
    this.safetyLimiter.attack.value = 0.002;
    this.safetyLimiter.release.value = 0.065;

    // Wire serial chain
    let cursor: AudioNode = this.input;
    cursor.connect(this.preGain);
    cursor = this.preGain;

    for (const filter of this.eqFilters) {
      cursor.connect(filter);
      cursor = filter;
    }

    cursor.connect(this.bassFilter);
    this.bassFilter.connect(this.vocalFilter);
    this.vocalFilter.connect(this.airFilter);

    const postSpatialTarget: AudioNode = this.panner8D ?? this.compressor;

    // Dry path
    this.airFilter.connect(this.dryGain);
    this.dryGain.connect(postSpatialTarget);

    // Wet 3D/8D spatial path
    this.airFilter.connect(splitter);
    splitter.connect(merger, 0, 0);
    splitter.connect(this.haasDelayR, 1);
    this.haasDelayR.connect(merger, 0, 1);
    merger.connect(this.convolver);
    this.convolver.connect(this.wetGain);
    this.wetGain.connect(postSpatialTarget);

    if (this.panner8D) {
      this.panner8D.connect(this.compressor);
    }

    // Final stage: Compressor -> Volume Boost (up to 145%) -> Soft-Clipper -> Brickwall Safety Limiter -> Output
    this.compressor.connect(this.volumeBoostGain);
    this.volumeBoostGain.connect(this.softClipper);
    this.softClipper.connect(this.safetyLimiter);
    this.safetyLimiter.connect(this.output);
  }

  setVolumeBoost(linearVolume: number): void {
    const safe = Math.max(1.0, Math.min(MAX_VOLUME_BOOST, Number.isFinite(linearVolume) ? linearVolume : 1.0));
    this.volumeBoost = safe;
    const now = this.ctx.currentTime;
    this.volumeBoostGain.gain.setTargetAtTime(safe, now, 0.02);
    // Tighten limiter threshold smoothly as boost increases above 100% so speakers never distort
    const boostRatio = (safe - 1.0) / Math.max(0.01, MAX_VOLUME_BOOST - 1.0);
    this.safetyLimiter.threshold.setTargetAtTime(-1.5 - boostRatio * 2.5, now, 0.025);
  }

  getVolumeBoost(): number {
    return this.volumeBoost;
  }

  setQualityTier(tier: QualityTier, currentSettings: SoundEnhancementSettings): void {
    this.qualityTier = tier;
    this.applySettings(currentSettings);
  }

  applySettings(raw: SoundEnhancementSettings): void {
    const s = clampSoundSettings(raw);
    const now = this.ctx.currentTime;
    const smooth = 0.025;
    const quality = getQualityProfile(this.qualityTier);

    if (!s.enabled || s.preset === 'off') {
      this.preGain.gain.setTargetAtTime(1.0, now, smooth);
      this.eqFilters.forEach((f) => f.gain.setTargetAtTime(0, now, smooth));
      this.bassFilter.gain.setTargetAtTime(0, now, smooth);
      this.vocalFilter.gain.setTargetAtTime(0, now, smooth);
      this.airFilter.gain.setTargetAtTime(0, now, smooth);
      this.dryGain.gain.setTargetAtTime(1.0, now, smooth);
      this.wetGain.gain.setTargetAtTime(0, now, smooth);
      if (this.lfo8DDepth) this.lfo8DDepth.gain.setTargetAtTime(0, now, smooth);
      if (this.panner8D) this.panner8D.pan.setTargetAtTime(0, now, smooth);
      this.compressor.threshold.setTargetAtTime(0, now, smooth);
      this.compressor.ratio.setTargetAtTime(1, now, smooth);
      this.output.gain.setTargetAtTime(1.0, now, smooth);
      return;
    }

    const peakScale = this.qualityTier === 'peak' ? 1.12 : this.qualityTier === 'low' ? 0.85 : 1.0;

    // Apply 10-band EQ
    let maxBoost = 0;
    this.eqFilters.forEach((f, idx) => {
      const gain = Math.max(-12, Math.min(12, (s.eqBands[idx] || 0) * peakScale));
      if (gain > maxBoost) maxBoost = gain;
      f.gain.setTargetAtTime(gain, now, smooth);
    });

    const spatialOn = s.dolbySpatial || s.audio3D || s.audio8D;
    // Apply Bass Boost & Vocal Clarity & subtle Dolby Air shimmer
    this.bassFilter.gain.setTargetAtTime(s.bassBoost * 0.72 * peakScale, now, smooth);
    this.vocalFilter.gain.setTargetAtTime(s.vocalClarity * 0.65 * peakScale, now, smooth);
    const airGain = spatialOn ? (s.spatialDepth / 100) * (this.qualityTier === 'peak' ? 3.8 : 3.0) : 0;
    this.airFilter.gain.setTargetAtTime(airGain, now, smooth);

    // Prevent digital clipping when multiple boosts stack
    const headroomDb = Math.max(0, maxBoost * 0.45 + s.bassBoost * 0.35);
    const preLinear = Math.pow(10, -Math.min(7.5, headroomDb) / 20);
    this.preGain.gain.setTargetAtTime(preLinear, now, smooth);

    // 3D / Dolby Spatial dry/wet balance & Haas delay
    if (spatialOn && s.spatialDepth > 0) {
      const depth = s.spatialDepth / 100;
      const extra3D = s.audio3D || s.audio8D ? 1.18 : 1.0;
      this.haasDelayR.delayTime.setTargetAtTime(0.006 + depth * 0.012 * extra3D, now, smooth);
      this.dryGain.gain.setTargetAtTime(1.0 - depth * 0.18, now, smooth);
      this.wetGain.gain.setTargetAtTime(Math.min(0.56, depth * 0.4 * extra3D), now, smooth);
    } else {
      this.dryGain.gain.setTargetAtTime(1.0, now, smooth);
      this.wetGain.gain.setTargetAtTime(0, now, smooth);
    }

    // 8D Audio Auto-Orbit Panning (smooth L <-> R 360° head-orbit on audio thread)
    if (this.lfo8D && this.lfo8DDepth && this.panner8D) {
      if (s.audio8D) {
        this.lfo8D.frequency.setTargetAtTime(s.audio8DSpeed, now, smooth);
        const orbitDepth = Math.min(0.92, 0.52 + (s.spatialDepth / 100) * 0.38);
        this.lfo8DDepth.gain.setTargetAtTime(orbitDepth, now, smooth);
      } else {
        this.lfo8DDepth.gain.setTargetAtTime(0, now, smooth);
        this.panner8D.pan.setTargetAtTime(0, now, smooth);
      }
    }

    // Loudness normalizer & Peak mode makeup gain
    if (s.loudnessNorm) {
      this.compressor.threshold.setTargetAtTime(this.qualityTier === 'peak' ? -20 : -18, now, smooth);
      this.compressor.knee.setTargetAtTime(20, now, smooth);
      this.compressor.ratio.setTargetAtTime(3.6, now, smooth);
      this.output.gain.setTargetAtTime(1.18 * quality.dspHeadroomBoost, now, smooth);
    } else {
      this.compressor.threshold.setTargetAtTime(-3, now, smooth);
      this.compressor.knee.setTargetAtTime(6, now, smooth);
      this.compressor.ratio.setTargetAtTime(1.5, now, smooth);
      this.output.gain.setTargetAtTime(1.02 * quality.dspHeadroomBoost, now, smooth);
    }
  }
}
