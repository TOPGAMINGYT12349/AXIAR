/**
 * Deterministic procedural stereo WAV synthesizer for built-in NOMUS Studio tracks.
 * Generates genuine playable musical WAV blobs in-memory so seed tracks always work offline
 * and feed real FFT frequency data into the 60/120 FPS audio visualizer.
 */

interface SynthPreset {
  bpm: number;
  bars: number;
  chords: number[][]; // MIDI note numbers per bar
  bass: number[]; // MIDI note numbers per bar
  leadPattern: number[]; // chord tone indices per 16th-step
  kickSteps: number[];
  snareSteps: number[];
  hatSteps: number[];
  padWarmth: number;
}

const PRESETS: SynthPreset[] = [
  // 0: Midnight Pulse (Electronic, 116 BPM, D minor)
  {
    bpm: 116,
    bars: 8,
    chords: [
      [50, 53, 57, 60],
      [48, 52, 55, 60],
      [46, 50, 53, 57],
      [45, 48, 52, 57],
      [50, 53, 57, 62],
      [48, 52, 55, 59],
      [46, 50, 53, 58],
      [45, 49, 52, 57],
    ],
    bass: [38, 36, 34, 33, 38, 36, 34, 33],
    leadPattern: [0, -1, 2, 1, 3, -1, 2, 0, 1, -1, 3, 2, 0, 2, -1, 1],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14, 15],
    padWarmth: 0.28,
  },
  // 1: Amber Horizon (Ambient, 88 BPM, F major 9)
  {
    bpm: 88,
    bars: 8,
    chords: [
      [53, 57, 60, 64],
      [50, 53, 57, 60],
      [48, 52, 55, 60],
      [55, 58, 62, 65],
      [53, 57, 60, 65],
      [52, 55, 59, 64],
      [50, 53, 57, 62],
      [48, 52, 55, 59],
    ],
    bass: [41, 38, 36, 43, 41, 40, 38, 36],
    leadPattern: [3, -1, -1, 2, -1, 1, -1, -1, 2, -1, 3, -1, 1, -1, 0, -1],
    kickSteps: [0, 10],
    snareSteps: [8],
    hatSteps: [4, 12],
    padWarmth: 0.36,
  },
  // 2: Velvet Echo (Lo-Fi, 84 BPM, C minor 7)
  {
    bpm: 84,
    bars: 8,
    chords: [
      [48, 51, 55, 58],
      [44, 48, 51, 55],
      [46, 50, 53, 56],
      [43, 46, 50, 55],
      [48, 51, 55, 60],
      [44, 48, 51, 56],
      [46, 50, 53, 58],
      [43, 47, 50, 53],
    ],
    bass: [36, 32, 34, 31, 36, 32, 34, 31],
    leadPattern: [1, -1, 3, -1, 2, 1, -1, 0, -1, 2, -1, 3, 1, -1, 2, -1],
    kickSteps: [0, 7, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    padWarmth: 0.32,
  },
  // 3: Solstice Drift (House, 122 BPM, A minor)
  {
    bpm: 122,
    bars: 8,
    chords: [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [55, 59, 62, 67],
      [52, 55, 59, 64],
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [55, 59, 62, 65],
      [52, 56, 59, 64],
    ],
    bass: [45, 41, 43, 40, 45, 41, 43, 40],
    leadPattern: [0, 2, -1, 3, 2, -1, 1, 2, 0, -1, 3, 2, 1, 0, 2, -1],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    padWarmth: 0.24,
  },
  // 4: Kinetic Mono (Indie, 106 BPM, E minor)
  {
    bpm: 106,
    bars: 8,
    chords: [
      [52, 55, 59, 62],
      [48, 52, 55, 59],
      [55, 59, 62, 66],
      [50, 54, 57, 62],
      [52, 55, 59, 64],
      [48, 52, 55, 60],
      [55, 59, 62, 67],
      [50, 54, 57, 61],
    ],
    bass: [40, 36, 43, 38, 40, 36, 43, 38],
    leadPattern: [0, 1, 2, -1, 3, 2, 1, -1, 0, 2, 3, -1, 2, 1, 0, -1],
    kickSteps: [0, 6, 8, 14],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    padWarmth: 0.25,
  },
  // 5: Obsidian Room (R&B, 94 BPM, G minor 9)
  {
    bpm: 94,
    bars: 8,
    chords: [
      [55, 58, 62, 65],
      [51, 55, 58, 62],
      [48, 51, 55, 58],
      [50, 53, 57, 60],
      [55, 58, 62, 67],
      [51, 55, 58, 63],
      [48, 51, 55, 60],
      [50, 54, 57, 62],
    ],
    bass: [43, 39, 36, 38, 43, 39, 36, 38],
    leadPattern: [3, -1, 2, 1, -1, 0, 2, -1, 3, -1, 1, 2, -1, 3, 2, 0],
    kickSteps: [0, 3, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14, 15],
    padWarmth: 0.3,
  },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const blobCache = new Map<number, string>();

export function getPresetDurationSec(presetIndex: number): number {
  const preset = PRESETS[presetIndex % PRESETS.length];
  const secPerBar = (60 / preset.bpm) * 4;
  return Math.round(secPerBar * preset.bars);
}

export function getSynthTrackBlobUrl(presetIndex: number): string {
  const normalizedIdx = ((presetIndex % PRESETS.length) + PRESETS.length) % PRESETS.length;
  const cached = blobCache.get(normalizedIdx);
  if (cached) return cached;

  const preset = PRESETS[normalizedIdx];
  const sampleRate = 22050;
  const secPerBeat = 60 / preset.bpm;
  const secPerStep = secPerBeat / 4;
  const totalSteps = preset.bars * 16;
  const durationSec = totalSteps * secPerStep;
  const numSamples = Math.floor(durationSec * sampleRate);

  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);

  // Deterministic pseudo-random noise for percussion
  let seed = (normalizedIdx + 1) * 133791;
  const nextNoise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const stepFloat = t / secPerStep;
    const stepIdx = Math.floor(stepFloat);
    const stepLocalT = (stepFloat - stepIdx) * secPerStep;
    const barIdx = Math.floor(stepIdx / 16) % preset.chords.length;
    const stepInBar = stepIdx % 16;
    const barLocalT = (t - Math.floor(stepIdx / 16) * (secPerStep * 16));

    // Smooth global fade in / out
    const fadeIn = Math.min(1, t / 0.35);
    const fadeOut = Math.min(1, (durationSec - t) / 0.8);
    const masterEnv = Math.max(0, fadeIn * fadeOut);

    // 1. Warm Stereo Chord Pad
    const chord = preset.chords[barIdx];
    const padEnv = Math.min(1, barLocalT / 0.08) * Math.exp(-barLocalT * 0.45);
    let padL = 0;
    let padR = 0;
    for (let c = 0; c < chord.length; c++) {
      const f = midiToFreq(chord[c]);
      const detune = c % 2 === 0 ? 1.002 : 0.998;
      const sL = Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t);
      const sR = Math.sin(2 * Math.PI * f * detune * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * detune * t);
      padL += sL;
      padR += sR;
    }
    padL = (padL / chord.length) * preset.padWarmth * padEnv;
    padR = (padR / chord.length) * preset.padWarmth * padEnv;

    // 2. Deep Sub Bass
    const bassFreq = midiToFreq(preset.bass[barIdx]);
    const bassPulse = Math.exp(-((t % secPerBeat) * 2.2));
    const bassSig =
      (Math.sin(2 * Math.PI * bassFreq * t) * 0.75 +
        Math.sin(2 * Math.PI * bassFreq * 2 * t) * 0.2) *
      0.34 *
      (0.45 + 0.55 * bassPulse);

    // 3. Pluck / Arpeggio Lead
    let leadL = 0;
    let leadR = 0;
    const leadToneIdx = preset.leadPattern[stepInBar];
    if (leadToneIdx >= 0) {
      const note = chord[leadToneIdx % chord.length] + 12;
      const fLead = midiToFreq(note);
      const env = Math.exp(-stepLocalT * 11) * Math.min(1, stepLocalT / 0.008);
      const sig = (Math.sin(2 * Math.PI * fLead * t) + 0.35 * Math.sin(2 * Math.PI * fLead * 3 * t)) * 0.16 * env;
      const pan = stepInBar % 2 === 0 ? 0.62 : 0.38;
      leadL = sig * pan;
      leadR = sig * (1 - pan);
    }

    // 4. Punchy Kick, Crisp Snare & Subtle Hi-Hat
    let drum = 0;
    if (preset.kickSteps.includes(stepInBar) && stepLocalT < 0.22) {
      const pitch = 46 + 98 * Math.exp(-stepLocalT * 36);
      drum += Math.sin(2 * Math.PI * pitch * stepLocalT) * Math.exp(-stepLocalT * 16) * 0.42;
    }
    if (preset.snareSteps.includes(stepInBar) && stepLocalT < 0.15) {
      drum += nextNoise() * Math.exp(-stepLocalT * 28) * 0.16;
      drum += Math.sin(2 * Math.PI * 190 * stepLocalT) * Math.exp(-stepLocalT * 32) * 0.12;
    }
    if (preset.hatSteps.includes(stepInBar) && stepLocalT < 0.045) {
      drum += nextNoise() * Math.exp(-stepLocalT * 85) * 0.06;
    }

    const mixL = (padL + bassSig + leadL + drum) * masterEnv;
    const mixR = (padR + bassSig + leadR + drum) * masterEnv;

    left[i] = Math.tanh(mixL);
    right[i] = Math.tanh(mixR);
  }

  // Encode stereo 16-bit PCM WAV
  const dataSize = numSamples * 4;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 2, true); // Stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  blobCache.set(normalizedIdx, url);
  return url;
}
