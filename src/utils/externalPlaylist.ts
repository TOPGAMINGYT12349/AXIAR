export type ExternalMusicProvider = 'youtube' | 'spotify';

export interface ParsedExternalLink {
  source: ExternalMusicProvider;
  canonicalUrl: string;
  playlistId?: string;
  videoId?: string;
  spotifyType?: 'playlist' | 'album' | 'track' | 'artist' | 'user';
  spotifyId?: string;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const SPOTIFY_HOSTS = new Set(['open.spotify.com', 'play.spotify.com']);
const SPOTIFY_SHORT_HOSTS = new Set(['spotify.link', 'spoti.fi', 'spotify.app.link']);

const SAFE_ID_REGEX = /^[a-zA-Z0-9_.-]{4,80}$/;

/**
 * Strictly parses and allowlists public YouTube Music, YouTube, and Spotify
 * playlist/album/track URLs. Rejects non-HTTPS schemes, private hosts, and
 * arbitrary URLs to prevent SSRF.
 */
export function parseExternalPlaylistUrl(rawInput: string): ParsedExternalLink | null {
  let trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 1000) return null;

  // Convert Spotify Desktop URIs (e.g. spotify:playlist:37i9dQZF1DXcBWIGoYBM5M) into HTTPS links
  const spUriMatch = /^spotify:(?:user:[^:]+:)?(playlist|album|track|artist|user):([a-zA-Z0-9_.-]{4,80})$/i.exec(
    trimmed
  );
  if (spUriMatch) {
    trimmed = `https://open.spotify.com/${spUriMatch[1].toLowerCase()}/${spUriMatch[2]}`;
  }

  if (
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed) &&
    /^(open\.spotify\.com|play\.spotify\.com|spotify\.link|spoti\.fi|spotify\.app\.link|(www\.|m\.|music\.)?youtube\.com|youtu\.be)\//i.test(
      trimmed
    )
  ) {
    trimmed = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  if (YOUTUBE_HOSTS.has(host)) {
    const listParam = parsed.searchParams.get('list')?.trim() ?? '';
    const vParam = parsed.searchParams.get('v')?.trim() ?? '';

    if (listParam && SAFE_ID_REGEX.test(listParam)) {
      return {
        source: 'youtube',
        canonicalUrl: `https://music.youtube.com/playlist?list=${encodeURIComponent(listParam)}`,
        playlistId: listParam,
        videoId: vParam && SAFE_ID_REGEX.test(vParam) ? vParam : undefined,
      };
    }

    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
      if (SAFE_ID_REGEX.test(id)) {
        return {
          source: 'youtube',
          canonicalUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(id)}`,
          videoId: id,
        };
      }
      return null;
    }

    if (vParam && SAFE_ID_REGEX.test(vParam)) {
      return {
        source: 'youtube',
        canonicalUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(vParam)}`,
        videoId: vParam,
      };
    }

    return null;
  }

  if (SPOTIFY_HOSTS.has(host)) {
    const segments = parsed.pathname
      .split('/')
      .filter(Boolean)
      .filter((seg) => !seg.startsWith('intl-'));
    const kind = segments[0];
    const id = segments[1];
    if (
      (kind === 'playlist' ||
        kind === 'album' ||
        kind === 'track' ||
        kind === 'artist' ||
        kind === 'user') &&
      id &&
      SAFE_ID_REGEX.test(id)
    ) {
      return {
        source: 'spotify',
        canonicalUrl: `https://open.spotify.com/${kind}/${encodeURIComponent(id)}`,
        spotifyType: kind,
        spotifyId: id,
      };
    }
    return null;
  }

  if (SPOTIFY_SHORT_HOSTS.has(host)) {
    const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
    if (seg && SAFE_ID_REGEX.test(seg)) {
      return {
        source: 'spotify',
        canonicalUrl: `https://${host}/${encodeURIComponent(seg)}`,
      };
    }
    return null;
  }

  return null;
}

/**
 * Generates an AXIAR shareable link so friends can open and immediately play
 * a shared Spotify or YouTube Music playlist inside AXIAR.
 */
export function buildAxiarSharePlaylistLink(origin: string, playlistUrl: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const params = new URLSearchParams({ importUrl: playlistUrl });
  return `${cleanOrigin}/?${params.toString()}`;
}

/**
 * Extracts and validates an `importUrl` query parameter from `window.location.search`.
 */
export function extractImportUrlFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('importUrl');
    if (!raw) return null;
    const parsed = parseExternalPlaylistUrl(raw);
    return parsed ? parsed.canonicalUrl : null;
  } catch {
    return null;
  }
}

/**
 * Cleans up noisy YouTube/Spotify track titles like "(Official Audio)" or "- Topic"
 * so lyrics matching and track lists stay crisp.
 */
export function cleanExternalTrackMeta(
  rawTitle: string,
  rawArtist: string
): { title: string; artist: string } {
  const cleanArtist = rawArtist
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .trim();

  const cleanTitle = rawTitle
    .replace(/\s*[\(\[]\s*(official\s*(music\s*)?(video|audio|lyric\s*video)|hd|4k|hq|visualizer|lyrics?)\s*[\)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: cleanTitle || rawTitle.trim() || 'Untitled Track',
    artist: cleanArtist || 'Unknown Artist',
  };
}
