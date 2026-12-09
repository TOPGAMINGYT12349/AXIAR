import React, { createContext, useCallback, useContext, useState } from 'react';
import type { Track, UserPlaylist } from '../types/music';

export type SleepTimerOption =
  | { type: 'minutes'; minutes: number }
  | { type: 'end-of-track' }
  | { type: 'off' };

export interface TrackMenuOpenOptions {
  onRemoveFromPlaylist?: () => void;
  removeLabel?: string;
}

export interface TrackMenuState {
  track: Track;
  x: number;
  y: number;
  onRemoveFromPlaylist?: () => void;
  removeLabel?: string;
}

export interface TrackMenuHandlers {
  playlists: UserPlaylist[];
  likedTrackIds: Set<string>;
  excludedTasteIds: Set<string>;
  sleepTimerLabel: string | null;
  onToggleLike: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlist: UserPlaylist, track: Track) => void;
  onCreatePlaylistWithTrack?: (name: string, track: Track) => void;
  onExcludeFromTaste: (track: Track) => void;
  onSetSleepTimer: (opt: SleepTimerOption) => void;
  onGoToSongRadio: (track: Track) => void;
  onGoToArtist: (track: Track) => void;
  onGoToAlbum: (track: Track) => void;
  onCopyShareLink: (track: Track, mode: 'song' | 'listen-along') => void;
}

interface TrackMenuContextValue {
  menuState: TrackMenuState | null;
  creditsTrack: Track | null;
  handlers: TrackMenuHandlers;
  openTrackMenu: (track: Track, x: number, y: number, opts?: TrackMenuOpenOptions) => void;
  closeTrackMenu: () => void;
  openCreditsModal: (track: Track) => void;
  closeCreditsModal: () => void;
}

const TrackMenuContext = createContext<TrackMenuContextValue | null>(null);

export const TrackMenuProvider: React.FC<{
  handlers: TrackMenuHandlers;
  children: React.ReactNode;
}> = ({ handlers, children }) => {
  const [menuState, setMenuState] = useState<TrackMenuState | null>(null);
  const [creditsTrack, setCreditsTrack] = useState<Track | null>(null);

  const openTrackMenu = useCallback(
    (track: Track, x: number, y: number, opts?: TrackMenuOpenOptions) => {
      setMenuState({
        track,
        x,
        y,
        onRemoveFromPlaylist: opts?.onRemoveFromPlaylist,
        removeLabel: opts?.removeLabel,
      });
    },
    []
  );

  const closeTrackMenu = useCallback(() => {
    setMenuState(null);
  }, []);

  const openCreditsModal = useCallback((track: Track) => {
    setMenuState(null);
    setCreditsTrack(track);
  }, []);

  const closeCreditsModal = useCallback(() => {
    setCreditsTrack(null);
  }, []);

  return (
    <TrackMenuContext.Provider
      value={{
        menuState,
        creditsTrack,
        handlers,
        openTrackMenu,
        closeTrackMenu,
        openCreditsModal,
        closeCreditsModal,
      }}
    >
      {children}
    </TrackMenuContext.Provider>
  );
};

export function useTrackMenu(): TrackMenuContextValue | null {
  return useContext(TrackMenuContext);
}
