import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Video,
} from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

interface TutorialChapter {
  id: string;
  number: string;
  title: string;
  shortTitle: string;
  durationSec: number;
  caption: string;
  tip: string;
}

const CHAPTERS: TutorialChapter[] = [
  {
    id: 'login',
    number: '01',
    title: 'Sign In — Google & Quick Local Profile',
    shortTitle: 'Login & Profile',
    durationSec: 8,
    caption:
      'Click Sign In from the top bar or sidebar. Use Google Sign-In for cloud sync, or type your name for an instant Quick Local Profile.',
    tip: 'On Windows PC (.exe), Google Sign-In opens in your browser and returns directly into AXIAR.',
  },
  {
    id: 'spotify',
    number: '02',
    title: 'Auto-Sync Spotify Feed & Clean Data Reset',
    shortTitle: 'Spotify Sync',
    durationSec: 8,
    caption:
      'Open Library & Sync → Connect Spotify. Your Liked Songs, Playlists, Albums, and Recommendations import automatically. Reset anytime with Remove Spotify Data.',
    tip: 'Need a fresh import? Use "Remove Spotify Data & Reset" in Library or Settings.',
  },
  {
    id: 'albums',
    number: '03',
    title: 'Global Search & Worldwide Albums',
    shortTitle: 'Global Albums',
    durationSec: 8,
    caption:
      'Type any song, artist, or album in Global Search or open Albums. Click any world album to view the full tracklist and play instantly.',
    tip: 'Click any album name in the player to jump straight into its full album view.',
  },
  {
    id: 'audio',
    number: '04',
    title: 'Dolby Atmos, 3D / 8D Audio & Low–Peak Modes',
    shortTitle: '8D / Dolby & Quality',
    durationSec: 8,
    caption:
      'Open the Sound Studio in the bottom dock for Dolby Atmos, 3D Spatial, and 8D Auto-Orbit. Switch Low (128k) to Peak (Hi-Res) in Settings.',
    tip: 'Use headphones for 8D Concert Orbit and switch to Low (128k) if you want zero-lag speed.',
  },
  {
    id: 'panels',
    number: '05',
    title: 'Smooth Side Panels & Windows Taskbar Controls',
    shortTitle: 'Panels & PC Mode',
    durationSec: 8,
    caption:
      'Collapse the left Sidebar into a sleek icon rail (hover to peek), toggle the right Queue drawer, and hover the Windows taskbar to Prev / Play / Next / Like.',
    tip: 'Press Space anywhere (outside search) to Play or Pause instantly.',
  },
  {
    id: 'chat',
    number: '06',
    title: 'Live Lounge & Private Chat with Host',
    shortTitle: 'Live Chat',
    durationSec: 8,
    caption:
      'Open Connect & Chat to drop messages, share your currently playing song card in the Live Lounge, or send private feedback to host Pratyaksh Tyagi.',
    tip: 'Both Google users and Quick Local Profiles can chat live with zero lag.',
  },
];

const TOTAL_DURATION = CHAPTERS.reduce((sum, c) => sum + c.durationSec, 0);

function getChapterAtTime(sec: number): {
  chapter: TutorialChapter;
  chapterIndex: number;
  localProgress: number;
  chapterStart: number;
} {
  const clamped = Math.max(0, Math.min(TOTAL_DURATION - 0.001, sec));
  let acc = 0;
  for (let i = 0; i < CHAPTERS.length; i++) {
    const ch = CHAPTERS[i];
    if (clamped < acc + ch.durationSec || i === CHAPTERS.length - 1) {
      return {
        chapter: ch,
        chapterIndex: i,
        localProgress: Math.max(0, Math.min(1, (clamped - acc) / ch.durationSec)),
        chapterStart: acc,
      };
    }
    acc += ch.durationSec;
  }
  return { chapter: CHAPTERS[0], chapterIndex: 0, localProgress: 0, chapterStart: 0 };
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  clicking: boolean,
  accent: string
) {
  ctx.save();
  if (clicking) {
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${accent}, 0.85)`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 20);
  ctx.lineTo(5.5, 15.5);
  ctx.lineTo(10, 23);
  ctx.lineTo(13, 21.5);
  ctx.lineTo(8.5, 14);
  ctx.lineTo(15, 14);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export const HelpTutorialPlayer: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const accentRgbRef = useRef<string>('245, 158, 11');
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordNote, setRecordNote] = useState<string | null>(null);

  const timeRef = useRef(0);
  const isPlayingRef = useRef(true);
  const recorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Cache accent RGB once on mount + when theme changes
  useEffect(() => {
    const syncAccent = () => {
      const val = getComputedStyle(document.documentElement)
        .getPropertyValue('--visualizer-rgb')
        .trim();
      accentRgbRef.current = val || '245, 158, 11';
    };
    syncAccent();
    const obs = new MutationObserver(syncAccent);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  const drawScene = useCallback((ctx: CanvasRenderingContext2D, W: number, H: number, tSec: number) => {
    const accent = accentRgbRef.current;
    const { chapter, chapterIndex, localProgress } = getChapterAtTime(tSec);

    // 1. Studio dark backdrop with subtle accent aura
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.78, H * 0.22, 20, W * 0.78, H * 0.22, 340);
    glow.addColorStop(0, `rgba(${accent}, 0.20)`);
    glow.addColorStop(1, 'rgba(9, 11, 16, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Subtle studio grid
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let x = 40; x < W; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 40; y < H; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // 2. Top chrome bar inside video
    drawRoundedRect(ctx, 28, 22, W - 56, 42, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.stroke();

    // Window dots + AXIAR badge
    ['#f43f5e', '#f59e0b', '#10b981'].forEach((c, i) => {
      ctx.beginPath();
      ctx.arc(50 + i * 16, 43, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    });

    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f4f4f5';
    ctx.fillText('AXIAR GUIDE', 108, 47);

    ctx.font = '600 12px ui-monospace, monospace';
    ctx.fillStyle = `rgb(${accent})`;
    ctx.fillText(`STEP ${chapter.number} / 06  ·  ${chapter.shortTitle.toUpperCase()}`, 220, 47);

    // Mini chapter progress pill on right
    const barW = 140;
    drawRoundedRect(ctx, W - 46 - barW, 38, barW, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fill();
    drawRoundedRect(ctx, W - 46 - barW, 38, Math.max(8, barW * localProgress), 10, 5);
    ctx.fillStyle = `rgb(${accent})`;
    ctx.fill();

    // 3. Mock AXIAR App Frame
    const frameX = 42;
    const frameY = 82;
    const frameW = W - 84;
    const frameH = H - 150;

    drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 16);
    ctx.fillStyle = '#11141c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Scene-specific motion graphics
    if (chapterIndex === 0) {
      // CHAPTER 1: Sign In (Google & Quick Local Profile)
      const modalScale = easeOutCubic(Math.min(1, localProgress * 2.2));
      const mw = 390;
      const mh = 248;
      const mx = frameX + (frameW - mw) / 2;
      const my = frameY + (frameH - mh) / 2;

      ctx.save();
      ctx.translate(mx + mw / 2, my + mh / 2);
      ctx.scale(0.92 + 0.08 * modalScale, 0.92 + 0.08 * modalScale);
      ctx.translate(-(mx + mw / 2), -(my + mh / 2));

      drawRoundedRect(ctx, mx, my, mw, mh, 16);
      ctx.fillStyle = '#181c27';
      ctx.fill();
      ctx.strokeStyle = `rgba(${accent}, 0.45)`;
      ctx.stroke();

      ctx.font = '700 18px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Welcome to AXIAR', mx + 26, my + 40);

      ctx.font = '400 12px system-ui, sans-serif';
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('Pick Google Sign-In or an instant Quick Profile:', mx + 26, my + 62);

      // Google button
      const googleHover = localProgress > 0.25 && localProgress < 0.62;
      drawRoundedRect(ctx, mx + 26, my + 84, mw - 52, 44, 10);
      ctx.fillStyle = googleHover ? `rgb(${accent})` : '#ffffff';
      ctx.fill();
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillStyle = '#09090b';
      ctx.fillText('G   Continue with Google', mx + 92, my + 111);

      // Quick profile box
      drawRoundedRect(ctx, mx + 26, my + 144, mw - 140, 38, 10);
      ctx.fillStyle = '#0f121a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.stroke();
      ctx.font = '500 12px system-ui, sans-serif';
      ctx.fillStyle = '#e5e7eb';
      const typed = 'Pratyaksh'.slice(0, Math.floor(Math.max(0, (localProgress - 0.52) * 32)));
      ctx.fillText(typed || 'Your Name...', mx + 38, my + 167);

      drawRoundedRect(ctx, mx + mw - 104, my + 144, 78, 38, 10);
      ctx.fillStyle = `rgba(${accent}, 0.22)`;
      ctx.fill();
      ctx.strokeStyle = `rgb(${accent})`;
      ctx.stroke();
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillStyle = `rgb(${accent})`;
      ctx.fillText('Continue', mx + mw - 90, my + 167);

      // Success toast
      if (localProgress > 0.64) {
        const toastEase = easeOutCubic((localProgress - 0.64) * 3.5);
        drawRoundedRect(ctx, mx + 26, my + 196 + (1 - toastEase) * 14, mw - 52, 34, 8);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
        ctx.stroke();
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.fillStyle = '#6ee7b7';
        ctx.fillText('✓  Signed in! Cloud sync & PC profile ready.', mx + 40, my + 218 + (1 - toastEase) * 14);
      }
      ctx.restore();

      // Animated cursor
      const cx = mx + 120 + easeOutCubic(Math.min(1, localProgress * 2.2)) * 90;
      const cy = my + 220 - easeOutCubic(Math.min(1, localProgress * 2.2)) * 112;
      drawCursor(ctx, cx, cy, localProgress > 0.42 && localProgress < 0.54, accent);
    } else if (chapterIndex === 1) {
      // CHAPTER 2: Spotify Auto-Sync + Remove Spotify Data Reset
      const leftX = frameX + 34;
      const leftY = frameY + 34;

      // Spotify card
      drawRoundedRect(ctx, leftX, leftY, 270, 210, 14);
      ctx.fillStyle = '#151923';
      ctx.fill();
      ctx.strokeStyle = 'rgba(29, 185, 84, 0.45)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(leftX + 34, leftY + 36, 16, 0, Math.PI * 2);
      ctx.fillStyle = '#1DB954';
      ctx.fill();
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Spotify Connect', leftX + 62, leftY + 34);
      ctx.font = '400 11px system-ui, sans-serif';
      ctx.fillStyle = '#86efac';
      ctx.fillText(localProgress > 0.28 ? 'Auto-Syncing Full Feed...' : 'Click to Connect Account', leftX + 62, leftY + 50);

      // Connect button
      drawRoundedRect(ctx, leftX + 20, leftY + 76, 230, 38, 10);
      ctx.fillStyle = '#1DB954';
      ctx.fill();
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillStyle = '#052e16';
      ctx.fillText(localProgress > 0.28 ? '✓  Connected & Auto-Synced' : 'Connect Spotify Account', leftX + 46, leftY + 99);

      // Remove Spotify Data reset button
      const resetGlow = localProgress > 0.72;
      drawRoundedRect(ctx, leftX + 20, leftY + 132, 230, 36, 10);
      ctx.fillStyle = resetGlow ? 'rgba(244, 63, 94, 0.25)' : 'rgba(244, 63, 94, 0.12)';
      ctx.fill();
      ctx.strokeStyle = resetGlow ? '#fb7185' : 'rgba(244, 63, 94, 0.45)';
      ctx.stroke();
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillStyle = '#fda4af';
      ctx.fillText('Remove Spotify Data & Reset', leftX + 38, leftY + 154);

      ctx.font = '400 11px system-ui, sans-serif';
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('Wipe cache anytime to re-import cleanly', leftX + 22, leftY + 190);

      // Animated data packets flowing to AXIAR Library
      const rightX = frameX + 360;
      const items = [
        { label: 'Liked Songs', count: '148 tracks', delay: 0.22 },
        { label: 'Your Playlists', count: '12 playlists', delay: 0.34 },
        { label: 'Saved Albums', count: '24 albums', delay: 0.46 },
        { label: 'Recommendations', count: 'Fresh daily', delay: 0.58 },
      ];

      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Auto-Imported AXIAR Feed', rightX, leftY + 20);

      items.forEach((item, idx) => {
        const p = easeOutCubic((localProgress - item.delay) * 3.5);
        const y = leftY + 38 + idx * 44;
        const slideX = (1 - p) * 28;
        ctx.save();
        ctx.globalAlpha = Math.max(0.18, p);
        drawRoundedRect(ctx, rightX + slideX, y, 470, 36, 9);
        ctx.fillStyle = '#181d29';
        ctx.fill();
        ctx.strokeStyle = p > 0.7 ? `rgba(${accent}, 0.45)` : 'rgba(255,255,255,0.08)';
        ctx.stroke();
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.fillStyle = '#f4f4f5';
        ctx.fillText(item.label, rightX + slideX + 16, y + 22);
        ctx.font = '600 11px ui-monospace, monospace';
        ctx.fillStyle = `rgb(${accent})`;
        ctx.fillText(item.count, rightX + slideX + 370, y + 22);
        ctx.restore();
      });

      // Flowing stream dots between cards
      for (let d = 0; d < 4; d++) {
        const dotProg = (localProgress * 2.5 + d * 0.25) % 1;
        const dx = leftX + 276 + dotProg * 76;
        const dy = leftY + 100 + Math.sin(dotProg * Math.PI * 2 + d) * 14;
        ctx.beginPath();
        ctx.arc(dx, dy, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#1DB954';
        ctx.fill();
      }
    } else if (chapterIndex === 2) {
      // CHAPTER 3: Global Search & World Albums
      const sx = frameX + 36;
      const sy = frameY + 28;

      // Search input bar
      drawRoundedRect(ctx, sx, sy, frameW - 72, 42, 11);
      ctx.fillStyle = '#171b26';
      ctx.fill();
      ctx.strokeStyle = `rgba(${accent}, 0.55)`;
      ctx.stroke();

      const fullQuery = 'Arijit Singh · Main Tera Hero';
      const qLen = Math.min(fullQuery.length, Math.floor(localProgress * 55));
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`🔍   ${fullQuery.slice(0, qLen)}`, sx + 16, sy + 25);

      // Left album hero card
      const cardY = sy + 62;
      const heroReveal = easeOutCubic((localProgress - 0.18) * 3);
      drawRoundedRect(ctx, sx, cardY, 240, 210, 14);
      ctx.fillStyle = '#171c28';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.stroke();

      // Vector album cover art (zero AI images)
      drawRoundedRect(ctx, sx + 18, cardY + 18, 108, 108, 10);
      const artGrad = ctx.createLinearGradient(sx + 18, cardY + 18, sx + 126, cardY + 126);
      artGrad.addColorStop(0, `rgb(${accent})`);
      artGrad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = artGrad;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx + 72, cardY + 72, 28, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Main Tera Hero', sx + 18, cardY + 150);
      ctx.font = '400 11px system-ui, sans-serif';
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('World Album · 7 Songs', sx + 18, cardY + 168);

      drawRoundedRect(ctx, sx + 18, cardY + 178, 92, 22, 6);
      ctx.fillStyle = `rgb(${accent})`;
      ctx.fill();
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillStyle = '#09090b';
      ctx.fillText('▶  PLAY ALBUM', sx + 28, cardY + 193);

      // Right tracklist rows
      const tracks = [
        ['01', 'Besharmi Ki Height', '4:49'],
        ['02', 'Palat - Tera Hero Idhar Hai', '4:30'],
        ['03', 'Shanivaar Raati', '4:21'],
        ['04', 'Galat Baat Hai', '4:19'],
      ];
      tracks.forEach((tr, i) => {
        const active = i === 1 && localProgress > 0.55;
        const ry = cardY + i * 50;
        ctx.save();
        ctx.globalAlpha = Math.max(0.2, heroReveal);
        drawRoundedRect(ctx, sx + 264, ry, frameW - 336, 42, 10);
        ctx.fillStyle = active ? `rgba(${accent}, 0.16)` : '#171c28';
        ctx.fill();
        ctx.strokeStyle = active ? `rgb(${accent})` : 'rgba(255,255,255,0.07)';
        ctx.stroke();

        ctx.font = '600 11px ui-monospace, monospace';
        ctx.fillStyle = active ? `rgb(${accent})` : '#6b7280';
        ctx.fillText(tr[0], sx + 282, ry + 25);

        ctx.font = '600 13px system-ui, sans-serif';
        ctx.fillStyle = active ? `rgb(${accent})` : '#f4f4f5';
        ctx.fillText(tr[1], sx + 318, ry + 25);

        ctx.font = '500 11px ui-monospace, monospace';
        ctx.fillStyle = '#9ca3af';
        ctx.fillText(tr[2], frameX + frameW - 92, ry + 25);
        ctx.restore();
      });
    } else if (chapterIndex === 3) {
      // CHAPTER 4: 8D / 3D / Dolby Audio + Low–Peak Quality Tiers
      const centerX = frameX + 230;
      const centerY = frameY + frameH / 2;

      // Concentric 3D soundstage rings
      [44, 78, 112].forEach((r, idx) => {
        ctx.beginPath();
        ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${accent}, ${0.32 - idx * 0.08})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });

      // Center listener icon
      ctx.beginPath();
      ctx.arc(centerX, centerY, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#1b202e';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('8D', centerX - 8, centerY + 4);

      // Orbiting 8D audio node
      const angle = localProgress * Math.PI * 4;
      const ox = centerX + Math.cos(angle) * 95;
      const oy = centerY + Math.sin(angle) * 62;
      ctx.beginPath();
      ctx.arc(ox, oy, 11, 0, Math.PI * 2);
      ctx.fillStyle = `rgb(${accent})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ox, oy, 20, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${accent}, 0.5)`;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 11px ui-monospace, monospace';
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('L', centerX - 128, centerY + 4);
      ctx.fillText('R', centerX + 120, centerY + 4);

      // Right side: 4 Quality Tiers
      const qx = frameX + 430;
      const qy = frameY + 34;
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Quality & Smoothness Modes', qx, qy + 12);

      const tiers = [
        { name: 'Low', rate: '128 kbps · Zero Lag' },
        { name: 'Medium', rate: '192 kbps · Balanced' },
        { name: 'High', rate: '320 kbps · Studio HD' },
        { name: 'Peak', rate: 'Hi-Res · 120 FPS + Max FX' },
      ];
      const activeTier = Math.min(3, Math.floor(localProgress * 4));
      tiers.forEach((tier, i) => {
        const ty = qy + 34 + i * 54;
        const sel = i === activeTier;
        drawRoundedRect(ctx, qx, ty, 400, 44, 10);
        ctx.fillStyle = sel ? `rgba(${accent}, 0.18)` : '#171c28';
        ctx.fill();
        ctx.strokeStyle = sel ? `rgb(${accent})` : 'rgba(255,255,255,0.08)';
        ctx.lineWidth = sel ? 1.8 : 1;
        ctx.stroke();

        ctx.font = '700 13px system-ui, sans-serif';
        ctx.fillStyle = sel ? '#ffffff' : '#d1d5db';
        ctx.fillText(tier.name, qx + 16, ty + 27);

        ctx.font = '600 11px ui-monospace, monospace';
        ctx.fillStyle = sel ? `rgb(${accent})` : '#9ca3af';
        ctx.fillText(tier.rate, qx + 150, ty + 27);
      });
    } else if (chapterIndex === 4) {
      // CHAPTER 5: Smooth Expand/Collapse Side Panels + Windows Taskbar Hover
      const expandWave = 0.5 - 0.5 * Math.cos(localProgress * Math.PI * 2);
      const sbW = 62 + expandWave * 116;

      // Left collapsible sidebar
      drawRoundedRect(ctx, frameX + 14, frameY + 14, sbW, frameH - 28, 12);
      ctx.fillStyle = '#171c29';
      ctx.fill();
      ctx.strokeStyle = `rgba(${accent}, 0.5)`;
      ctx.stroke();

      const navItems = ['Discover', 'Albums', 'Search', 'Library', 'Help'];
      navItems.forEach((label, idx) => {
        const ny = frameY + 40 + idx * 38;
        drawRoundedRect(ctx, frameX + 24, ny, sbW - 20, 28, 7);
        ctx.fillStyle = idx === 0 ? `rgba(${accent}, 0.22)` : 'rgba(255,255,255,0.04)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(frameX + 38, ny + 14, 5, 0, Math.PI * 2);
        ctx.fillStyle = idx === 0 ? `rgb(${accent})` : '#9ca3af';
        ctx.fill();
        if (sbW > 110) {
          ctx.font = '600 11px system-ui, sans-serif';
          ctx.fillStyle = idx === 0 ? '#ffffff' : '#cbd5e1';
          ctx.fillText(label, frameX + 54, ny + 18);
        }
      });

      // Right collapsible queue drawer
      const qW = 24 + (1 - expandWave) * 170;
      drawRoundedRect(ctx, frameX + frameW - 14 - qW, frameY + 14, qW, frameH - 28, 12);
      ctx.fillStyle = '#171c29';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.stroke();
      if (qW > 100) {
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText('Up Next Queue', frameX + frameW - qW, frameY + 42);
        for (let r = 0; r < 3; r++) {
          drawRoundedRect(ctx, frameX + frameW - qW, frameY + 58 + r * 42, qW - 28, 32, 8);
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          ctx.fill();
        }
      }

      // Center Windows Taskbar Hover preview card
      const cx = frameX + frameW / 2 - 135;
      const cy = frameY + frameH / 2 - 58;
      drawRoundedRect(ctx, cx, cy, 270, 118, 14);
      ctx.fillStyle = '#1b202d';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.stroke();

      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Windows Taskbar Hover', cx + 18, cy + 28);
      ctx.font = '400 11px system-ui, sans-serif';
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('Prev · Play / Pause · Next · Like', cx + 18, cy + 48);

      const icons = ['⏮', '⏯', '⏭', '♥'];
      icons.forEach((sym, i) => {
        const bx = cx + 24 + i * 58;
        const activeBtn = i === 1 && localProgress > 0.45 && localProgress < 0.72;
        drawRoundedRect(ctx, bx, cy + 64, 46, 36, 9);
        ctx.fillStyle = activeBtn ? `rgb(${accent})` : 'rgba(255,255,255,0.08)';
        ctx.fill();
        ctx.font = '700 16px system-ui, sans-serif';
        ctx.fillStyle = activeBtn ? '#09090b' : '#ffffff';
        ctx.fillText(sym, bx + 15, cy + 87);
      });
    } else {
      // CHAPTER 6: Live Lounge & Private Chat
      const lx = frameX + 42;
      const ly = frameY + 32;

      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Connect & Chat — Live Lounge', lx, ly + 14);

      const msgs = [
        { user: 'Pratyaksh (Host)', text: 'Welcome to AXIAR! Drop your favorite album below.', self: false, delay: 0.08 },
        { user: 'You', text: '8D Concert Orbit + Peak mode sounds insane!', self: true, delay: 0.3 },
        { user: 'You · Shared Track', text: '▶  Palat - Tera Hero Idhar Hai · Arijit Singh', self: true, delay: 0.56 },
      ];

      msgs.forEach((m, i) => {
        const p = easeOutCubic((localProgress - m.delay) * 3.2);
        if (p <= 0) return;
        const my = ly + 36 + i * 64 + (1 - p) * 14;
        const mw = 460;
        const mx = m.self ? frameX + frameW - 42 - mw : lx;
        ctx.save();
        ctx.globalAlpha = p;
        drawRoundedRect(ctx, mx, my, mw, 50, 12);
        ctx.fillStyle = m.self ? `rgba(${accent}, 0.16)` : '#171c28';
        ctx.fill();
        ctx.strokeStyle = m.self ? `rgba(${accent}, 0.55)` : 'rgba(255,255,255,0.10)';
        ctx.stroke();

        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillStyle = m.self ? `rgb(${accent})` : '#9ca3af';
        ctx.fillText(m.user, mx + 14, my + 19);

        ctx.font = '500 12px system-ui, sans-serif';
        ctx.fillStyle = '#f4f4f5';
        ctx.fillText(m.text, mx + 14, my + 37);
        ctx.restore();
      });

      // Input bar at bottom
      drawRoundedRect(ctx, lx, frameY + frameH - 54, frameW - 84, 36, 10);
      ctx.fillStyle = '#171c28';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.stroke();
      ctx.font = '400 12px system-ui, sans-serif';
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('Message Live Lounge or switch to Private Host Chat...', lx + 14, frameY + frameH - 32);
    }

    // 4. Bottom subtitle strip inside canvas
    drawRoundedRect(ctx, 28, H - 54, W - 56, 36, 9);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.stroke();

    ctx.font = '600 12.5px system-ui, sans-serif';
    ctx.fillStyle = '#f4f4f5';
    ctx.fillText(`${chapter.number}. ${chapter.title}`, 44, H - 31);
  }, []);

  // Main 30-60 FPS animation loop (stops immediately when paused)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 960;
    const H = 540;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawScene(ctx, W, H, timeRef.current);

    if (!isPlaying) return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSync = lastTs;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      if (isPlayingRef.current) {
        timeRef.current = (timeRef.current + dt) % TOTAL_DURATION;
        drawScene(ctx, W, H, timeRef.current);
        if (now - lastUiSync >= 120) {
          lastUiSync = now;
          setCurrentTime(timeRef.current);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, drawScene]);

  const jumpToTime = (sec: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_DURATION - 0.01, sec));
    timeRef.current = clamped;
    setCurrentTime(clamped);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScene(ctx, 960, 540, clamped);
    }
  };

  const jumpToChapter = (index: number) => {
    const safeIdx = ((index % CHAPTERS.length) + CHAPTERS.length) % CHAPTERS.length;
    let start = 0;
    for (let i = 0; i < safeIdx; i++) start += CHAPTERS[i].durationSec;
    triggerHaptic('tap');
    jumpToTime(start + 0.05);
    setIsPlaying(true);
  };

  const handleSaveVideo = () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      setRecordNote('Video export is not supported in this browser — watch live above anytime!');
      return;
    }

    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }

    try {
      triggerHaptic('confirm');
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        setRecording(false);
        recorderRef.current = null;
        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'AXIAR-Step-By-Step-Guide.webm';
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        setRecordNote('Saved AXIAR-Step-By-Step-Guide.webm to your downloads!');
      };

      jumpToTime(0);
      setIsPlaying(true);
      recorderRef.current = recorder;
      setRecording(true);
      setRecordNote('Recording interactive video guide... Click again anytime to finish & download.');
      recorder.start();

      // Auto-stop after 16 seconds if user doesn't stop manually
      window.setTimeout(() => {
        if (recorderRef.current === recorder && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 16000);
    } catch {
      setRecording(false);
      setRecordNote('Could not start video recording on this device.');
    }
  };

  const { chapter, chapterIndex } = getChapterAtTime(currentTime);

  return (
    <div className="rounded-2xl nomus-surface border overflow-hidden">
      {/* Header Strip */}
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Video size={16} className="text-[var(--accent)] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
              Interactive Step-by-Step Video Walkthrough
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              6 guided chapters · Instant playback · Zero storage bloat
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveVideo}
          className="axiar-press min-h-[34px] px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download size={13} className="text-[var(--accent)]" aria-hidden="true" />
          {recording ? 'Stop & Save (.webm)' : 'Download Video (.webm)'}
        </button>
      </div>

      {/* 16:9 Interactive Canvas Stage */}
      <div className="relative bg-[#090b10] aspect-video w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          onClick={() => {
            triggerHaptic('tap');
            setIsPlaying((p) => !p);
          }}
          className="w-full h-full block cursor-pointer"
          aria-label="AXIAR animated tutorial video walkthrough"
        />

        {!isPlaying && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              setIsPlaying(true);
            }}
            aria-label="Play walkthrough video"
            className="axiar-press absolute inset-0 m-auto w-16 h-16 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-2xl cursor-pointer"
          >
            <Play size={26} fill="currentColor" className="translate-x-[2px]" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Controls & Scrubber */}
      <div className="p-4 sm:p-5 space-y-4">
        {/* Timeline bar */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-9 shrink-0">
              {formatSec(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Tutorial video timeline"
              min={0}
              max={TOTAL_DURATION}
              step={0.1}
              value={Math.min(currentTime, TOTAL_DURATION)}
              onChange={(e) => jumpToTime(Number(e.target.value))}
              className="nomus-range flex-1 h-4"
            />
            <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] w-9 text-right shrink-0">
              {formatSec(TOTAL_DURATION)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => jumpToChapter(chapterIndex - 1)}
                aria-label="Previous chapter"
                className="axiar-press min-w-[36px] min-h-[36px] rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <SkipBack size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setIsPlaying((p) => !p);
                }}
                aria-label={isPlaying ? 'Pause guide video' : 'Play guide video'}
                className="axiar-press min-h-[36px] px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause size={14} fill="currentColor" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play size={14} fill="currentColor" aria-hidden="true" />
                    Play
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => jumpToChapter(chapterIndex + 1)}
                aria-label="Next chapter"
                className="axiar-press min-w-[36px] min-h-[36px] rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <SkipForward size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  jumpToTime(0);
                  setIsPlaying(true);
                }}
                aria-label="Restart walkthrough"
                className="axiar-press min-w-[36px] min-h-[36px] rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw size={14} aria-hidden="true" />
              </button>
            </div>

            <span className="font-mono-tabular text-[11px] text-[var(--accent)]">
              Chapter {chapter.number} of 06
            </span>
          </div>
        </div>

        {/* Live Step Caption */}
        <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5 space-y-1">
          <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
            {chapter.number}. {chapter.title}
          </p>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{chapter.caption}</p>
          <p className="text-[11px] text-[var(--accent)] pt-0.5">Tip: {chapter.tip}</p>
        </div>

        {recordNote && (
          <p role="status" className="text-xs text-[var(--accent)]">
            {recordNote}
          </p>
        )}

        {/* Chapter Jump Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {CHAPTERS.map((ch, idx) => {
            const active = idx === chapterIndex;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => jumpToChapter(idx)}
                className={`axiar-press text-left rounded-lg px-3 py-2 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)]/60 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span className="block font-mono-tabular text-[10px] text-[var(--accent)]">
                  {ch.number}
                </span>
                <span className="block text-[11px] font-medium truncate mt-0.5">
                  {ch.shortTitle}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
