import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AudioWaveform,
  Car,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sun,
  SunDim,
  WifiOff,
  X,
} from 'lucide-react';
import type { Track } from '../types/music';
import {
  detectAndroidEnvironment,
  parseVoicePlayCommand,
  useScreenWakeLock,
} from '../utils/androidBridge';
import { triggerHaptic } from '../utils/haptics';
import { formatTime } from '../utils/playerState';
import { PrecisionScrubBar } from './PrecisionScrubBar';
import { TrackCover } from './TrackCover';

export interface CarDrivingMix {
  id: string;
  title: string;
  subtitle: string;
  tracks: Track[];
}

interface CarModeOverlayProps {
  open: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  isLiked: boolean;
  isOnline: boolean;
  wakeLockEnabled: boolean;
  soundLabel: string;
  soundActive: boolean;
  likedTracks: Track[];
  offlineTracks: Track[];
  queue: Track[];
  drivingMixes: CarDrivingMix[];
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onToggleLike: (track: Track) => void;
  onPlayTrack: (track: Track, newQueue?: Track[]) => void;
  onToggleWakeLock: (enabled: boolean) => void;
  onVoiceQuery: (query: string) => Promise<string | null>;
  onOpenSoundEnhancer?: () => void;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const CarModeOverlay: React.FC<CarModeOverlayProps> = ({
  open,
  currentTrack,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  isLiked,
  isOnline,
  wakeLockEnabled,
  soundLabel,
  soundActive,
  likedTracks,
  offlineTracks,
  queue,
  drivingMixes,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onToggleLike,
  onPlayTrack,
  onToggleWakeLock,
  onVoiceQuery,
  onOpenSoundEnhancer,
}) => {
  const [activeTab, setActiveTab] = useState<'drive' | 'mixes' | 'queue'>('drive');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const wakeLockActive = useScreenWakeLock(open && wakeLockEnabled);
  const env = detectAndroidEnvironment();

  useEffect(() => {
    if (!open) return;
    const updateClock = () => {
      setClockText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    };
    updateClock();
    const id = window.setInterval(updateClock, 20_000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
    };
  }, []);

  const handleVoiceAction = useCallback(async () => {
    triggerHaptic('confirm');
    if (voiceListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setVoiceListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceFeedback('Voice mic unavailable on this browser. Use Android Chrome or AXIAR APK.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = navigator.language || 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;
      setVoiceListening(true);
      setVoiceFeedback('Listening... Say "Play Kesariya" or "Next song"');

      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        setVoiceListening(false);
        const cmd = parseVoicePlayCommand(transcript);
        if (!cmd) {
          setVoiceFeedback('Did not catch that. Tap Voice to try again.');
          return;
        }
        if (cmd.action === 'pause') {
          if (isPlaying) onTogglePlay();
          setVoiceFeedback('Paused playback');
          return;
        }
        if (cmd.action === 'resume') {
          if (!isPlaying) onTogglePlay();
          setVoiceFeedback('Resumed playback');
          return;
        }
        if (cmd.action === 'next') {
          onNext();
          setVoiceFeedback('Skipped to next track');
          return;
        }
        if (cmd.action === 'prev') {
          onPrev();
          setVoiceFeedback('Playing previous track');
          return;
        }
        if (cmd.action === 'like' && currentTrack) {
          onToggleLike(currentTrack);
          setVoiceFeedback(`Updated favorite: ${currentTrack.title}`);
          return;
        }
        if (cmd.action === 'seek-forward') {
          onSeek(currentTime + cmd.seconds);
          setVoiceFeedback(`Skipped forward ${cmd.seconds}s`);
          return;
        }
        if (cmd.action === 'seek-backward') {
          onSeek(Math.max(0, currentTime - cmd.seconds));
          setVoiceFeedback(`Rewound ${cmd.seconds}s`);
          return;
        }
        if (cmd.action === 'play') {
          setVoiceFeedback(`Searching "${cmd.query}"...`);
          void onVoiceQuery(cmd.query).then((matchedTitle) => {
            if (matchedTitle) {
              setVoiceFeedback(`Playing: ${matchedTitle}`);
            } else {
              setVoiceFeedback(`No match found for "${cmd.query}"`);
            }
          });
        }
      };

      rec.onerror = () => {
        setVoiceListening(false);
        setVoiceFeedback('Voice recognition cancelled. Tap Voice to retry.');
      };

      rec.onend = () => {
        setVoiceListening(false);
      };

      rec.start();
    } catch {
      setVoiceListening(false);
      setVoiceFeedback('Microphone permission required for hands-free voice search.');
    }
  }, [
    currentTime,
    currentTrack,
    isPlaying,
    onNext,
    onPrev,
    onSeek,
    onToggleLike,
    onTogglePlay,
    onVoiceQuery,
    voiceListening,
  ]);

  const safeDuration = Math.max(1, duration || currentTrack?.durationSec || 1);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="axiar-car-mode"
          role="dialog"
          aria-modal="true"
          aria-label="AXIAR Android Auto Car Mode"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="fixed inset-0 z-[70] bg-[#060609] text-white flex flex-col overflow-hidden select-none"
        >
          {/* Top Car Head-Unit Bar */}
          <header className="h-16 sm:h-18 px-4 sm:px-6 flex items-center justify-between gap-3 border-b border-white/12 bg-black/90 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0">
                <Car size={22} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-base font-bold tracking-[0.2em] uppercase truncate">
                  AXIAR AUTO
                </p>
                <p className="text-xs text-white/65 font-mono-tabular truncate">
                  {clockText}
                  {env.isAndroidAutoConnected ? ' · Head Unit Synced' : ' · Car Mode'}
                  {!isOnline ? ' · Offline' : ''}
                </p>
              </div>
            </div>

            {/* Oversized Mode Tabs */}
            <div className="flex items-center gap-1.5 bg-white/8 p-1 rounded-2xl border border-white/12">
              {(
                [
                  { id: 'drive', label: 'Now Playing' },
                  { id: 'mixes', label: 'Mixes' },
                  { id: 'queue', label: `Up Next (${queue.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setActiveTab(tab.id);
                  }}
                  className={`min-h-[44px] px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  onToggleWakeLock(!wakeLockEnabled);
                }}
                aria-label={wakeLockEnabled ? 'Disable keep screen awake' : 'Enable keep screen awake'}
                aria-pressed={wakeLockEnabled}
                title={wakeLockActive ? 'Screen Awake Active' : 'Keep Screen Awake While Driving'}
                className={`min-w-[46px] min-h-[46px] px-3 rounded-xl border flex items-center gap-2 text-xs font-semibold cursor-pointer transition-colors ${
                  wakeLockEnabled
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                    : 'border-white/15 bg-white/8 text-white/70'
                }`}
              >
                {wakeLockEnabled ? <Sun size={18} aria-hidden="true" /> : <SunDim size={18} aria-hidden="true" />}
                <span className="hidden md:inline">{wakeLockEnabled ? 'Awake' : 'Sleep OK'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  onClose();
                }}
                aria-label="Exit Car Mode"
                className="min-w-[48px] min-h-[48px] px-3.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-white flex items-center gap-1.5 text-sm font-semibold cursor-pointer"
              >
                <X size={20} aria-hidden="true" />
                <span className="hidden sm:inline">Exit</span>
              </button>
            </div>
          </header>

          {/* Voice Feedback Banner (only when active/present) */}
          {(voiceFeedback || !isOnline) && (
            <div className="px-4 sm:px-6 py-2.5 bg-white/6 border-b border-white/10 flex items-center justify-between gap-3 text-sm shrink-0">
              <span className="text-white/90 font-medium truncate">
                {voiceFeedback || 'Offline Mode — downloaded songs play uninterrupted.'}
              </span>
              {!isOnline && (
                <span className="inline-flex items-center gap-1.5 text-xs text-amber-300 font-semibold shrink-0">
                  <WifiOff size={14} aria-hidden="true" />
                  Offline Ready
                </span>
              )}
            </div>
          )}

          {/* Main Dashboard Stage */}
          <main className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
            {activeTab === 'drive' && (
              <div className="h-full max-w-6xl mx-auto flex flex-col justify-between gap-5">
                {/* Track Presentation (Landscape 2-column / Portrait stacked) */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-8 items-center flex-1">
                  <div className="md:col-span-5 flex justify-center">
                    <TrackCover
                      src={currentTrack?.coverUrl || ''}
                      alt={currentTrack ? `${currentTrack.title} cover` : 'No song selected'}
                      className="w-48 h-48 sm:w-64 sm:h-64 md:w-72 md:h-72 rounded-3xl border-2 border-white/15 shadow-2xl"
                      iconSize={64}
                    />
                  </div>

                  <div className="md:col-span-7 flex flex-col justify-center gap-5 min-w-0 text-center md:text-left">
                    <div className="min-w-0 space-y-2">
                      <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight truncate">
                        {currentTrack?.title || 'Ready to Drive'}
                      </h1>
                      <p className="text-lg sm:text-2xl text-white/75 font-medium truncate">
                        {currentTrack?.artist || 'Tap Voice or pick a Driving Mix'}
                      </p>
                      {currentTrack?.album && (
                        <p className="text-sm text-white/50 truncate">{currentTrack.album}</p>
                      )}
                    </div>

                    {/* Oversized Quick Action Row */}
                    <div className="flex flex-wrap items-center justify-center md:justify-start gap-3">
                      <button
                        type="button"
                        onClick={() => void handleVoiceAction()}
                        aria-label={voiceListening ? 'Stop voice search' : 'Hands-free voice search'}
                        className={`min-h-[56px] px-5 rounded-2xl border-2 font-semibold text-base inline-flex items-center gap-2.5 transition-colors cursor-pointer ${
                          voiceListening
                            ? 'bg-rose-500 border-rose-300 text-white'
                            : 'bg-[var(--accent)]/18 border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)]/28'
                        }`}
                      >
                        {voiceListening ? (
                          <MicOff size={22} aria-hidden="true" />
                        ) : (
                          <Mic size={22} aria-hidden="true" />
                        )}
                        <span>{voiceListening ? 'Stop Mic' : 'Voice Play'}</span>
                      </button>

                      {currentTrack && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('confirm');
                            onToggleLike(currentTrack);
                          }}
                          aria-label={isLiked ? 'Unlike current track' : 'Like current track'}
                          aria-pressed={isLiked}
                          className={`min-h-[56px] px-5 rounded-2xl border-2 font-semibold text-base inline-flex items-center gap-2.5 cursor-pointer transition-colors ${
                            isLiked
                              ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                              : 'bg-white/8 border-white/15 text-white hover:bg-white/14'
                          }`}
                        >
                          <Heart size={22} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
                          <span>{isLiked ? 'Liked' : 'Like'}</span>
                        </button>
                      )}

                      {onOpenSoundEnhancer && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('tap');
                            onOpenSoundEnhancer();
                          }}
                          className={`min-h-[56px] px-5 rounded-2xl border-2 font-semibold text-base inline-flex items-center gap-2.5 cursor-pointer transition-colors ${
                            soundActive
                              ? 'bg-emerald-500/18 border-emerald-400/60 text-emerald-300'
                              : 'bg-white/8 border-white/15 text-white/85 hover:bg-white/14'
                          }`}
                        >
                          <AudioWaveform size={22} aria-hidden="true" />
                          <span>{soundActive ? soundLabel : 'Sound DSP'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* High-Visibility Scrub Bar + Giant Steering-Safe Transport Controls */}
                <div className="space-y-4 pb-safe">
                  <div className="space-y-1.5">
                    <PrecisionScrubBar
                      id="car-mode-scrub-bar"
                      currentTime={currentTime}
                      duration={safeDuration}
                      onSeek={onSeek}
                      ariaLabel="Seek track position in Car Mode"
                      size="large"
                      className="w-full"
                    />
                    <div className="flex items-center justify-between font-mono-tabular text-sm sm:text-base text-white/75">
                      <span>{formatTime(currentTime)}</span>
                      <span>{formatTime(safeDuration)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-2.5 sm:gap-4 max-w-3xl mx-auto">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        onPrev();
                      }}
                      aria-label="Previous song"
                      className="min-h-[68px] sm:min-h-[78px] rounded-2xl bg-white/10 hover:bg-white/18 active:scale-95 border border-white/15 flex items-center justify-center transition-transform cursor-pointer"
                    >
                      <SkipBack size={30} fill="currentColor" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        onSeek(Math.max(0, currentTime - 10));
                      }}
                      aria-label="Rewind 10 seconds"
                      className="min-h-[68px] sm:min-h-[78px] rounded-2xl bg-white/8 hover:bg-white/16 active:scale-95 border border-white/12 flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer"
                    >
                      <RotateCcw size={24} aria-hidden="true" />
                      <span className="text-[11px] font-mono-tabular font-bold">-10s</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('confirm');
                        onTogglePlay();
                      }}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="min-h-[68px] sm:min-h-[78px] rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-95 text-[var(--accent-contrast)] flex items-center justify-center shadow-xl transition-transform cursor-pointer"
                    >
                      {isBuffering ? (
                        <Loader2 size={34} className="animate-spin" aria-hidden="true" />
                      ) : isPlaying ? (
                        <Pause size={36} fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play size={36} fill="currentColor" className="translate-x-[2px]" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        onSeek(Math.min(safeDuration, currentTime + 10));
                      }}
                      aria-label="Forward 10 seconds"
                      className="min-h-[68px] sm:min-h-[78px] rounded-2xl bg-white/8 hover:bg-white/16 active:scale-95 border border-white/12 flex flex-col items-center justify-center gap-0.5 transition-transform cursor-pointer"
                    >
                      <RotateCw size={24} aria-hidden="true" />
                      <span className="text-[11px] font-mono-tabular font-bold">+10s</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        onNext();
                      }}
                      aria-label="Next song"
                      className="min-h-[68px] sm:min-h-[78px] rounded-2xl bg-white/10 hover:bg-white/18 active:scale-95 border border-white/15 flex items-center justify-center transition-transform cursor-pointer"
                    >
                      <SkipForward size={30} fill="currentColor" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'mixes' && (
              <div className="max-w-5xl mx-auto space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    disabled={likedTracks.length === 0}
                    onClick={() => {
                      if (likedTracks.length > 0) {
                        triggerHaptic('confirm');
                        onPlayTrack(likedTracks[0], likedTracks);
                        setActiveTab('drive');
                      }
                    }}
                    className="min-h-[96px] p-5 rounded-3xl bg-white/10 hover:bg-white/16 border border-white/15 text-left flex items-center gap-4 disabled:opacity-45 cursor-pointer"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-rose-500/25 text-rose-300 flex items-center justify-center shrink-0">
                      <Heart size={28} fill="currentColor" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xl font-bold truncate">Liked Songs</p>
                      <p className="text-sm text-white/65">{likedTracks.length} favorites ready</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={offlineTracks.length === 0}
                    onClick={() => {
                      if (offlineTracks.length > 0) {
                        triggerHaptic('confirm');
                        onPlayTrack(offlineTracks[0], offlineTracks);
                        setActiveTab('drive');
                      }
                    }}
                    className="min-h-[96px] p-5 rounded-3xl bg-white/10 hover:bg-white/16 border border-white/15 text-left flex items-center gap-4 disabled:opacity-45 cursor-pointer"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/25 text-emerald-300 flex items-center justify-center shrink-0">
                      <Download size={28} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xl font-bold truncate">Offline Downloads</p>
                      <p className="text-sm text-white/65">
                        {offlineTracks.length} songs saved for zero-signal highways
                      </p>
                    </div>
                  </button>
                </div>

                {drivingMixes.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-sm font-bold uppercase tracking-[0.18em] text-white/60">
                      1-Tap Drive Playlists
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {drivingMixes.map((mix) => (
                        <button
                          key={mix.id}
                          type="button"
                          disabled={mix.tracks.length === 0}
                          onClick={() => {
                            if (mix.tracks.length > 0) {
                              triggerHaptic('confirm');
                              onPlayTrack(mix.tracks[0], mix.tracks);
                              setActiveTab('drive');
                            }
                          }}
                          className="min-h-[92px] p-4 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/12 text-left flex items-center gap-3.5 cursor-pointer disabled:opacity-45"
                        >
                          <TrackCover
                            src={mix.tracks[0]?.coverUrl || ''}
                            alt={mix.title}
                            className="w-14 h-14 rounded-xl shrink-0"
                            iconSize={22}
                          />
                          <div className="min-w-0">
                            <p className="text-base font-bold truncate">{mix.title}</p>
                            <p className="text-xs text-white/65 truncate mt-0.5">{mix.subtitle}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'queue' && (
              <div className="max-w-4xl mx-auto space-y-2.5">
                {queue.length === 0 ? (
                  <div className="py-16 text-center text-white/60 text-lg">
                    <ListMusic size={40} className="mx-auto mb-3 opacity-60" aria-hidden="true" />
                    No songs in queue yet.
                  </div>
                ) : (
                  queue.slice(0, 30).map((item, idx) => {
                    const active = item.id === currentTrack?.id;
                    return (
                      <button
                        key={`${item.id}-${idx}`}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          onPlayTrack(item);
                          setActiveTab('drive');
                        }}
                        className={`w-full min-h-[72px] p-3.5 rounded-2xl border flex items-center gap-4 text-left cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-white'
                            : 'bg-white/7 hover:bg-white/14 border-white/10 text-white'
                        }`}
                      >
                        <TrackCover
                          src={item.coverUrl}
                          alt={item.title}
                          className="w-13 h-13 rounded-xl shrink-0"
                          iconSize={20}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-lg font-bold truncate">{item.title}</p>
                          <p className="text-sm text-white/65 truncate">{item.artist}</p>
                        </div>
                        <span className="font-mono-tabular text-sm text-white/60 shrink-0">
                          {formatTime(item.durationSec)}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </main>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
