import React, { useEffect, useRef, useState } from 'react';
import type { ThemeId, Track, WidgetMode } from '../types/music';
import { isDarkTheme, normalizeThemeId } from '../utils/themeConfig';
import { DesktopWidgetSurface } from './DesktopWidget';

export interface WidgetBroadcastSnapshot {
  type: 'STATE_UPDATE';
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  theme: ThemeId;
  mode: WidgetMode;
  transparent: boolean;
  alwaysOnTop: boolean;
}

export type WidgetBroadcastCommand =
  | { type: 'REQUEST_STATE' }
  | { type: 'TOGGLE_PLAY' }
  | { type: 'NEXT' }
  | { type: 'PREV' }
  | { type: 'SEEK'; seconds: number }
  | { type: 'SET_MODE'; mode: WidgetMode }
  | { type: 'TOGGLE_TRANSPARENT' }
  | { type: 'TOGGLE_ALWAYS_ON_TOP' };

export const WIDGET_SYNC_CHANNEL = 'nomus_desktop_widget_sync_v1';

/**
 * Standalone Windows Desktop Widget entry point rendered when opened with /?widget=1
 * (e.g. via Launch-NOMUS-Widget.bat in borderless Edge/Chrome --app mode).
 * Syncs live track, artwork, timer, playback controls, and theme with the main NOMUS window.
 */
export const StandaloneWidgetApp: React.FC = () => {
  const [snapshot, setSnapshot] = useState<WidgetBroadcastSnapshot>(() => {
    let savedTheme: ThemeId = 'amoled-dark';
    try {
      savedTheme = normalizeThemeId(localStorage.getItem('nomus_theme'));
    } catch {
      // Ignore storage error
    }
    return {
      type: 'STATE_UPDATE',
      track: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      theme: savedTheme,
      mode: 'expanded',
      transparent: true,
      alwaysOnTop: true,
    };
  });

  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', snapshot.theme);
    if (isDarkTheme(snapshot.theme)) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [snapshot.theme]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(WIDGET_SYNC_CHANNEL);
    channelRef.current = ch;

    ch.onmessage = (event: MessageEvent<WidgetBroadcastSnapshot>) => {
      if (event.data?.type === 'STATE_UPDATE') {
        setSnapshot(event.data);
      }
    };

    ch.postMessage({ type: 'REQUEST_STATE' } satisfies WidgetBroadcastCommand);
    const retry = window.setInterval(() => {
      ch.postMessage({ type: 'REQUEST_STATE' } satisfies WidgetBroadcastCommand);
    }, 3000);

    return () => {
      window.clearInterval(retry);
      ch.close();
      channelRef.current = null;
    };
  }, []);

  const sendCommand = (cmd: WidgetBroadcastCommand) => {
    channelRef.current?.postMessage(cmd);
  };

  return (
    <div className="h-[100dvh] w-full p-2 bg-[var(--bg-canvas)] overflow-hidden">
      <DesktopWidgetSurface
        track={snapshot.track}
        isPlaying={snapshot.isPlaying}
        currentTime={snapshot.currentTime}
        duration={snapshot.duration}
        theme={snapshot.theme}
        mode={snapshot.mode}
        transparent={snapshot.transparent}
        alwaysOnTop={snapshot.alwaysOnTop}
        isStandaloneWindow={true}
        onTogglePlay={() => sendCommand({ type: 'TOGGLE_PLAY' })}
        onNext={() => sendCommand({ type: 'NEXT' })}
        onPrev={() => sendCommand({ type: 'PREV' })}
        onSeek={(seconds) => sendCommand({ type: 'SEEK', seconds })}
        onToggleMode={() => {
          const nextMode: WidgetMode = snapshot.mode === 'compact' ? 'expanded' : 'compact';
          setSnapshot((prev) => ({ ...prev, mode: nextMode }));
          sendCommand({ type: 'SET_MODE', mode: nextMode });
        }}
        onToggleTransparent={() => {
          setSnapshot((prev) => ({ ...prev, transparent: !prev.transparent }));
          sendCommand({ type: 'TOGGLE_TRANSPARENT' });
        }}
        onToggleAlwaysOnTop={() => {
          setSnapshot((prev) => ({ ...prev, alwaysOnTop: !prev.alwaysOnTop }));
          sendCommand({ type: 'TOGGLE_ALWAYS_ON_TOP' });
        }}
      />
    </div>
  );
};
