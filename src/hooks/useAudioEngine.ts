import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  QualityTier,
  RepeatMode,
  SoundEnhancementSettings,
  SoundPresetId,
  SpotifySyncSummary,
  Track,
} from '../types/music';
import {
  incrementTrackPlayCount,
  resolveExternalTrackStream,
  resolveTrackAudioUrl,
} from '../services/trackService';
import {
  AxiarDspEngine,
  clampSoundSettings,
  clampVolume,
  DEFAULT_SOUND_SETTINGS,
  getPresetSettings,
  loadSoundSettings,
  saveSoundSettings,
} from '../utils/audioDsp';
import { getOfflineTrackBlobUrl } from '../utils/offlineStorage';
import { getNextTrackIndex, getPrevTrackIndex } from '../utils/playerState';
import { resolveApiUrl } from '../utils/apiBase';
import {
  installAndroidCommandDispatcher,
  syncAndroidNowPlaying,
  syncMediaSessionPositionState,
  type AndroidCommandEventDetail,
} from '../utils/androidBridge';

interface YTPlayerInstance {
  loadVideoById: (
    videoIdOrOpts: string | { videoId: string; startSeconds?: number }
  ) => void;
  cueVideoById: (
    videoIdOrOpts: string | { videoId: string; startSeconds?: number }
  ) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    elementId: string | HTMLElement,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
  };
}

export interface AxiarDesktopUpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'up-to-date' | 'error';
  currentVersion: string;
  currentBuildId: string;
  latestVersion: string | null;
  latestBuildId: string | null;
  progress: number;
  message: string;
}

export interface AxiarSpotifyCapturePayload {
  url: string;
  title: string;
  coverUrl: string;
  tracks: Track[];
  capturedAt: number;
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
    axiarDesktop?: {
      isElectron: boolean;
      platform: string;
      onMediaCommand: (
        cb: (cmd: 'toggle-play' | 'next' | 'prev' | 'toggle-like') => void
      ) => () => void;
      sendPlaybackState: (state: {
        isPlaying: boolean;
        title: string;
        artist: string;
        hasTrack: boolean;
        isLiked?: boolean;
      }) => void;
      sendThemeChange?: (theme: string) => void;
      onUpdateStatus?: (cb: (state: AxiarDesktopUpdateState) => void) => () => void;
      getUpdateState?: () => Promise<AxiarDesktopUpdateState>;
      checkForUpdates?: () => Promise<AxiarDesktopUpdateState>;
      applyUpdate?: () => Promise<{ ok: boolean; version?: string; error?: string }>;
      openExternalUrl?: (url: string) => Promise<boolean>;
      startDesktopGoogleAuth?: () => Promise<{
        ok?: boolean;
        state?: string;
        port?: number;
        loginUrl?: string;
        error?: string;
      }>;
      startInAppDesktopGoogleAuth?: () => Promise<{
        ok?: boolean;
        state?: string;
        port?: number;
        loginUrl?: string;
        error?: string;
      }>;
      pollDesktopGoogleAuth?: (state: string) => Promise<{
        status?: 'pending' | 'completed' | 'expired';
        idToken?: string | null;
        accessToken?: string | null;
      }>;
      openSpotifyConnect?: () => Promise<boolean>;
      clearSpotifySession?: () => Promise<boolean>;
      onSpotifyCaptured?: (cb: (payload: AxiarSpotifyCapturePayload) => void) => () => void;
      onSpotifyFullSync?: (cb: (summary: SpotifySyncSummary) => void) => () => void;
      showDesktopNotification?: (payload: {
        title: string;
        body: string;
        silent?: boolean;
      }) => Promise<boolean>;
      onDeepLink?: (cb: (rawUrl: string) => void) => () => void;
      getAppVersion?: () => Promise<{
        version: string;
        buildId: string;
        platform: string;
        osRelease: string;
      }>;
    };
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube playback requires a browser environment.'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      reject(new Error('YouTube Player API timed out while loading.'));
    }, 12000);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      prevReady?.();
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube Player API failed to initialize.'));
      }
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        reject(new Error('Unable to load YouTube audio player script.'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export interface AudioEngineState {
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackError: string | null;
  analyser: AnalyserNode | null;
  soundSettings: SoundEnhancementSettings;
  dspLiveActive: boolean;
  setSoundSettings: (next: SoundEnhancementSettings) => void;
  applySoundPreset: (presetId: Exclude<SoundPresetId, 'custom'>) => void;
  resetSoundSettings: () => void;
  playTrack: (track: Track, newQueue?: Track[]) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
}

export function useAudioEngine(
  initialTracks: Track[],
  qualityTier: QualityTier = 'high',
  highFreqProgress = false
): AudioEngineState {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dspRef = useRef<AxiarDspEngine | null>(null);
  const sourceConnectedRef = useRef(false);
  const loadTokenRef = useRef(0);

  // YouTube IFrame & Direct Stream stability refs
  const activeBackendRef = useRef<'html5' | 'youtube'>('html5');
  const [activeBackend, setActiveBackend] = useState<'html5' | 'youtube'>('html5');
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyPromiseRef = useRef<Promise<YTPlayerInstance> | null>(null);
  const ytHostElRef = useRef<HTMLDivElement | null>(null);
  const resolvedYtCacheRef = useRef<Map<string, string[]>>(new Map());
  const prefetchInFlightRef = useRef<Set<string>>(new Set());
  const seekLockUntilRef = useRef<number>(0);
  const trackStartedAtRef = useRef<number>(0);
  const lastGoodTimeRef = useRef<number>(0);
  const endedHandledTokenRef = useRef<number>(-1);
  const html5MidRecoveryCountRef = useRef<number>(0);
  const currentTrackRef = useRef<Track | null>(initialTracks[0] ?? null);
  const currentTimeRef = useRef<number>(0);
  const durationRef = useRef<number>(initialTracks[0]?.durationSec ?? 0);
  const lastPositionSyncMsRef = useRef<number>(0);
  const ytCandidateStateRef = useRef<{
    track: Track;
    token: number;
    ids: string[];
    index: number;
    autoPlay: boolean;
    fetchedBackup: boolean;
    retriedSameVideo: boolean;
  } | null>(null);

  const [queue, setQueue] = useState<Track[]>(initialTracks);
  const [queueIndex, setQueueIndex] = useState<number>(initialTracks.length > 0 ? 0 : -1);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(initialTracks[0] ?? null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(initialTracks[0]?.durationSec ?? 0);
  const [volume, setVolumeState] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('axiar_volume_v1'));
      return Number.isFinite(saved) && saved > 0 ? clampVolume(saved) : 0.85;
    } catch {
      return 0.85;
    }
  });
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [soundSettings, setSoundSettingsState] = useState<SoundEnhancementSettings>(() =>
    loadSoundSettings()
  );

  const queueRef = useRef(queue);
  const queueIndexRef = useRef(queueIndex);
  const repeatRef = useRef(repeat);
  const shuffleRef = useRef(shuffle);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const isPlayingRef = useRef(isPlaying);
  const soundSettingsRef = useRef(soundSettings);
  const qualityTierRef = useRef<QualityTier>(qualityTier);
  const nextTrackFnRef = useRef<() => Promise<void>>(async () => {});
  const playViaYouTubeFnRef = useRef<
    (track: Track, autoPlay: boolean, token: number, overrideVideoId?: string, startSec?: number) => Promise<void>
  >(async () => {});

  queueRef.current = queue;
  queueIndexRef.current = queueIndex;
  repeatRef.current = repeat;
  shuffleRef.current = shuffle;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  isPlayingRef.current = isPlaying;
  soundSettingsRef.current = soundSettings;
  qualityTierRef.current = qualityTier;
  currentTrackRef.current = currentTrack;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;

  const setSoundSettings = useCallback((next: SoundEnhancementSettings) => {
    const safe = clampSoundSettings(next);
    setSoundSettingsState(safe);
    saveSoundSettings(safe);
    dspRef.current?.applySettings(safe);
  }, []);

  const applySoundPreset = useCallback((presetId: Exclude<SoundPresetId, 'custom'>) => {
    const next = getPresetSettings(presetId);
    setSoundSettingsState(next);
    saveSoundSettings(next);
    dspRef.current?.applySettings(next);
  }, []);

  const resetSoundSettings = useCallback(() => {
    const next = clampSoundSettings(DEFAULT_SOUND_SETTINGS);
    setSoundSettingsState(next);
    saveSoundSettings(next);
    dspRef.current?.applySettings(next);
  }, []);

  const ensureAudioElement = useCallback(() => {
    if (!audioRef.current) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.volume = Math.min(1, volumeRef.current);
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const ensureWebAudioAnalyser = useCallback(() => {
    const audio = ensureAudioElement();
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx({ latencyHint: 'interactive' });
          const node = ctx.createAnalyser();
          node.fftSize = 256;
          node.smoothingTimeConstant = 0.72;
          const dsp = new AxiarDspEngine(ctx);
          dsp.setQualityTier(qualityTierRef.current, soundSettingsRef.current);
          dsp.setVolumeBoost(volumeRef.current > 1 ? volumeRef.current : 1.0);
          if (!sourceConnectedRef.current) {
            const src = ctx.createMediaElementSource(audio);
            src.connect(dsp.input);
            dsp.output.connect(node);
            node.connect(ctx.destination);
            sourceConnectedRef.current = true;
          }
          audioCtxRef.current = ctx;
          analyserRef.current = node;
          dspRef.current = dsp;
          setAnalyser(node);
        } catch {
          // Graceful fallback if AudioContext is restricted
        }
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
  }, [ensureAudioElement]);

  const ensureYouTubePlayer = useCallback(async (): Promise<YTPlayerInstance> => {
    if (ytPlayerRef.current) return ytPlayerRef.current;
    if (ytReadyPromiseRef.current) return ytReadyPromiseRef.current;

    ytReadyPromiseRef.current = (async () => {
      const YT = await loadYouTubeIframeApi();
      let host = ytHostElRef.current;
      if (!host) {
        host = document.createElement('div');
        host.id = 'axiar-yt-audio-host';
        host.setAttribute('aria-hidden', 'true');
        host.style.position = 'fixed';
        host.style.width = '200px';
        host.style.height = '200px';
        host.style.left = '-9999px';
        host.style.top = '-9999px';
        host.style.opacity = '0.001';
        host.style.pointerEvents = 'none';
        document.body.appendChild(host);
        ytHostElRef.current = host;
      }

      const mountDiv = document.createElement('div');
      host.innerHTML = '';
      host.appendChild(mountDiv);

      return await new Promise<YTPlayerInstance>((resolve, reject) => {
        const readyTimer = window.setTimeout(() => {
          reject(new Error('YouTube audio engine took too long to ready.'));
        }, 12000);

        const player = new YT.Player(mountDiv, {
          height: 200,
          width: 200,
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              window.clearTimeout(readyTimer);
              ytPlayerRef.current = ev.target;
              ev.target.setVolume(Math.round(volumeRef.current * 100));
              if (isMutedRef.current) ev.target.mute();
              resolve(ev.target);
            },
            onStateChange: (ev) => {
              if (activeBackendRef.current !== 'youtube') return;
              const st = ytCandidateStateRef.current;
              if (!st || st.token !== loadTokenRef.current) return;

              if (ev.data === YT.PlayerState.PLAYING) {
                setIsPlaying(true);
                setIsBuffering(false);
                setPlaybackError(null);
                const ytDur = ev.target.getDuration?.();
                if (Number.isFinite(ytDur) && ytDur > 0) {
                  setDuration(ytDur);
                }
              } else if (ev.data === YT.PlayerState.PAUSED) {
                setIsPlaying(false);
                setIsBuffering(false);
              } else if (ev.data === YT.PlayerState.BUFFERING) {
                setIsBuffering(true);
              } else if (ev.data === YT.PlayerState.ENDED) {
                // Ignore stale ENDED events from previous loads or duplicate fire for the same track load
                if (endedHandledTokenRef.current === loadTokenRef.current) return;
                if (Date.now() - trackStartedAtRef.current < 1800) return;
                endedHandledTokenRef.current = loadTokenRef.current;
                setIsPlaying(false);
                void nextTrackFnRef.current();
              }
            },
            onError: () => {
              if (activeBackendRef.current !== 'youtube') return;
              const st = ytCandidateStateRef.current;
              if (st && st.token === loadTokenRef.current) {
                // If song already played past 10s, NEVER jump to a different video from 0:00 (prevents mid-song restart & wrong-song switch!)
                const resumePos = Math.max(
                  lastGoodTimeRef.current,
                  ytPlayerRef.current?.getCurrentTime?.() || 0
                );
                if (resumePos > 10 && !st.retriedSameVideo) {
                  st.retriedSameVideo = true;
                  const sameId = st.ids[st.index];
                  if (sameId && ytPlayerRef.current) {
                    setIsBuffering(true);
                    setPlaybackError(null);
                    try {
                      ytPlayerRef.current.loadVideoById({
                        videoId: sameId,
                        startSeconds: Math.floor(resumePos),
                      });
                      if (st.autoPlay) ytPlayerRef.current.playVideo();
                      return;
                    } catch {
                      // Fall through to error display without switching to wrong song
                    }
                  }
                }
                if (resumePos > 10) {
                  setIsPlaying(false);
                  setIsBuffering(false);
                  setPlaybackError('Connection hiccupped mid-song. Press Play to resume right where you left off.');
                  return;
                }

                const nextIndex = st.index + 1;
                if (nextIndex < st.ids.length) {
                  st.index = nextIndex;
                  const nextId = st.ids[nextIndex];
                  setIsBuffering(true);
                  setPlaybackError(null);
                  try {
                    if (st.autoPlay) {
                      ytPlayerRef.current?.loadVideoById(nextId);
                      ytPlayerRef.current?.playVideo();
                    } else {
                      ytPlayerRef.current?.cueVideoById(nextId);
                    }
                    return;
                  } catch {
                    // Fall through to error handling
                  }
                } else if (!st.fetchedBackup) {
                  st.fetchedBackup = true;
                  setIsBuffering(true);
                  void resolveExternalTrackStream(
                    st.track.title,
                    st.track.artist,
                    st.track.durationSec
                  )
                    .then((res) => {
                      if (st.token !== loadTokenRef.current) return;
                      const fresh = res.videoIds.filter((id) => !st.ids.includes(id));
                      if (fresh.length > 0) {
                        st.ids.push(...fresh);
                        st.index += 1;
                        const nextId = st.ids[st.index];
                        resolvedYtCacheRef.current.set(st.track.id, [...st.ids]);
                        if (st.autoPlay) {
                          ytPlayerRef.current?.loadVideoById(nextId);
                          ytPlayerRef.current?.playVideo();
                        } else {
                          ytPlayerRef.current?.cueVideoById(nextId);
                        }
                      } else {
                        setIsPlaying(false);
                        setIsBuffering(false);
                        setPlaybackError('This song stream is restricted by YouTube. Try another version from Search.');
                      }
                    })
                    .catch(() => {
                      if (st.token !== loadTokenRef.current) return;
                      setIsPlaying(false);
                      setIsBuffering(false);
                      setPlaybackError('This song stream is restricted by YouTube. Try another version from Search.');
                    });
                  return;
                }
              }
              setIsPlaying(false);
              setIsBuffering(false);
              setPlaybackError('This YouTube stream cannot be embedded. Try another version from Search.');
            },
          },
        });
        void player;
      });
    })().catch((err) => {
      ytReadyPromiseRef.current = null;
      throw err;
    });

    return ytReadyPromiseRef.current;
  }, []);

  const updateMediaSession = useCallback((track: Track) => {
    if (!('mediaSession' in navigator)) return;
    try {
      const art = track.coverUrl || '/pwa-512x512.png';
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || 'AXIAR',
        artwork: [
          { src: art, sizes: '96x96', type: 'image/png' },
          { src: art, sizes: '192x192', type: 'image/png' },
          { src: art, sizes: '512x512', type: 'image/png' },
        ],
      });
    } catch {
      // Ignore MediaSession metadata errors on older browsers
    }
  }, []);

  const playViaYouTubeEngine = useCallback(
    async (
      track: Track,
      autoPlay: boolean,
      token: number,
      overrideVideoId?: string,
      startSeconds = 0
    ) => {
      const audio = ensureAudioElement();
      audio.pause();
      activeBackendRef.current = 'youtube';
      setActiveBackend('youtube');

      let candidateIds: string[] = [];
      let fetchedBackup = false;
      if (overrideVideoId) {
        candidateIds = [overrideVideoId];
      } else if (track.youtubeVideoId) {
        candidateIds = [track.youtubeVideoId];
      } else {
        const cachedIds = resolvedYtCacheRef.current.get(track.id);
        if (cachedIds && cachedIds.length > 0) {
          candidateIds = [...cachedIds];
          fetchedBackup = true;
        } else {
          const resolved = await resolveExternalTrackStream(
            track.title,
            track.artist,
            track.durationSec
          );
          if (token !== loadTokenRef.current) return;
          candidateIds = resolved.videoIds.length > 0 ? [...resolved.videoIds] : [resolved.videoId];
          resolvedYtCacheRef.current.set(track.id, [...candidateIds]);
          fetchedBackup = true;
        }
      }

      const videoId = candidateIds[0];
      ytCandidateStateRef.current = {
        track,
        token,
        ids: candidateIds,
        index: 0,
        autoPlay,
        fetchedBackup,
        retriedSameVideo: false,
      };

      const yt = await ensureYouTubePlayer();
      if (token !== loadTokenRef.current) return;

      yt.setVolume(Math.min(100, Math.round(volumeRef.current * 100)));
      if (isMutedRef.current) yt.mute();
      else yt.unMute();

      const startSec = Number.isFinite(startSeconds) && startSeconds > 1 ? Math.floor(startSeconds) : 0;
      if (autoPlay) {
        if (startSec > 0) {
          yt.loadVideoById({ videoId, startSeconds: startSec });
        } else {
          yt.loadVideoById(videoId);
        }
        yt.playVideo();
      } else {
        if (startSec > 0) {
          yt.cueVideoById({ videoId, startSeconds: startSec });
        } else {
          yt.cueVideoById(videoId);
        }
        setIsPlaying(false);
      }
      updateMediaSession(track);
    },
    [ensureAudioElement, ensureYouTubePlayer, updateMediaSession]
  );

  playViaYouTubeFnRef.current = playViaYouTubeEngine;

  const buildDirectStreamUrl = useCallback((track: Track): string => {
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist || '',
    });
    if (track.youtubeVideoId) params.set('videoId', track.youtubeVideoId);
    if (track.durationSec > 0) params.set('durationSec', String(Math.round(track.durationSec)));
    return resolveApiUrl(`/api/audio/stream?${params.toString()}`);
  }, []);

  const loadAndPlay = useCallback(
    async (track: Track, autoPlay: boolean) => {
      const token = ++loadTokenRef.current;
      trackStartedAtRef.current = Date.now();
      lastGoodTimeRef.current = 0;
      html5MidRecoveryCountRef.current = 0;
      endedHandledTokenRef.current = -1;
      const audio = ensureAudioElement();
      setPlaybackError(null);
      setIsBuffering(true);
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSec || 0);

      // Pause YouTube player cleanly before starting a new track so stale YT events never collide
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // Ignore YT pause errors
        }
      }

      try {
        // 1. Always check locally downloaded IndexedDB audio FIRST (100% offline + live 48kHz Dolby/8D DSP)
        const offlineBlobUrl = await getOfflineTrackBlobUrl(track.id);
        if (token !== loadTokenRef.current) return;

        // 2. For ALL global/Spotify/Search tracks, route through same-origin /api/audio/stream FIRST
        //    so Dolby Atmos, 8D Audio, 3D Spatial, 10-Band EQ & 145% Limiter work LIVE on every single song!
        if (!offlineBlobUrl && track.audioType === 'youtube') {
          const directUrl = buildDirectStreamUrl(track);
          activeBackendRef.current = 'html5';
          setActiveBackend('html5');
          audio.pause();
          audio.crossOrigin = 'anonymous';
          audio.src = directUrl;
          audio.load();

          if (autoPlay) {
            ensureWebAudioAnalyser();
            try {
              await new Promise<void>((resolve, reject) => {
                let settled = false;
                const finish = (err?: unknown) => {
                  if (settled) return;
                  settled = true;
                  window.clearTimeout(timer);
                  audio.removeEventListener('canplay', onReady);
                  audio.removeEventListener('error', onFail);
                  if (err) reject(err);
                  else resolve();
                };
                const onReady = () => finish();
                const onFail = () => finish(new Error('Direct stream unavailable'));
                const timer = window.setTimeout(() => finish(new Error('Direct stream timeout')), 7500);
                audio.addEventListener('canplay', onReady, { once: true });
                audio.addEventListener('error', onFail, { once: true });
              });

              if (token !== loadTokenRef.current) return;
              // Reject accidental short previews (<45s) when track is full length -> use YouTube IFrame full song
              if (
                Number.isFinite(audio.duration) &&
                audio.duration > 0 &&
                audio.duration < 45 &&
                (track.durationSec || 120) > 85
              ) {
                throw new Error('Preview duration mismatch');
              }

              await audio.play();
              if (token !== loadTokenRef.current) return;
              setIsPlaying(true);
              setIsBuffering(false);
              updateMediaSession(track);
              void incrementTrackPlayCount(track);
              return;
            } catch {
              if (token !== loadTokenRef.current) return;
              // Seamless automatic fallback to YouTube IFrame full song if direct audio proxy is unavailable
              audio.pause();
              audio.removeAttribute('src');
              await playViaYouTubeEngine(track, true, token);
              return;
            }
          } else {
            setIsPlaying(false);
            updateMediaSession(track);
            return;
          }
        }

        activeBackendRef.current = 'html5';
        setActiveBackend('html5');
        let srcUrl = offlineBlobUrl || '';
        if (!srcUrl) {
          try {
            srcUrl = await resolveTrackAudioUrl(track);
          } catch (resolveErr) {
            if (token !== loadTokenRef.current) return;
            if (track.audioType === 'chunks' || track.audioType === 'url') {
              try {
                await playViaYouTubeEngine(track, autoPlay, token);
                return;
              } catch {
                throw resolveErr;
              }
            }
            throw resolveErr;
          }
        }

        if (token !== loadTokenRef.current) return;
        if (!srcUrl) {
          throw new Error('Audio stream URL is missing for this track.');
        }

        const isExternalHttp =
          /^https?:\/\//i.test(srcUrl) && !srcUrl.startsWith(window.location.origin);

        audio.pause();
        audio.crossOrigin = isExternalHttp ? null : 'anonymous';
        audio.src = srcUrl;
        audio.load();

        if (autoPlay) {
          if (!isExternalHttp) {
            ensureWebAudioAnalyser();
          }
          try {
            await audio.play();
          } catch (playErr) {
            if (token !== loadTokenRef.current) return;
            const errMsg = playErr instanceof Error ? playErr.message : String(playErr ?? '');
            if (
              /supported source|NotSupportedError|MEDIA_ERR/i.test(errMsg) &&
              track.audioType !== 'builtin' &&
              track.audioType !== 'local'
            ) {
              try {
                await playViaYouTubeEngine(track, true, token);
                return;
              } catch {
                throw new Error(
                  'This track source could not be decoded. Re-upload an MP3/WAV/M4A file in Upload Studio for instant streaming.'
                );
              }
            }
            throw playErr;
          }
          if (token !== loadTokenRef.current) return;
          setIsPlaying(true);
          void incrementTrackPlayCount(track);
        } else {
          setIsPlaying(false);
        }

        updateMediaSession(track);
      } catch (err) {
        if (token !== loadTokenRef.current) return;
        setIsPlaying(false);
        const rawMsg = err instanceof Error ? err.message : '';
        if (/supported source/i.test(rawMsg)) {
          setPlaybackError(
            'Audio source format not supported by this browser. Try re-uploading as MP3, WAV, or M4A.'
          );
        } else {
          setPlaybackError(
            rawMsg || 'Unable to stream this track. Check your connection or audio source.'
          );
        }
      } finally {
        if (token === loadTokenRef.current) {
          setIsBuffering(false);
        }
      }
    },
    [
      buildDirectStreamUrl,
      ensureAudioElement,
      ensureWebAudioAnalyser,
      playViaYouTubeEngine,
      updateMediaSession,
    ]
  );

  const playTrack = useCallback(
    async (track: Track, newQueue?: Track[]) => {
      if (newQueue && newQueue.length > 0) {
        const idx = newQueue.findIndex((t) => t.id === track.id);
        setQueue(newQueue);
        setQueueIndex(idx >= 0 ? idx : 0);
      } else {
        const existingIdx = queueRef.current.findIndex((t) => t.id === track.id);
        if (existingIdx >= 0) {
          setQueueIndex(existingIdx);
        } else {
          const updated = [track, ...queueRef.current];
          setQueue(updated);
          setQueueIndex(0);
        }
      }
      await loadAndPlay(track, true);
    },
    [loadAndPlay]
  );

  const nextTrack = useCallback(async () => {
    const q = queueRef.current;
    if (q.length === 0) return;
    const nextIdx = getNextTrackIndex(
      queueIndexRef.current,
      q.length,
      repeatRef.current,
      shuffleRef.current
    );
    if (nextIdx < 0) {
      setIsPlaying(false);
      return;
    }
    setQueueIndex(nextIdx);
    await loadAndPlay(q[nextIdx], true);
  }, [loadAndPlay]);

  nextTrackFnRef.current = nextTrack;

  const prevTrack = useCallback(async () => {
    const q = queueRef.current;
    if (q.length === 0) return;
    const curSec =
      activeBackendRef.current === 'youtube'
        ? ytPlayerRef.current?.getCurrentTime?.() || 0
        : ensureAudioElement().currentTime;

    const res = getPrevTrackIndex(queueIndexRef.current, q.length, curSec, repeatRef.current);
    if (res.restartCurrent) {
      if (activeBackendRef.current === 'youtube') {
        ytPlayerRef.current?.seekTo(0, true);
      } else {
        ensureAudioElement().currentTime = 0;
      }
      setCurrentTime(0);
      return;
    }
    if (res.index >= 0) {
      setQueueIndex(res.index);
      await loadAndPlay(q[res.index], true);
    }
  }, [ensureAudioElement, loadAndPlay]);

  const togglePlayPause = useCallback(async () => {
    if (!currentTrack) {
      if (queueRef.current.length > 0) {
        await playTrack(queueRef.current[0], queueRef.current);
      }
      return;
    }

    // Only use YouTube controls when YouTube is the ACTUAL active backend (prevents restarting HTML5 /api/audio/stream tracks from 0:00!)
    if (activeBackendRef.current === 'youtube') {
      if (!ytPlayerRef.current || ytCandidateStateRef.current?.track.id !== currentTrack.id) {
        await loadAndPlay(currentTrack, true);
        return;
      }
      if (isPlayingRef.current) {
        ytPlayerRef.current.pauseVideo();
        setIsPlaying(false);
      } else {
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
      }
      return;
    }

    const audio = ensureAudioElement();
    if (!audio.src) {
      await loadAndPlay(currentTrack, true);
      return;
    }
    if (audio.paused) {
      ensureWebAudioAnalyser();
      try {
        await audio.play();
        setIsPlaying(true);
        setPlaybackError(null);
      } catch (err) {
        setPlaybackError(err instanceof Error ? err.message : 'Playback blocked by browser.');
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentTrack, ensureAudioElement, ensureWebAudioAnalyser, loadAndPlay, playTrack]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (activeBackendRef.current === 'youtube' && ytPlayerRef.current) {
        const ytDur = ytPlayerRef.current.getDuration?.() || duration || 1;
        const clamped = Math.max(0, Math.min(seconds, ytDur));
        // Lock out polling overwrite briefly so thumb stays glued at target timestamp while YouTube jumps cleanly
        seekLockUntilRef.current = performance.now() + 950;
        setCurrentTime(clamped);
        try {
          ytPlayerRef.current.seekTo(clamped, true);
          if (isPlayingRef.current) {
            ytPlayerRef.current.playVideo();
          }
        } catch {
          // Ignore transient YT API errors
        }
        return;
      }
      const audio = ensureAudioElement();
      const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      const clamped = Math.max(0, Math.min(seconds, maxDur));
      seekLockUntilRef.current = performance.now() + 260;
      setCurrentTime(clamped);
      if (audio.src) {
        try {
          audio.currentTime = clamped;
        } catch {
          // Ignore seek errors before metadata is ready
        }
      }
    },
    [duration, ensureAudioElement]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = clampVolume(vol);
      setVolumeState(clamped);
      setIsMuted(clamped === 0);
      try {
        window.localStorage.setItem('axiar_volume_v1', String(clamped));
      } catch {
        // Ignore storage quota errors
      }
      const audio = ensureAudioElement();
      // Native HTMLAudio caps at 1.0; above 1.0 -> 1.45 routes cleanly through the DSP soft-clip limiter!
      audio.volume = Math.min(1, clamped);
      audio.muted = clamped === 0;
      if (clamped > 1 && activeBackendRef.current === 'html5') {
        ensureWebAudioAnalyser();
      }
      dspRef.current?.setVolumeBoost(clamped > 1 ? clamped : 1.0);
      if (ytPlayerRef.current) {
        ytPlayerRef.current.setVolume(Math.min(100, Math.round(clamped * 100)));
        if (clamped === 0) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      }
    },
    [ensureAudioElement, ensureWebAudioAnalyser]
  );

  const toggleMute = useCallback(() => {
    const audio = ensureAudioElement();
    setIsMuted((prev) => {
      const next = !prev;
      audio.muted = next;
      if (ytPlayerRef.current) {
        if (next) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      }
      return next;
    });
  }, [ensureAudioElement]);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const addToQueue = useCallback((track: Track) => {
    setQueue((prev) => {
      if (prev.some((t) => t.id === track.id)) return prev;
      return [...prev, track];
    });
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = prev.filter((_, idx) => idx !== index);
      if (index < queueIndexRef.current) {
        setQueueIndex((qi) => Math.max(0, qi - 1));
      } else if (index === queueIndexRef.current) {
        setQueueIndex((qi) => Math.min(qi, Math.max(0, next.length - 1)));
      }
      return next;
    });
  }, []);

  const clearQueue = useCallback(() => {
    setQueue((prev) => {
      const active = prev[queueIndexRef.current];
      return active ? [active] : [];
    });
    setQueueIndex(0);
  }, []);

  // Background pre-resolution of the NEXT 2 tracks in queue so Next/Skip has near-0ms latency!
  useEffect(() => {
    if (!currentTrack || queue.length <= 1) return;
    const timer = window.setTimeout(() => {
      const candidates: Track[] = [];
      for (let offset = 1; offset <= 2; offset++) {
        const idx = (queueIndex + offset) % queue.length;
        const t = queue[idx];
        if (t && t.id !== currentTrack.id) candidates.push(t);
      }

      for (const nextT of candidates) {
        if (
          nextT.audioType === 'youtube' &&
          !nextT.youtubeVideoId &&
          !resolvedYtCacheRef.current.has(nextT.id) &&
          !prefetchInFlightRef.current.has(nextT.id)
        ) {
          prefetchInFlightRef.current.add(nextT.id);
          // Warm YouTube IFrame API early if not yet ready
          void loadYouTubeIframeApi().catch(() => {});
          void resolveExternalTrackStream(nextT.title, nextT.artist, nextT.durationSec)
            .then((res) => {
              const ids = res.videoIds.length > 0 ? [...res.videoIds] : [res.videoId];
              if (ids.length > 0) {
                resolvedYtCacheRef.current.set(nextT.id, ids);
              }
            })
            .catch(() => {
              // Silent background pre-warm
            })
            .finally(() => {
              prefetchInFlightRef.current.delete(nextT.id);
            });
        }
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [currentTrack, queue, queueIndex]);

  // Low-latency progress sync with seek-lock guard (prevents thumb snap-back while seeking!)
  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = highFreqProgress ? 75 : 150;
    const id = window.setInterval(() => {
      if (performance.now() < seekLockUntilRef.current) return;
      if (activeBackendRef.current === 'youtube' && ytPlayerRef.current) {
        try {
          const t = ytPlayerRef.current.getCurrentTime?.() || 0;
          const d = ytPlayerRef.current.getDuration?.() || 0;
          if (Number.isFinite(t)) {
            if (t > 0) lastGoodTimeRef.current = t;
            setCurrentTime(t);
          }
          if (Number.isFinite(d) && d > 0) setDuration(d);
        } catch {
          // Ignore transient YT API read errors
        }
      } else if (audioRef.current && !audioRef.current.paused) {
        const t = audioRef.current.currentTime || 0;
        if (t > 0) lastGoodTimeRef.current = t;
        setCurrentTime(t);
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isPlaying, highFreqProgress]);

  // Attach native HTMLAudioElement listeners once (with premature-EOF & mid-song recovery!)
  useEffect(() => {
    const audio = ensureAudioElement();

    const onTimeUpdate = () => {
      if (activeBackendRef.current === 'html5' && audio.paused) {
        setCurrentTime(audio.currentTime || 0);
      }
    };
    const onLoadedMetadata = () => {
      if (activeBackendRef.current === 'html5' && Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      if (activeBackendRef.current !== 'html5') return;
      if (endedHandledTokenRef.current === loadTokenRef.current) return;
      if (Date.now() - trackStartedAtRef.current < 1500) return;

      const trk = currentTrackRef.current;
      const expectedDur = Math.max(durationRef.current || 0, trk?.durationSec || 0);
      const pos = audio.currentTime || lastGoodTimeRef.current || 0;

      // Guard against premature upstream TCP EOF cutting off a song mid-way and skipping to next track!
      if (
        trk &&
        trk.audioType === 'youtube' &&
        expectedDur >= 65 &&
        pos > 4 &&
        pos < expectedDur - 20 &&
        html5MidRecoveryCountRef.current < 1
      ) {
        html5MidRecoveryCountRef.current += 1;
        setIsBuffering(true);
        void playViaYouTubeFnRef.current(trk, true, loadTokenRef.current, undefined, pos).catch(() => {
          endedHandledTokenRef.current = loadTokenRef.current;
          void nextTrackFnRef.current();
        });
        return;
      }

      endedHandledTokenRef.current = loadTokenRef.current;
      void nextTrackFnRef.current();
    };
    const onPlay = () => {
      if (activeBackendRef.current === 'html5') {
        setIsPlaying(true);
        setIsBuffering(false);
      }
    };
    const onPause = () => {
      if (activeBackendRef.current === 'html5') setIsPlaying(false);
    };
    const onError = () => {
      if (activeBackendRef.current !== 'html5' || !audio.src) return;
      const trk = currentTrackRef.current;
      const pos = Math.max(audio.currentTime || 0, lastGoodTimeRef.current || 0);
      // If a direct global stream drops mid-song (> 5s), seamlessly continue from exact timestamp instead of restarting!
      if (trk && trk.audioType === 'youtube' && pos > 5 && html5MidRecoveryCountRef.current < 1) {
        html5MidRecoveryCountRef.current += 1;
        setIsBuffering(true);
        setPlaybackError(null);
        void playViaYouTubeFnRef.current(trk, true, loadTokenRef.current, undefined, pos).catch(() => {
          setIsPlaying(false);
          setIsBuffering(false);
          setPlaybackError('Audio stream interrupted. Press Play to continue.');
        });
        return;
      }
      // During initial load of /api/audio/stream, loadAndPlay's catch handles fallback to YouTube IFrame cleanly
      if (Date.now() - trackStartedAtRef.current < 8000 && trk?.audioType === 'youtube') {
        return;
      }
      setIsPlaying(false);
      setIsBuffering(false);
      setPlaybackError(
        'Audio stream could not be decoded on this device. Try another track or re-upload as MP3/WAV.'
      );
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('error', onError);
    };
  }, [ensureAudioElement]);

  // Cleanup hidden YouTube host on unmount
  useEffect(() => {
    return () => {
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      if (ytHostElRef.current && ytHostElRef.current.parentNode) {
        ytHostElRef.current.parentNode.removeChild(ytHostElRef.current);
      }
    };
  }, []);

  // Wire OS MediaSession hardware controls ONCE (never re-register 13x/sec on currentTime!)
  useEffect(() => {
    installAndroidCommandDispatcher();
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        if (!isPlayingRef.current) void togglePlayPause();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (isPlayingRef.current) void togglePlayPause();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => void nextTrack());
      navigator.mediaSession.setActionHandler('previoustrack', () => void prevTrack());
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const offset = typeof details.seekOffset === 'number' && details.seekOffset > 0 ? details.seekOffset : 10;
        const base =
          activeBackendRef.current === 'youtube'
            ? ytPlayerRef.current?.getCurrentTime?.() || currentTimeRef.current
            : audioRef.current?.currentTime || currentTimeRef.current;
        seekTo(Math.max(0, base - offset));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const offset = typeof details.seekOffset === 'number' && details.seekOffset > 0 ? details.seekOffset : 10;
        const base =
          activeBackendRef.current === 'youtube'
            ? ytPlayerRef.current?.getCurrentTime?.() || currentTimeRef.current
            : audioRef.current?.currentTime || currentTimeRef.current;
        seekTo(base + offset);
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          seekTo(details.seekTime);
        }
      });
    } catch {
      // Some browsers restrict specific action handlers
    }
  }, [nextTrack, prevTrack, seekTo, togglePlayPause]);

  // Sync Electron Windows Taskbar ONLY when track metadata or play/pause state changes (eliminates 13x/sec IPC spam!)
  useEffect(() => {
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      } catch {
        // Ignore
      }
    }
    window.axiarDesktop?.sendPlaybackState({
      isPlaying,
      title: currentTrack?.title || '',
      artist: currentTrack?.artist || '',
      hasTrack: Boolean(currentTrack),
    });
  }, [currentTrack?.id, currentTrack?.title, currentTrack?.artist, isPlaying]);

  // Throttled (1s) OS MediaSession & Android Now Playing position sync
  useEffect(() => {
    const now = performance.now();
    if (isPlaying && now - lastPositionSyncMsRef.current < 950) return;
    lastPositionSyncMsRef.current = now;

    const safeDur = duration || currentTrack?.durationSec || 0;
    syncMediaSessionPositionState(safeDur, currentTime, isPlaying);

    if (currentTrack) {
      syncAndroidNowPlaying({
        id: currentTrack.id,
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'AXIAR',
        coverUrl: currentTrack.coverUrl || '',
        isPlaying,
        isBuffering,
        positionSec: currentTime,
        durationSec: safeDur,
        isLiked: false,
      });
    }
  }, [currentTrack, currentTime, duration, isBuffering, isPlaying]);

  // Listen for Electron Windows Taskbar Hover buttons & Media Keys
  useEffect(() => {
    const desktop = window.axiarDesktop;
    if (!desktop?.onMediaCommand) return;
    return desktop.onMediaCommand((cmd) => {
      if (cmd === 'toggle-play') void togglePlayPause();
      else if (cmd === 'next') void nextTrack();
      else if (cmd === 'prev') void prevTrack();
    });
  }, [nextTrack, prevTrack, togglePlayPause]);

  // Listen for Android Auto / Bluetooth Steering-Wheel / Notification commands from native Android shell
  useEffect(() => {
    const onAndroidCommand = (event: Event) => {
      const detail = (event as CustomEvent<AndroidCommandEventDetail>).detail;
      if (!detail) return;
      if (detail.type === 'toggle-play') {
        void togglePlayPause();
      } else if (detail.type === 'play') {
        if (!isPlayingRef.current) void togglePlayPause();
      } else if (detail.type === 'pause') {
        if (isPlayingRef.current) void togglePlayPause();
      } else if (detail.type === 'next') {
        void nextTrack();
      } else if (detail.type === 'prev') {
        void prevTrack();
      } else if (detail.type === 'seek-by') {
        const base =
          activeBackendRef.current === 'youtube'
            ? ytPlayerRef.current?.getCurrentTime?.() || currentTimeRef.current
            : audioRef.current?.currentTime || currentTimeRef.current;
        seekTo(Math.max(0, base + detail.deltaSec));
      } else if (detail.type === 'seek-to') {
        seekTo(detail.positionSec);
      }
    };
    window.addEventListener('axiar-android-command', onAndroidCommand);
    return () => window.removeEventListener('axiar-android-command', onAndroidCommand);
  }, [nextTrack, prevTrack, seekTo, togglePlayPause]);

  // Keep active DSP node parameters & Quality Tier synced whenever settings update
  useEffect(() => {
    dspRef.current?.setQualityTier(qualityTier, soundSettings);
  }, [qualityTier, soundSettings]);

  const dspLiveActive = Boolean(
    analyser &&
      currentTrack &&
      activeBackend === 'html5' &&
      soundSettings.enabled &&
      isPlaying
  );

  return {
    currentTrack,
    queue,
    queueIndex,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    playbackError,
    analyser,
    soundSettings,
    dspLiveActive,
    setSoundSettings,
    applySoundPreset,
    resetSoundSettings,
    playTrack,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    addToQueue,
    removeFromQueue,
    clearQueue,
  };
}
