import type { DiscordActivityPayload, FpsTarget, Track } from '../types/music';

const PUBLIC_AXIAR_URL = 'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app';

/**
 * Builds an enhanced official Discord Rich Presence Listening activity payload for AXIAR v7.0.
 * Returns null when playback is paused/stopped or Discord Rich Presence is disabled.
 */
export function buildDiscordListeningActivity(params: {
  enabled: boolean;
  track: Track | null;
  isPlaying: boolean;
  currentTimeSec: number;
  durationSec: number;
  fpsTarget?: FpsTarget;
  originUrl?: string;
  nowMs?: number;
}): DiscordActivityPayload | null {
  const {
    enabled,
    track,
    isPlaying,
    currentTimeSec,
    durationSec,
    fpsTarget = 60,
    originUrl = '',
    nowMs = Date.now(),
  } = params;
  if (!enabled || !track || !isPlaying) {
    return null;
  }

  const safeCurrent = Math.max(0, Number.isFinite(currentTimeSec) ? currentTimeSec : 0);
  const safeDuration = Math.max(
    1,
    Number.isFinite(durationSec) && durationSec > 0 ? durationSec : track.durationSec || 1
  );
  const startMs = Math.round(nowMs - safeCurrent * 1000);
  const endMs = Math.round(startMs + safeDuration * 1000);

  let largeImage = 'axiar_logo';
  if (track.coverUrl) {
    if (/^https?:\/\//i.test(track.coverUrl)) {
      largeImage = track.coverUrl;
    } else if (track.coverUrl.startsWith('/') && originUrl && /^https?:\/\//i.test(originUrl)) {
      largeImage = `${originUrl.replace(/\/+$/, '')}${track.coverUrl}`;
    }
  }

  const albumPart = track.album && track.album !== 'Single' ? ` · ${track.album}` : '';
  const sourceBadge =
    track.externalSource === 'spotify'
      ? 'Spotify Sync'
      : track.externalSource === 'youtube'
      ? 'YT Music'
      : 'AXIAR Studio';
  const listenUrl =
    originUrl && /^https?:\/\//i.test(originUrl) && !originUrl.includes('localhost')
      ? originUrl.replace(/\/+$/, '')
      : PUBLIC_AXIAR_URL;

  const listenAlongParams = new URLSearchParams({
    listenAlong: '1',
    title: track.title.slice(0, 80),
    artist: track.artist.slice(0, 60),
    t: String(Math.floor(safeCurrent)),
    ts: String(nowMs),
  });
  const playTrackParams = new URLSearchParams({
    playTitle: track.title.slice(0, 80),
    playArtist: track.artist.slice(0, 60),
  });

  return {
    type: 2, // Listening
    name: 'AXIAR',
    details: track.title.slice(0, 124),
    state: `by ${track.artist}${albumPart}`.slice(0, 126),
    timestamps: {
      start: startMs,
      end: endMs,
    },
    assets: {
      large_image: largeImage,
      large_text: `${track.album || track.title} · ${sourceBadge}`.slice(0, 128),
      small_image: 'axiar_logo',
      small_text: `AXIAR v7.0 · ${fpsTarget} FPS`,
    },
    buttons: [
      {
        label: 'Listen Along Live',
        url: `${listenUrl}/?${listenAlongParams.toString()}`.slice(0, 512),
      },
      {
        label: 'Play on AXIAR',
        url: `${listenUrl}/?${playTrackParams.toString()}`.slice(0, 512),
      },
    ],
  };
}
