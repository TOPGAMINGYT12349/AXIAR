import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  FileAudio,
  Globe,
  ImagePlus,
  Link2,
  Loader2,
  LogIn,
  Play,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { COVER_PRESETS } from '../data/seedTracks';
import { formatFirestoreFriendlyError } from '../firebase';
import {
  compressCoverImageToDataUrl,
  readAudioFileDuration,
  uploadTrackToCloud,
} from '../services/trackService';
import {
  BLUEPRINT_LIMITS,
  GENRES,
  type Genre,
  type ImportedExternalPlaylist,
  type Track,
} from '../types/music';
import { deriveTitleFromFilename, generateSafeId, validateTrackDraft } from '../utils/audioChunker';
import { parseExternalPlaylistUrl } from '../utils/externalPlaylist';
import { formatFileSize, formatTime } from '../utils/playerState';
import { TrackCover } from './TrackCover';

interface UploadViewProps {
  user: User | null;
  hostPlaylists: ImportedExternalPlaylist[];
  onSignIn: () => void;
  onPlayLocalTrack: (track: Track) => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onCloudUploadComplete: (
    trackId: string,
    uploadedTrack: Track,
    storage: 'firestore' | 'server'
  ) => void;
  onPublishHostPlaylist: (url: string, customTitle?: string) => Promise<ImportedExternalPlaylist>;
  onDeleteHostPlaylist: (playlistId: string) => Promise<void>;
}

export const UploadView: React.FC<UploadViewProps> = ({
  user,
  hostPlaylists,
  onSignIn,
  onPlayLocalTrack,
  onPlayTrack,
  onCloudUploadComplete,
  onPublishHostPlaylist,
  onDeleteHostPlaylist,
}) => {
  const [sourceMode, setSourceMode] = useState<'file' | 'url'>('file');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState<Genre>('Electronic');
  const [audioUrl, setAudioUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [durationSec, setDurationSec] = useState<number>(180);
  const [coverUrl, setCoverUrl] = useState<string>(COVER_PRESETS[0].url);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadStage, setUploadStage] = useState('');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Host Public Spotify / YouTube Music Playlist publisher state
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [playlistCustomTitle, setPlaylistCustomTitle] = useState('');
  const [publishingPlaylist, setPublishingPlaylist] = useState(false);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [playlistSuccess, setPlaylistSuccess] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const handlePublishPublicPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlaylistError(null);
    setPlaylistSuccess(null);
    const trimmed = playlistUrl.trim();
    if (!trimmed) {
      setPlaylistError('Paste a public Spotify or YouTube Music playlist link.');
      return;
    }
    if (!parseExternalPlaylistUrl(trimmed)) {
      setPlaylistError('Please enter a valid public open.spotify.com or music.youtube.com link.');
      return;
    }
    setPublishingPlaylist(true);
    try {
      const published = await onPublishHostPlaylist(trimmed, playlistCustomTitle.trim() || undefined);
      setPlaylistSuccess(
        `"${published.title}" (${published.tracks.length} tracks) is now live for everyone on AXIAR.`
      );
      setPlaylistUrl('');
      setPlaylistCustomTitle('');
    } catch (err) {
      setPlaylistError(err instanceof Error ? err.message : 'Could not publish playlist.');
    } finally {
      setPublishingPlaylist(false);
    }
  };

  const handleAudioFilePicked = async (file: File | null) => {
    setSubmitError(null);
    setSuccessMessage(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(deriveTitleFromFilename(file.name));
    }
    if (!artist.trim() && user?.displayName) {
      setArtist(user.displayName);
    }
    const dur = await readAudioFileDuration(file);
    setDurationSec(dur);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.audio;
      return next;
    });
  };

  const handleCoverFilePicked = async (file: File | null) => {
    if (!file) return;
    try {
      const compressed = await compressCoverImageToDataUrl(file);
      setCoverUrl(compressed);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not process cover image.');
    }
  };

  const handlePublishToCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSuccessMessage(null);

    const validation = validateTrackDraft({
      title,
      artist,
      album,
      genre,
      mode: sourceMode,
      fileSizeBytes: selectedFile?.size ?? 0,
      audioUrl,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});

    if (!user) {
      setSubmitError('Sign in with Google first to publish songs to the global AXIAR catalog.');
      return;
    }

    setIsUploading(true);
    setUploadPercent(4);
    setUploadStage('Starting cloud publish...');

    try {
      const result = await uploadTrackToCloud(
        {
          title: title.trim(),
          artist: artist.trim(),
          album: album.trim() || 'Single',
          genre,
          durationSec,
          coverUrl,
          mode: sourceMode,
          file: selectedFile ?? undefined,
          audioUrl: audioUrl.trim(),
        },
        (pct, stage) => {
          setUploadPercent(pct);
          setUploadStage(stage);
        }
      );

      setSuccessMessage(
        result.storage === 'server'
          ? `"${title.trim()}" is now live via AXIAR Host Server and ready to stream for all listeners.`
          : `"${title.trim()}" is now live on AXIAR and visible to everyone who downloads the app.`
      );
      setTitle('');
      setAlbum('');
      setAudioUrl('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onCloudUploadComplete(result.trackId, result.track, result.storage);
    } catch (err) {
      setSubmitError(formatFirestoreFriendlyError(err, 'Upload failed. Please try again.'));
    } finally {
      setIsUploading(false);
    }
  };

  const handlePlayLocalOnly = () => {
    setSubmitError(null);
    if (!selectedFile) {
      setErrors({ audio: 'Select an audio file first to preview it on this device.' });
      return;
    }
    const localUrl = URL.createObjectURL(selectedFile);
    const localTrack: Track = {
      id: generateSafeId('local'),
      title: title.trim() || deriveTitleFromFilename(selectedFile.name) || 'Local Track',
      artist: artist.trim() || 'Local Device',
      album: album.trim() || 'Local Audio',
      genre,
      durationSec,
      coverUrl,
      audioType: 'local',
      audioUrl: localUrl,
      chunkCount: 0,
      mimeType: selectedFile.type || 'audio/mpeg',
      fileSizeBytes: selectedFile.size,
      uploaderUid: user?.uid || 'local',
      uploaderName: 'This Device',
      isPublic: false,
      playCount: 0,
      createdAtMs: Date.now(),
    };
    onPlayLocalTrack(localTrack);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-10">
      <div className="border-b border-[var(--border-subtle)] pb-4">
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Upload Song to AXIAR
        </h2>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Publish an MP3, WAV, M4A, OGG, or FLAC track directly to the shared cloud catalog so anyone who downloads AXIAR on PC, Android, or iOS can stream it right away.
        </p>
      </div>

      {!user && (
        <div className="nomus-surface flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl">
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Sign in with Google to publish globally
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Cloud publishing requires a verified host Google account. You can also test any local audio file instantly on this device below.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn size={15} aria-hidden="true" />
            Sign in with Google
          </button>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-start gap-3 p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[var(--text-primary)] text-sm"
        >
          <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/35 text-[var(--text-primary)] text-sm"
        >
          {submitError}
        </div>
      )}

      <form onSubmit={handlePublishToCloud} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left column: Audio Source & Metadata */}
        <div className="lg:col-span-7 space-y-5">
          {/* Source Mode Switch */}
          <div className="inline-flex p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setSourceMode('file');
                setErrors({});
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                sourceMode === 'file'
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FileAudio size={14} aria-hidden="true" />
              Audio File (up to 15 MB)
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceMode('url');
                setErrors({});
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                sourceMode === 'url'
                  ? 'bg-[var(--bg-elevated)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Link2 size={14} aria-hidden="true" />
              Direct HTTPS URL
            </button>
          </div>

          {sourceMode === 'file' ? (
            <div>
              <label htmlFor="nomus-audio-file" className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                Audio File
              </label>
              <div className="nomus-surface rounded-xl border border-dashed border-[var(--border-strong)] p-5 text-center">
                <input
                  ref={fileInputRef}
                  id="nomus-audio-file"
                  type="file"
                  accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac"
                  onChange={(e) => void handleAudioFilePicked(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
                <FileAudio size={28} className="mx-auto text-[var(--accent)]" aria-hidden="true" />
                {selectedFile ? (
                  <div className="mt-2.5">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">{selectedFile.name}</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)] font-mono-tabular">
                      {formatFileSize(selectedFile.size)} · {formatTime(durationSec)}
                    </p>
                  </div>
                ) : (
                  <p className="mt-2.5 text-sm text-[var(--text-secondary)]">
                    Choose an MP3, WAV, M4A, OGG, or FLAC track from your device
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] text-xs font-medium text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                  >
                    {selectedFile ? 'Change Audio File' : 'Browse Audio File'}
                  </button>
                  {selectedFile && (
                    <button
                      type="button"
                      onClick={handlePlayLocalOnly}
                      className="min-h-[40px] px-4 py-2 rounded-lg border border-[var(--border-strong)] hover:border-[var(--accent)] text-xs font-medium text-[var(--accent)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Play size={13} fill="currentColor" aria-hidden="true" />
                      Preview on This Device
                    </button>
                  )}
                </div>
              </div>
              {errors.audio && (
                <p role="alert" className="mt-1.5 text-xs text-rose-500">
                  {errors.audio}
                </p>
              )}
            </div>
          ) : (
            <div>
              <label htmlFor="nomus-audio-url" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Direct HTTPS Audio Stream URL
              </label>
              <input
                id="nomus-audio-url"
                type="url"
                value={audioUrl}
                onChange={(e) => setAudioUrl(e.target.value)}
                placeholder="https://cdn.example.com/tracks/my-song.mp3"
                className="w-full h-11 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              {errors.audioUrl && (
                <p role="alert" className="mt-1.5 text-xs text-rose-500">
                  {errors.audioUrl}
                </p>
              )}
            </div>
          )}

          {/* Track Metadata Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="nomus-track-title" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Song Title
              </label>
              <input
                id="nomus-track-title"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_TITLE_LEN}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Neon Rain (Original Mix)"
                className="w-full h-11 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              {errors.title && (
                <p role="alert" className="mt-1.5 text-xs text-rose-500">
                  {errors.title}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="nomus-track-artist" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Artist Name
              </label>
              <input
                id="nomus-track-artist"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_ARTIST_LEN}
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Your artist name"
                className="w-full h-11 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              {errors.artist && (
                <p role="alert" className="mt-1.5 text-xs text-rose-500">
                  {errors.artist}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="nomus-track-album" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Album or EP
              </label>
              <input
                id="nomus-track-album"
                type="text"
                maxLength={BLUEPRINT_LIMITS.MAX_ALBUM_LEN}
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                placeholder="Single"
                className="w-full h-11 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              {errors.album && (
                <p role="alert" className="mt-1.5 text-xs text-rose-500">
                  {errors.album}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="nomus-track-genre" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Genre
              </label>
              <select
                id="nomus-track-genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value as Genre)}
                className="w-full h-11 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                {GENRES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="nomus-track-duration" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Duration (seconds)
              </label>
              <input
                id="nomus-track-duration"
                type="number"
                min={1}
                max={3600}
                value={durationSec}
                onChange={(e) => setDurationSec(Math.max(1, Number(e.target.value) || 1))}
                className="w-full h-11 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          {isUploading && (
            <div className="nomus-surface p-4 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)]">{uploadStage}</span>
                <span className="font-mono-tabular text-[var(--accent)]">{uploadPercent}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-transform duration-150 origin-left"
                  style={{ transform: `scaleX(${uploadPercent / 100})` }}
                />
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={isUploading}
              className="min-h-[44px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--accent-contrast)] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <CloudUpload size={16} aria-hidden="true" />
              {isUploading ? 'Publishing to AXIAR...' : 'Publish to All Listeners'}
            </button>
          </div>
        </div>

        {/* Right column: Cover Art Selector */}
        <div className="lg:col-span-5 space-y-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Cover Artwork</p>
          <div className="nomus-surface rounded-xl p-4 space-y-4">
            <div className="flex items-center gap-4">
              <TrackCover
                src={coverUrl}
                alt="Selected track cover artwork preview"
                className="w-24 h-24 rounded-xl"
                iconSize={32}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {title.trim() || 'Untitled Track'}
                </p>
                <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                  {artist.trim() || 'Artist Name'} · {genre}
                </p>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleCoverFilePicked(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="mt-3 min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] text-xs font-medium text-[var(--text-primary)] border border-[var(--border-subtle)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ImagePlus size={14} aria-hidden="true" />
                  Custom Cover
                </button>
              </div>
            </div>

            <div>
              <p className="text-xs text-[var(--text-muted)] mb-2">Or pick an AXIAR studio sleeve</p>
              <div className="grid grid-cols-3 gap-2">
                {COVER_PRESETS.map((preset) => {
                  const selected = coverUrl === preset.url;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setCoverUrl(preset.url)}
                      aria-label={`Use ${preset.label} artwork`}
                      aria-pressed={selected}
                      className={`rounded-lg overflow-hidden border-2 transition-colors cursor-pointer ${
                        selected ? 'border-[var(--accent)]' : 'border-transparent hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        referrerPolicy="no-referrer"
                        className="w-full aspect-square object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Host Public Spotify / YouTube Music Playlist Publisher (Everyone can play!) */}
      <section
        aria-labelledby="host-spotify-publish-heading"
        className="pt-6 border-t border-[var(--border-subtle)] space-y-5"
      >
        <div>
          <div className="flex items-center gap-2">
            <Globe size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h3
              id="host-spotify-publish-heading"
              className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]"
            >
              Publish Spotify or YouTube Music Playlist for Everyone
            </h3>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Paste any public Spotify or YouTube Music playlist URL below. Once published, it appears live on Discover &amp; Library so anyone using AXIAR can stream every song immediately.
          </p>
        </div>

        {playlistSuccess && (
          <div
            role="status"
            className="flex items-start gap-3 p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[var(--text-primary)] text-sm"
          >
            <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
            <span>{playlistSuccess}</span>
          </div>
        )}

        {playlistError && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/35 text-[var(--text-primary)] text-sm"
          >
            {playlistError}
          </div>
        )}

        <form onSubmit={handlePublishPublicPlaylist} className="nomus-surface rounded-2xl border p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-8">
              <label
                htmlFor="host-public-playlist-url"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Public Spotify or YouTube Music Playlist URL
              </label>
              <input
                id="host-public-playlist-url"
                type="url"
                value={playlistUrl}
                onChange={(e) => setPlaylistUrl(e.target.value)}
                placeholder="https://open.spotify.com/playlist/... or https://music.youtube.com/playlist?list=..."
                className="w-full h-11 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="host-public-playlist-title"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Custom Display Title (optional)
              </label>
              <input
                id="host-public-playlist-title"
                type="text"
                maxLength={120}
                value={playlistCustomTitle}
                onChange={(e) => setPlaylistCustomTitle(e.target.value)}
                placeholder="Auto from Spotify"
                className="w-full h-11 px-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={publishingPlaylist}
            className="min-h-[42px] px-5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            {publishingPlaylist ? (
              <>
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                Publishing Playlist...
              </>
            ) : (
              <>
                <Globe size={15} aria-hidden="true" />
                Publish Playlist to All Listeners
              </>
            )}
          </button>
        </form>

        {hostPlaylists.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Live Host Playlists ({hostPlaylists.length})
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {hostPlaylists.map((pl) => (
                <div
                  key={pl.id}
                  className="nomus-surface rounded-xl border p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <TrackCover
                      src={pl.coverUrl}
                      alt={pl.title}
                      className="w-12 h-12 rounded-lg shrink-0"
                      iconSize={18}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {pl.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] font-mono-tabular truncate">
                        {pl.source === 'spotify' ? 'Spotify' : 'YouTube Music'} · {pl.tracks.length} tracks
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {pl.tracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onPlayTrack(pl.tracks[0], pl.tracks)}
                        aria-label={`Play ${pl.title}`}
                        className="w-8 h-8 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center cursor-pointer"
                      >
                        <Play size={13} fill="currentColor" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onDeleteHostPlaylist(pl.id)}
                      aria-label={`Delete host playlist ${pl.title}`}
                      className="w-8 h-8 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
