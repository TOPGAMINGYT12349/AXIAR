const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.webmanifest': 'application/manifest+json',
};

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

function sanitizeText(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function normalizeGenre(raw) {
  if (!raw) return 'Pop';
  const low = String(raw).toLowerCase();
  if (low.includes('hip') || low.includes('rap')) return 'Hip-Hop';
  if (low.includes('pop') || low.includes('bollywood') || low.includes('indian') || low.includes('punjabi')) return 'Pop';
  if (low.includes('electronic') || low.includes('edm') || low.includes('dance')) return 'Electronic';
  if (low.includes('house')) return 'House';
  if (low.includes('lo-fi') || low.includes('lofi') || low.includes('chill')) return 'Lo-Fi';
  if (low.includes('r&b') || low.includes('soul')) return 'R&B';
  if (low.includes('rock') || low.includes('metal') || low.includes('punk')) return 'Rock';
  if (low.includes('indie') || low.includes('alternative')) return 'Indie';
  if (low.includes('ambient') || low.includes('soundtrack') || low.includes('classical')) return 'Ambient';
  if (low.includes('acoustic') || low.includes('folk') || low.includes('singer')) return 'Acoustic';
  return 'Other';
}

function cleanTrackMeta(rawTitle, rawArtist) {
  let title = sanitizeText(rawTitle || '', 140)
    .replace(/\s*[\(\[]\s*(official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|audio|hd|4k|hq|visualizer|full\s*song)\s*[\)\]]/gi, '')
    .trim();
  let artist = sanitizeText(rawArtist || '', 100)
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();

  if ((!artist || artist.toLowerCase() === 'unknown artist') && title.includes(' - ')) {
    const parts = title.split(' - ');
    if (parts.length >= 2) {
      artist = parts[0].trim();
      title = parts.slice(1).join(' - ').trim();
    }
  }
  return {
    title: title || 'Untitled Track',
    artist: artist || 'Unknown Artist',
  };
}

function parseJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= 2 * 1024 * 1024) chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

const localSearchCache = new Map();
const localAlbumSearchCache = new Map();

const INDIAN_LANGS_LOCAL = new Set(['hindi', 'punjabi', 'haryanvi', 'tamil', 'telugu', 'urdu']);
const GENERIC_MOOD_LOCAL = new Set([
  'sad', 'love', 'romantic', 'party', 'hits', 'hit', 'top', 'best', 'new', 'latest',
  'trending', 'viral', 'remix', 'mashup', 'lofi', 'chill', 'gym', 'workout', 'drive',
  'car', 'bass', 'slowed', 'reverb', 'unplugged', 'acoustic', 'song', 'songs', 'music',
  'playlist', 'mood', 'vibe', 'vibes', 'night', 'rain', 'heartbreak', 'dance', 'dj',
  'wedding', 'rap', 'hiphop', 'pop',
]);
const LANG_KEYWORD_LOCAL = {
  hindi: 'Hindi',
  punjabi: 'Punjabi',
  english: 'English',
  haryanvi: 'Haryanvi',
  tamil: 'Tamil',
  telugu: 'Telugu',
  urdu: 'Urdu',
  kpop: 'K-Pop',
  spanish: 'Spanish',
  lofi: 'Lo-Fi',
};

function parseLocalLanguages(rawLanguages) {
  return sanitizeText(rawLanguages || '', 200)
    .split(',')
    .map((l) => l.trim().toLowerCase())
    .filter((l) => Boolean(LANG_KEYWORD_LOCAL[l]));
}

function getLocalStorefront(langs) {
  if (!langs.length) return 'IN';
  if (INDIAN_LANGS_LOCAL.has(langs[0])) return 'IN';
  if (langs[0] === 'kpop') return 'KR';
  if (langs[0] === 'spanish') return 'MX';
  if (langs.some((l) => INDIAN_LANGS_LOCAL.has(l))) return 'IN';
  return 'US';
}

function buildLocalLanguageQuery(query, langs) {
  const q = query.trim();
  if (!q || !langs.length) {
    return { itunesTerm: q, youtubeQuery: `${q} song audio` };
  }
  const lower = q.toLowerCase();
  const tokens = lower.split(/\s+/).filter(Boolean);
  const mentionsLang = langs.some((id) => lower.includes((LANG_KEYWORD_LOCAL[id] || '').toLowerCase()));
  if (!mentionsLang && tokens.length <= 3 && tokens.some((t) => GENERIC_MOOD_LOCAL.has(t))) {
    const kw = LANG_KEYWORD_LOCAL[langs[0]];
    return { itunesTerm: `${q} ${kw}`, youtubeQuery: `${q} ${kw} song audio` };
  }
  return { itunesTerm: q, youtubeQuery: `${q} song audio` };
}

function normalizeLocalMatch(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LOCAL_STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'by', 'with', 'from',
  'feat', 'ft', 'official', 'audio', 'video', 'music', 'song', 'songs', 'lyric', 'lyrics', 'hd', 'hq', 'full',
]);

function tokenizeLocalMatch(raw, stripStop = true) {
  const norm = normalizeLocalMatch(raw);
  if (!norm) return [];
  const words = norm.split(' ').filter((w) => w.length >= 2 || /^\d+$/.test(w));
  if (!stripStop) return words;
  const filtered = words.filter((w) => !LOCAL_STOP_WORDS.has(w));
  return filtered.length > 0 ? filtered : words;
}

function localTokenHit(qTok, candWords, candWhole) {
  if (candWords.includes(qTok)) return 1.0;
  for (const cw of candWords) {
    if (cw.startsWith(qTok) && qTok.length >= 3) return 0.9;
    if (qTok.startsWith(cw) && cw.length >= 3) return 0.85;
  }
  if (qTok.length >= 4 && candWhole.includes(qTok)) return 0.75;
  return 0;
}

function parseLocalDurationLabel(label) {
  const clean = String(label || '').trim();
  if (!/^\d+(:\d{1,2}){1,2}$/.test(clean)) return 0;
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function extractYouTubeCandidatesLocal(html, limit = 16) {
  if (!html) return [];
  const out = [];
  const seen = new Set();
  const parts = html.split('"videoRenderer":{');
  const decode = (s) =>
    String(s || '')
      .replace(/\\u0026/g, '&')
      .replace(/\\u0027/g, "'")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\')
      .trim();

  for (let i = 1; i < parts.length && out.length < limit; i++) {
    const chunk = parts[i].slice(0, 3400);
    const idMatch = /^"videoId":"([a-zA-Z0-9_-]{11})"/.exec(chunk);
    if (!idMatch) continue;
    const videoId = idMatch[1];
    if (seen.has(videoId)) continue;
    seen.add(videoId);

    const titleMatch =
      /"title":\{"runs":\[\{"text":"((?:\\.|[^"\\]){1,180})"/.exec(chunk) ||
      /"title":\{"simpleText":"((?:\\.|[^"\\]){1,180})"/.exec(chunk);
    const channelMatch =
      /"ownerText":\{"runs":\[\{"text":"((?:\\.|[^"\\]){1,120})"/.exec(chunk) ||
      /"longBylineText":\{"runs":\[\{"text":"((?:\\.|[^"\\]){1,120})"/.exec(chunk);
    const lengthMatch = /"lengthText":\{[\s\S]{0,260}?"simpleText":"(\d+(?::\d{2}){1,2})"/.exec(chunk);

    out.push({
      videoId,
      videoTitle: decode(titleMatch?.[1]),
      channelName: decode(channelMatch?.[1]),
      durationSec: parseLocalDurationLabel(lengthMatch?.[1] || ''),
    });
  }
  return out;
}

function scoreLocalQueryRelevance(track, rawQuery) {
  const normQ = normalizeLocalMatch(rawQuery);
  const qTokens = tokenizeLocalMatch(rawQuery, true);
  if (!normQ || qTokens.length === 0) return { score: 0, matchedTokens: 0 };

  const normTitle = normalizeLocalMatch(track.title);
  const normArtist = normalizeLocalMatch(track.artist);
  const normAlbum = normalizeLocalMatch(track.album || '');
  const titleWords = tokenizeLocalMatch(track.title, false);
  const artistWords = tokenizeLocalMatch(track.artist, false);
  const albumWords = tokenizeLocalMatch(track.album || '', false);

  let score = 0;
  if (normTitle === normQ || normArtist === normQ) score += 120;
  else if (normTitle.startsWith(normQ) || normArtist.startsWith(normQ)) score += 75;
  else if (normTitle.includes(normQ) || normArtist.includes(normQ)) score += 52;
  else if (`${normTitle} ${normArtist}`.includes(normQ) || `${normArtist} ${normTitle}`.includes(normQ)) score += 68;

  let matchedTokens = 0;
  let weightedSum = 0;
  let titleHits = 0;
  let artistHits = 0;
  for (const tk of qTokens) {
    const tHit = localTokenHit(tk, titleWords, normTitle);
    const aHit = localTokenHit(tk, artistWords, normArtist);
    const albHit = localTokenHit(tk, albumWords, normAlbum);
    const best = Math.max(tHit, aHit, albHit * 0.75);
    if (best >= 0.75) {
      matchedTokens += 1;
      weightedSum += best;
      if (tHit >= 0.75) titleHits += 1;
      if (aHit >= 0.75) artistHits += 1;
    }
  }
  score += Math.round(weightedSum * 34);
  if (matchedTokens === qTokens.length) {
    score += 65;
    if (titleHits > 0 && artistHits > 0) score += 28;
  } else if (matchedTokens === 0) {
    score -= 90;
  } else if (qTokens.length >= 3 && matchedTokens / qTokens.length < 0.5) {
    score -= 35;
  }
  return { score, matchedTokens };
}

async function searchGlobalMusic(query, rawLanguages = '') {
  const langs = parseLocalLanguages(rawLanguages);
  const storefront = getLocalStorefront(langs);
  const cacheKey = `v2:${langs.join(',') || 'default'}:${query.toLowerCase()}`;
  const cached = localSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < 15 * 60 * 1000) {
    return cached.tracks;
  }

  const { itunesTerm, youtubeQuery } = buildLocalLanguageQuery(query, langs);
  const results = [];
  const seen = new Set();

  const pushUnique = (track) => {
    const key = `${track.title.toLowerCase().replace(/[^a-z0-9]/g, '')}::${track.artist.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    if (!key || seen.has(key)) return;
    seen.add(key);
    results.push(track);
  };

  // 1. Deezer Global Catalog (100M+ tracks, Spotify-matched)
  const deezerPromise = (async () => {
    try {
      const r = await fetch(
        `https://api.deezer.com/search?q=${encodeURIComponent(itunesTerm)}&limit=18`,
        { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(4000) }
      );
      if (!r.ok) return [];
      const json = await r.json();
      return (Array.isArray(json.data) ? json.data : [])
        .map((item, idx) => {
          const title = sanitizeText(item.title, 120);
          const artist = sanitizeText(item.artist?.name, 100);
          if (!title || !artist) return null;
          return {
            id: `global_dz_${item.id || idx}`,
            title,
            artist,
            album: sanitizeText(item.album?.title, 100) || 'Single',
            genre: 'Pop',
            durationSec: Math.max(20, Math.round(Number(item.duration) || 200)),
            coverUrl: String(item.album?.cover_xl || item.album?.cover_big || item.album?.cover_medium || ''),
            audioType: 'youtube',
            audioUrl: '',
            chunkCount: 0,
            mimeType: 'audio/mpeg',
            fileSizeBytes: 0,
            uploaderUid: 'global_catalog',
            uploaderName: 'Global Catalog',
            isPublic: true,
            playCount: 0,
            createdAtMs: Date.now() - idx * 200,
            externalSource: 'spotify',
          };
        })
        .filter(Boolean);
    } catch {
      return [];
    }
  })();

  // 2. JioSaavn Catalog (Hindi, Punjabi, Haryanvi, Tamil, Telugu, Urdu + Indian Indie)
  const saavnPromise = (async () => {
    try {
      const r = await fetch(
        `https://saavn.dev/api/search/songs?query=${encodeURIComponent(itunesTerm)}&limit=12`,
        { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(3800) }
      );
      if (!r.ok) return [];
      const json = await r.json();
      return (Array.isArray(json?.data?.results) ? json.data.results : [])
        .map((item, idx) => {
          const title = sanitizeText(
            String(item.name || '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'"),
            120
          );
          const primaryList = Array.isArray(item.artists?.primary)
            ? item.artists.primary.map((a) => a.name).filter(Boolean).join(', ')
            : String(item.primaryArtists || '');
          const artist = sanitizeText(primaryList.replace(/&amp;/g, '&'), 100);
          if (!title || !artist) return null;
          const imgs = Array.isArray(item.image) ? item.image : [];
          return {
            id: `global_sv_${item.id || idx}`,
            title,
            artist,
            album: sanitizeText(item.album?.name, 100) || 'Single',
            genre: 'Pop',
            durationSec: Math.max(20, Math.round(Number(item.duration) || 200)),
            coverUrl: String(imgs[imgs.length - 1]?.url || imgs[imgs.length - 1]?.link || ''),
            audioType: 'youtube',
            audioUrl: '',
            chunkCount: 0,
            mimeType: 'audio/mpeg',
            fileSizeBytes: 0,
            uploaderUid: 'global_catalog',
            uploaderName: 'Indian & Global Catalog',
            isPublic: true,
            playCount: 0,
            createdAtMs: Date.now() - idx * 220,
            externalSource: 'spotify',
          };
        })
        .filter(Boolean);
    } catch {
      return [];
    }
  })();

  // 3. iTunes Official Catalog (regional storefront + high-res 600x600 artwork)
  const itunesPromise = (async () => {
    try {
      const r = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(itunesTerm)}&country=${encodeURIComponent(storefront)}&media=music&entity=song&limit=18`,
        { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(4200) }
      );
      if (!r.ok) return [];
      const json = await r.json();
      return (Array.isArray(json.results) ? json.results : [])
        .map((item, idx) => {
          const title = sanitizeText(item.trackName, 120);
          const artist = sanitizeText(item.artistName, 100);
          if (!title || !artist) return null;
          const cover =
            typeof item.artworkUrl100 === 'string'
              ? item.artworkUrl100.replace(/100x100bb/i, '600x600bb')
              : '';
          const durationSec = item.trackTimeMillis
            ? Math.max(20, Math.round(Number(item.trackTimeMillis) / 1000))
            : 200;
          return {
            id: `global_it_${item.trackId || idx}`,
            title,
            artist,
            album: sanitizeText(item.collectionName, 100) || 'Single',
            genre: normalizeGenre(item.primaryGenreName),
            durationSec,
            coverUrl: cover,
            audioType: 'youtube',
            audioUrl: '',
            chunkCount: 0,
            mimeType: 'audio/mpeg',
            fileSizeBytes: 0,
            uploaderUid: 'global_catalog',
            uploaderName: 'Global Catalog',
            isPublic: true,
            playCount: 0,
            createdAtMs: Date.now() - idx * 250,
            externalSource: 'spotify',
          };
        })
        .filter(Boolean);
    } catch {
      return [];
    }
  })();

  // 4. YouTube Music direct results (catches underground, Haryanvi, remixes & YouTube exclusives)
  const ytPromise = (async () => {
    try {
      const r = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(youtubeQuery)}`,
        {
          headers: {
            ...BROWSER_HEADERS,
            'Accept-Language': storefront === 'IN' ? 'en-IN,hi;q=0.9,en;q=0.8' : 'en-US,en;q=0.9',
          },
          signal: AbortSignal.timeout(4200),
        }
      );
      if (!r.ok) return [];
      const html = await r.text();
      return extractYouTubeCandidatesLocal(html, 12)
        .filter((c) => c.durationSec <= 720 && (c.durationSec === 0 || c.durationSec >= 35))
        .map((c, idx) => {
          const cleaned = cleanTrackMeta(c.videoTitle, c.channelName);
          return {
            id: `global_yt_${c.videoId}`,
            title: cleaned.title,
            artist: cleaned.artist === 'Unknown Artist' ? c.channelName || query : cleaned.artist,
            album: 'YouTube Music',
            genre: 'Pop',
            durationSec: c.durationSec > 0 ? c.durationSec : 210,
            coverUrl: `https://i.ytimg.com/vi/${encodeURIComponent(c.videoId)}/hqdefault.jpg`,
            audioType: 'youtube',
            audioUrl: `https://www.youtube.com/watch?v=${c.videoId}`,
            chunkCount: 0,
            mimeType: 'audio/mpeg',
            fileSizeBytes: 0,
            uploaderUid: 'youtube_music',
            uploaderName: 'YouTube Music',
            isPublic: true,
            playCount: 0,
            createdAtMs: Date.now() - idx * 100,
            youtubeVideoId: c.videoId,
            externalSource: 'youtube',
          };
        });
    } catch {
      return [];
    }
  })();

  const [dzTracks, saavnTracks, itunesTracks, ytTracks] = await Promise.all([
    deezerPromise,
    saavnPromise,
    itunesPromise,
    ytPromise,
  ]);
  for (const t of dzTracks) pushUnique(t);
  for (const t of saavnTracks) pushUnique(t);
  for (const t of itunesTracks) pushUnique(t);
  for (const t of ytTracks) pushUnique(t);

  // Strict multi-token relevance + preferred-language scoring (drops unrelated fuzzy noise!)
  const preferredArtists = langs.flatMap((id) =>
    (LANGUAGE_ARTIST_POOLS_LOCAL[id] || []).map((a) => a.toLowerCase())
  );
  const scored = results.map((track, idx) => {
    const rel = scoreLocalQueryRelevance(track, query);
    const aLow = track.artist.toLowerCase();
    const tLow = track.title.toLowerCase();
    const langBonus = preferredArtists.some((pa) => aLow.includes(pa) || tLow.includes(pa)) ? 26 : 0;
    return {
      track,
      idx,
      matchedTokens: rel.matchedTokens,
      score: rel.score * 2 + langBonus + (track.youtubeVideoId ? 6 : 10),
    };
  });

  const strong = scored.filter((s) => s.matchedTokens > 0);
  const pool = strong.length >= 2 ? strong : scored;
  const ranked = pool
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
    .map((entry) => entry.track)
    .slice(0, 26);

  localSearchCache.set(cacheKey, { tracks: ranked, cachedAt: Date.now() });
  if (localSearchCache.size > 140) {
    const firstKey = localSearchCache.keys().next().value;
    if (firstKey) localSearchCache.delete(firstKey);
  }
  return ranked;
}

const streamCache = new Map();
const LOCAL_LANGUAGE_DUB_PENALTIES = [
  'tamil', 'telugu', 'malayalam', 'kannada', 'bengali', 'marathi', 'gujarati', 'bhojpuri',
  'odia', 'assamese', 'hindi version', 'english version', 'punjabi version', 'spanish',
  'french', 'korean', 'japanese', 'arabic', 'russian', 'turkish', 'portuguese', 'german',
  'italian', 'indonesian', 'thai', 'dubbed',
];
const LOCAL_MODIFIER_PENALTIES = [
  'slowed', 'reverb', '8d', 'sped up', 'nightcore', 'karaoke', 'instrumental', 'cover',
  'remix', 'mashup', 'reaction', 'shorts', 'status', 'ringtone', 'tutorial', 'piano',
  'guitar', 'type beat', 'live', 'concert', 'interview', 'podcast', 'lofi', 'lo fi',
  'unplugged', 'acoustic', 'reprise', 'female version', 'male version', 'teaser',
  'trailer', 'promo', 'jukebox', 'full album', '1 hour', 'dialogue', 'bgm', 'chipmunk',
];

function scoreLocalStreamCandidate(cand, targetTitle, targetArtist, targetDurationSec) {
  const normVidTitle = normalizeLocalMatch(cand.videoTitle);
  const normChannel = normalizeLocalMatch(cand.channelName);
  const combinedNorm = `${normVidTitle} ${normChannel}`.trim();
  const vidWords = tokenizeLocalMatch(cand.videoTitle, false);
  const combinedWords = tokenizeLocalMatch(combinedNorm, false);

  const coreTitle = String(targetTitle || '')
    .replace(/\((?:feat|ft|with|from|remix|official|audio|video)[^)]*\)/gi, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .trim();
  const normTargetTitle = normalizeLocalMatch(coreTitle || targetTitle);
  const titleTokens = tokenizeLocalMatch(coreTitle || targetTitle, true);

  const primaryArtist = String(targetArtist || '').split(/[,&]|feat\.|ft\.|x\s/i)[0]?.trim() || '';
  const normArtist = normalizeLocalMatch(primaryArtist);
  const artistTokens = tokenizeLocalMatch(primaryArtist, true);

  let score = 0;
  if (normTargetTitle && normVidTitle.includes(normTargetTitle)) score += 70;
  if (titleTokens.length > 0) {
    let sum = 0;
    for (const tk of titleTokens) sum += localTokenHit(tk, vidWords, normVidTitle);
    const ratio = sum / titleTokens.length;
    score += Math.round(ratio * 55);
    if (ratio < 0.45) score -= 65;
  }

  const hasRealArtist =
    normArtist.length >= 2 &&
    normArtist !== 'unknown artist' &&
    normArtist !== 'various artists' &&
    normArtist !== 'youtube music';

  if (hasRealArtist) {
    if (combinedNorm.includes(normArtist)) {
      score += 48;
      if (normChannel.includes(`${normArtist} topic`) || normChannel.includes(`${normArtist}vevo`)) {
        score += 24;
      }
    } else if (artistTokens.length > 0) {
      let artSum = 0;
      for (const atk of artistTokens) artSum += localTokenHit(atk, combinedWords, combinedNorm);
      const artRatio = artSum / artistTokens.length;
      score += Math.round(artRatio * 34);
      if (artRatio === 0) score -= 40;
    }
  }

  const expectedDur = Number(targetDurationSec) || 0;
  if (expectedDur >= 30 && cand.durationSec > 0) {
    const diff = Math.abs(cand.durationSec - expectedDur);
    if (diff <= 6) score += 32;
    else if (diff <= 15) score += 20;
    else if (diff <= 30) score += 8;
    else if (diff > 90) score -= 45;
    else if (diff > 50) score -= 22;
    if (expectedDur < 420 && cand.durationSec > 720) score -= 75;
    if (cand.durationSec < 40 && expectedDur > 90) score -= 60;
  } else if (cand.durationSec > 900) {
    score -= 50;
  }

  if (normChannel.endsWith(' topic')) score += 16;
  if (normVidTitle.includes('official audio') || normVidTitle.includes('provided to youtube')) score += 14;
  else if (normVidTitle.includes('audio') || normVidTitle.includes('lyrics')) score += 6;

  const rawTargetNorm = normalizeLocalMatch(`${targetTitle} ${targetArtist}`);
  const paddedCombined = ` ${combinedNorm} `;
  const paddedTarget = ` ${rawTargetNorm} `;

  // Foreign script mismatch protection (blocks Tamil/Telugu/Arabic/Korean/Japanese/Cyrillic streams for Latin/Hinglish queries)
  const FOREIGN_SCRIPT_RE = /[\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F\u0980-\u09FF\u0A80-\u0AFF\u0600-\u06FF\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;
  const rawTargetText = `${targetTitle || ''} ${targetArtist || ''}`;
  const rawCandText = `${cand.videoTitle || ''} ${cand.channelName || ''}`;
  if (!FOREIGN_SCRIPT_RE.test(rawTargetText) && FOREIGN_SCRIPT_RE.test(rawCandText)) {
    score -= 110;
  }

  for (const lang of LOCAL_LANGUAGE_DUB_PENALTIES) {
    if (paddedCombined.includes(` ${lang} `) && !paddedTarget.includes(` ${lang} `)) {
      score -= 95;
    }
  }

  for (const mod of LOCAL_MODIFIER_PENALTIES) {
    if (paddedCombined.includes(` ${mod} `) && !paddedTarget.includes(` ${mod} `)) {
      score -=
        mod === 'shorts' ||
        mod === 'reaction' ||
        mod === 'karaoke' ||
        mod === 'type beat' ||
        mod === 'teaser' ||
        mod === 'trailer' ||
        mod === 'jukebox' ||
        mod === '1 hour'
          ? 48
          : 26;
    }
  }
  return score;
}

function scoreSaavnCandidateLocal(cand, targetTitle, targetArtist, targetDurationSec) {
  let score = scoreLocalStreamCandidate(
    {
      videoId: 'saavn',
      videoTitle: `${cand.name || ''}${cand.language ? ` ${cand.language}` : ''}`.trim(),
      channelName: cand.artists || '',
      durationSec: cand.durationSec || 0,
    },
    targetTitle,
    targetArtist,
    targetDurationSec
  );
  if (cand.durationSec > 0 && cand.durationSec < 45 && (targetDurationSec || 120) > 60) {
    score -= 90;
  }
  const paddedCand = ` ${normalizeLocalMatch(`${cand.name || ''} ${cand.language || ''}`)} `;
  const paddedTarget = ` ${normalizeLocalMatch(`${targetTitle || ''} ${targetArtist || ''}`)} `;
  const hasWrongLangDub = LOCAL_LANGUAGE_DUB_PENALTIES.some(
    (lang) => paddedCand.includes(` ${lang} `) && !paddedTarget.includes(` ${lang} `)
  );
  if (!hasWrongLangDub) {
    const cleanCandName = normalizeLocalMatch(
      String(cand.name || '').replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
    );
    const cleanTargetName = normalizeLocalMatch(
      String(targetTitle || '').replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
    );
    if (cleanCandName && cleanTargetName && cleanCandName === cleanTargetName) {
      score += 24;
    }
  }
  return score;
}

const localDirectAudioCache = new Map();

async function resolveDirectFullAudioUrlLocal(title, artist, rawVid, durationSec = 0, bypassCache = false) {
  const cleanDuration = Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : 0;
  const cacheKey = `${String(title || '').toLowerCase()}::${String(artist || '').toLowerCase()}::${rawVid || ''}::${cleanDuration}`;
  if (!bypassCache) {
    const cached = localDirectAudioCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 15 * 60 * 1000) {
      return { url: cached.url, mimeType: cached.mimeType, source: cached.source };
    }
  }

  const save = (entry) => {
    localDirectAudioCache.set(cacheKey, { ...entry, cachedAt: Date.now() });
    if (localDirectAudioCache.size > 220) {
      const first = localDirectAudioCache.keys().next().value;
      if (first) localDirectAudioCache.delete(first);
    }
    return entry;
  };

  if (title) {
    const isLabelChannel =
      /\b(records|music|official|vevo|topic|lyrics|studios?|entertainment|series|sony|zee|yrf|tips|saregama|7clouds|vibes|tv|channel|media|hits|audio|video)\b/i.test(
        artist || ''
      ) || !artist || artist.toLowerCase() === 'unknown artist';
    let effTitle = String(title)
      .replace(/[•|].*$/g, ' ')
      .replace(/\((?:official|full|lyric|lyrics|audio|video|hd|hq|4k|from\s+[^)]+)[^)]*\)/gi, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\b(?:official\s+(?:music\s+)?(?:video|audio)|full\s+song|lyrical\s+video|lyric\s+video)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    let effArtist = artist || '';
    if (effTitle.includes(' - ')) {
      const parts = effTitle.split(' - ').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        if (isLabelChannel) {
          effTitle = parts[0];
          effArtist = parts[1];
        } else {
          effTitle = parts[0];
        }
      }
    }
    if (!effTitle) effTitle = title;

    const queries = [];
    if (effArtist && !isLabelChannel) queries.push(`${effTitle} ${effArtist}`.trim());
    else if (effArtist && effArtist !== artist) queries.push(`${effTitle} ${effArtist}`.trim());
    if (!queries.includes(effTitle)) queries.push(effTitle);

    for (const q of queries) {
      for (const ep of [
        `https://saavn.dev/api/search/songs?query=${encodeURIComponent(q)}&limit=8`,
        `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(q)}&limit=8`,
      ]) {
        try {
          const sr = await fetch(ep, { signal: AbortSignal.timeout(4800) });
          if (!sr.ok) continue;
          const sj = await sr.json();
          const list = Array.isArray(sj?.data?.results) ? sj.data.results : [];
          let bestItem = null;
          let bestScore = -999;
          for (const item of list) {
            const rawName = String(item.name || '')
              .replace(/&quot;/g, '"')
              .replace(/&amp;/g, '&')
              .replace(/&#039;/g, "'");
            const artStr = Array.isArray(item.artists?.primary)
              ? item.artists.primary.map((a) => a.name).filter(Boolean).join(', ')
              : String(item.primaryArtists || '');
            const sc = scoreSaavnCandidateLocal(
              {
                name: rawName,
                artists: artStr,
                language: String(item.language || ''),
                durationSec: Number(item.duration) || 0,
              },
              effTitle,
              isLabelChannel && effArtist === artist ? '' : effArtist,
              cleanDuration
            );
            if (sc > bestScore) {
              bestScore = sc;
              bestItem = item;
            }
          }
          if (bestItem && bestScore >= 65) {
            const dlList = Array.isArray(bestItem.downloadUrl) ? bestItem.downloadUrl : [];
            const dlUrl = dlList[dlList.length - 1]?.url || dlList[dlList.length - 1]?.link;
            if (dlUrl && /^https?:\/\//i.test(dlUrl)) {
              return save({ url: dlUrl, mimeType: 'audio/mp4', source: 'saavn' });
            }
          }
        } catch {
          // Try next source
        }
      }
    }
  }

  let videoId = /^[a-zA-Z0-9_-]{11}$/.test(rawVid || '') ? rawVid : '';
  if (!videoId && title) {
    const r = await resolvePlayableStream(title, artist, cleanDuration);
    videoId = r.ok ? r.videoId : '';
  }

  if (videoId) {
    const clients = [
      {
        clientName: 'IOS',
        clientVersion: '19.45.4',
        deviceModel: 'iPhone16,2',
        userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1 like Mac OS X;)',
      },
      {
        clientName: 'ANDROID',
        clientVersion: '19.44.38',
        androidSdkVersion: 34,
        userAgent: 'com.google.android.youtube/19.44.38 (Linux; U; Android 14) gzip',
      },
    ];
    for (const cli of clients) {
      try {
        const itResp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': cli.userAgent },
          body: JSON.stringify({
            videoId,
            context: {
              client: {
                clientName: cli.clientName,
                clientVersion: cli.clientVersion,
                ...(cli.deviceModel ? { deviceModel: cli.deviceModel } : {}),
                ...(cli.androidSdkVersion ? { androidSdkVersion: cli.androidSdkVersion } : {}),
                hl: 'en',
                gl: 'US',
              },
            },
          }),
          signal: AbortSignal.timeout(6500),
        });
        if (!itResp.ok) continue;
        const itJson = await itResp.json();
        const fmts = (itJson?.streamingData?.adaptiveFormats || [])
          .filter((f) => typeof f.url === 'string' && /^audio\//i.test(f.mimeType || ''))
          .sort(
            (a, b) =>
              ((b.mimeType || '').includes('mp4') ? 1 : 0) - ((a.mimeType || '').includes('mp4') ? 1 : 0) ||
              (b.bitrate || 0) - (a.bitrate || 0)
          );
        if (fmts[0]?.url) {
          const safeMime = (fmts[0].mimeType || 'audio/mp4').split(';')[0].trim();
          return save({ url: fmts[0].url, mimeType: safeMime, source: `innertube:${cli.clientName}` });
        }
      } catch {
        // Next client
      }
    }

    for (const host of [
      'https://pipedapi.kavin.rocks',
      'https://pipedapi.adminforge.de',
      'https://api.piped.private.coffee',
    ]) {
      try {
        const pr = await fetch(`${host}/streams/${encodeURIComponent(videoId)}`, {
          signal: AbortSignal.timeout(5000),
        });
        if (!pr.ok) continue;
        const pj = await pr.json();
        const streams = (pj.audioStreams || [])
          .filter((s) => typeof s.url === 'string')
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        const best = streams.find((s) => (s.mimeType || '').includes('mp4')) || streams[0];
        if (best?.url) {
          const safeMime = (best.mimeType || 'audio/mp4').split(';')[0].trim();
          return save({ url: best.url, mimeType: safeMime, source: 'piped' });
        }
      } catch {
        // Next mirror
      }
    }
  }

  return null;
}

async function resolvePlayableStream(title, artist, durationSec = 0) {
  const cleanDuration = Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : 0;
  const key = `v2::${title.toLowerCase()}::${artist.toLowerCase()}::${cleanDuration}`;
  const cached = streamCache.get(key);
  if (cached && Date.now() - cached.cachedAt < 6 * 60 * 60 * 1000) {
    return {
      ok: true,
      videoId: cached.videoId,
      videoIds: cached.videoIds || [cached.videoId],
      coverUrl: cached.coverUrl,
    };
  }

  const hasArtist = Boolean(artist && artist.toLowerCase() !== 'unknown artist');
  const primaryQuery = hasArtist ? `${title} ${artist} official audio` : `${title} official audio`;
  const fallbackQuery = hasArtist ? `${title} ${artist} topic` : `${title} audio`;

  const fetchCandidates = async (q) => {
    try {
      const resp = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
        { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(8000) }
      );
      if (!resp.ok) return [];
      const html = await resp.text();
      return extractYouTubeCandidatesLocal(html, 16);
    } catch {
      return [];
    }
  };

  const candMap = new Map();
  const evaluate = (list) => {
    for (const c of list) {
      const s = scoreLocalStreamCandidate(c, title, artist, cleanDuration);
      const prev = candMap.get(c.videoId);
      if (!prev || s > prev.score) candMap.set(c.videoId, { vid: c.videoId, score: s });
    }
  };

  evaluate(await fetchCandidates(primaryQuery));
  const bestScore = Math.max(-999, ...Array.from(candMap.values()).map((v) => v.score));
  if (bestScore < 55) {
    evaluate(await fetchCandidates(fallbackQuery));
  }

  const sorted = Array.from(candMap.values()).sort((a, b) => b.score - a.score);
  const videoIds = sorted.map((s) => s.vid).slice(0, 6);
  const videoId = videoIds[0] || '';
  if (!videoId) {
    return { ok: false, status: 404, error: `No playable audio stream matched "${title}".` };
  }
  const coverUrl = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
  streamCache.set(key, { videoId, videoIds, coverUrl, cachedAt: Date.now() });
  return { ok: true, videoId, videoIds, coverUrl };
}

async function extractExternalPlaylistLocal(rawUrl) {
  let cleanInput = String(rawUrl || '').trim();
  const spUriMatch = /^spotify:(?:user:[^:]+:)?(playlist|album|track|artist|user):([a-zA-Z0-9_.-]{4,80})$/i.exec(
    cleanInput
  );
  if (spUriMatch) {
    cleanInput = `https://open.spotify.com/${spUriMatch[1].toLowerCase()}/${spUriMatch[2]}`;
  }
  if (cleanInput && !/^https?:\/\//i.test(cleanInput) && /^(open\.spotify\.com|play\.spotify\.com|spotify\.link|spoti\.fi|spotify\.app\.link|(www\.|m\.|music\.)?youtube\.com|youtu\.be)\//i.test(cleanInput)) {
    cleanInput = `https://${cleanInput}`;
  }
  let parsed;
  try {
    parsed = new URL(cleanInput);
  } catch {
    return { ok: false, status: 400, error: 'Please paste a valid https:// Spotify or YouTube Music URL.' };
  }

  // Follow Spotify short share links (spotify.link / spoti.fi) to full open.spotify.com URL
  if (/^(spotify\.link|spoti\.fi|spotify\.app\.link)$/i.test(parsed.hostname)) {
    try {
      const redir = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'follow',
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(8000),
      });
      if (redir.url) {
        parsed = new URL(redir.url);
      }
    } catch {
      // Fall through to normal parser
    }
  }

  const host = parsed.hostname.toLowerCase();
  const tracks = [];
  let title = 'Imported Playlist';
  let coverUrl = '';
  let source = 'spotify';

  try {
    if (host.includes('youtube.com') || host === 'youtu.be') {
      source = 'youtube';
      const listId = parsed.searchParams.get('list');
      const videoId = parsed.searchParams.get('v') || (host === 'youtu.be' ? parsed.pathname.slice(1) : '');

      if (listId) {
        const resp = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`, {
          headers: BROWSER_HEADERS,
          signal: AbortSignal.timeout(9000),
        });
        if (resp.ok) {
          const html = await resp.text();
          const tMatch = /<meta property="og:title" content="([^"]+)"/i.exec(html);
          if (tMatch?.[1]) title = tMatch[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'");
          const iMatch = /<meta property="og:image" content="([^"]+)"/i.exec(html);
          if (iMatch?.[1]) coverUrl = iMatch[1];

          const matches = Array.from(
            html.matchAll(
              /"playlistVideoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"[\s\S]{0,1400}?"title":\{"runs":\[\{"text":"([^"]+)"\}/g
            )
          ).slice(0, 50);

          for (let i = 0; i < matches.length; i++) {
            const vid = matches[i][1];
            const cleaned = cleanTrackMeta(matches[i][2].replace(/\\u0026/g, '&'), '');
            tracks.push({
              id: `yt_${vid}`,
              title: cleaned.title,
              artist: cleaned.artist,
              album: title,
              genre: 'Pop',
              durationSec: 210,
              coverUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              audioType: 'youtube',
              audioUrl: `https://www.youtube.com/watch?v=${vid}`,
              chunkCount: 0,
              mimeType: 'audio/mpeg',
              fileSizeBytes: 0,
              uploaderUid: 'yt_sync',
              uploaderName: 'YT Music Sync',
              isPublic: false,
              playCount: 0,
              createdAtMs: Date.now() - i * 300,
              youtubeVideoId: vid,
              externalSource: 'youtube',
            });
          }
        }
      } else if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        const oembed = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
          { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7000) }
        );
        if (oembed.ok) {
          const meta = await oembed.json();
          const cleaned = cleanTrackMeta(meta.title || 'YouTube Track', meta.author_name || '');
          title = cleaned.title;
          coverUrl = meta.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
          tracks.push({
            id: `yt_${videoId}`,
            title: cleaned.title,
            artist: cleaned.artist,
            album: 'YouTube Music',
            genre: 'Pop',
            durationSec: 210,
            coverUrl,
            audioType: 'youtube',
            audioUrl: `https://www.youtube.com/watch?v=${videoId}`,
            chunkCount: 0,
            mimeType: 'audio/mpeg',
            fileSizeBytes: 0,
            uploaderUid: 'yt_sync',
            uploaderName: 'YT Music Sync',
            isPublic: false,
            playCount: 0,
            createdAtMs: Date.now(),
            youtubeVideoId: videoId,
            externalSource: 'youtube',
          });
        }
      }
    } else if (host === 'open.spotify.com' || host === 'play.spotify.com') {
      source = 'spotify';
      const pathMatch = /^\/(?:intl-[a-z-]+\/)?(playlist|album|track|artist)\/([a-zA-Z0-9]+)/i.exec(parsed.pathname);
      if (pathMatch) {
        const spType = pathMatch[1].toLowerCase();
        const spId = pathMatch[2];
        const canonicalSpotifyUrl = `https://open.spotify.com/${spType}/${spId}`;

        const pushSpotifyEntityTracks = (entity) => {
          if (!entity || typeof entity !== 'object') return;
          title = sanitizeText(entity.name || entity.title || title || 'Spotify Playlist', 120);
          const imgs = entity.coverArt?.sources || entity.visualIdentity?.image || entity.images || [];
          if (Array.isArray(imgs) && imgs[0]?.url && !coverUrl) coverUrl = imgs[0].url;
          const list = Array.isArray(entity.trackList) ? entity.trackList : [];
          if (list.length > 0) {
            list.slice(0, 60).forEach((item, i) => {
              const cleaned = cleanTrackMeta(item.title || item.name || '', item.subtitle || '');
              tracks.push({
                id: `sp_${spId}_${i}`,
                title: cleaned.title,
                artist: cleaned.artist,
                album: title,
                genre: 'Pop',
                durationSec: item.duration ? Math.max(15, Math.round(item.duration / 1000)) : 200,
                coverUrl,
                audioType: 'youtube',
                audioUrl: '',
                chunkCount: 0,
                mimeType: 'audio/mpeg',
                fileSizeBytes: 0,
                uploaderUid: 'spotify_sync',
                uploaderName: 'Spotify Sync',
                isPublic: false,
                playCount: 0,
                createdAtMs: Date.now() - i * 300,
                externalSource: 'spotify',
              });
            });
          } else if (spType === 'track') {
            const artists =
              (entity.artists || []).map((a) => a.name).filter(Boolean).join(', ') ||
              sanitizeText(entity.subtitle || '', 100) ||
              'Spotify Artist';
            const cleaned = cleanTrackMeta(entity.name || entity.title || '', artists);
            tracks.push({
              id: `sp_${spId}`,
              title: cleaned.title,
              artist: cleaned.artist,
              album: 'Spotify Single',
              genre: 'Pop',
              durationSec: entity.duration ? Math.max(15, Math.round(entity.duration / 1000)) : 200,
              coverUrl,
              audioType: 'youtube',
              audioUrl: '',
              chunkCount: 0,
              mimeType: 'audio/mpeg',
              fileSizeBytes: 0,
              uploaderUid: 'spotify_sync',
              uploaderName: 'Spotify Sync',
              isPublic: false,
              playCount: 0,
              createdAtMs: Date.now(),
              externalSource: 'spotify',
            });
          }
        };

        // Strategy 1: Embed HTML (__NEXT_DATA__ or base64 initial-state)
        try {
          const embedResp = await fetch(`https://open.spotify.com/embed/${spType}/${spId}`, {
            headers: BROWSER_HEADERS,
            signal: AbortSignal.timeout(9000),
          });
          if (embedResp.ok) {
            const html = await embedResp.text();
            const nextDataMatch = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/i.exec(html);
            if (nextDataMatch?.[1]) {
              try {
                const nextData = JSON.parse(nextDataMatch[1]);
                const entity = nextData?.props?.pageProps?.state?.data?.entity;
                pushSpotifyEntityTracks(entity);
              } catch {
                // Fall through to Strategy 1B
              }
            }

            if (tracks.length === 0) {
              const initStateMatch = /<script id="initial-state"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
              if (initStateMatch?.[1]) {
                try {
                  const decoded = Buffer.from(initStateMatch[1].trim(), 'base64').toString('utf8');
                  const parsedState = JSON.parse(decoded);
                  const entity =
                    parsedState?.data?.entity ||
                    parsedState?.entities?.items?.[Object.keys(parsedState?.entities?.items || {})[0]];
                  pushSpotifyEntityTracks(entity);
                } catch {
                  // Fall through to Strategy 2
                }
              }
            }
          }
        } catch {
          // Continue to Strategy 2
        }

        // Strategy 2: Official Spotify oEmbed + Public Page Meta / Track-Link fallback
        if (tracks.length === 0) {
          try {
            const oembedResp = await fetch(
              `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalSpotifyUrl)}`,
              { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7000) }
            );
            if (oembedResp.ok) {
              const meta = await oembedResp.json();
              if (meta?.title) title = sanitizeText(meta.title, 120);
              if (meta?.thumbnail_url && !coverUrl) coverUrl = meta.thumbnail_url;
            }
          } catch {
            // Continue to page HTML meta check
          }

          try {
            const pageResp = await fetch(canonicalSpotifyUrl, {
              headers: BROWSER_HEADERS,
              signal: AbortSignal.timeout(9000),
            });
            if (pageResp.ok) {
              const pageHtml = await pageResp.text();
              const ogTitle = /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i.exec(pageHtml)?.[1];
              const ogDesc = /<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i.exec(pageHtml)?.[1];
              const ogImg = /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(pageHtml)?.[1];
              if (ogTitle && title === 'Imported Playlist') {
                title = sanitizeText(ogTitle.replace(/&amp;/g, '&').replace(/&#39;/g, "'"), 120);
              }
              if (ogImg && !coverUrl) coverUrl = ogImg;

              if (spType === 'track' && (ogTitle || title !== 'Imported Playlist')) {
                const rawTitle = (ogTitle || title).replace(/&amp;/g, '&').replace(/&#39;/g, "'");
                const artistFromDesc = ogDesc
                  ? sanitizeText(ogDesc.split('·')[0] || '', 100)
                  : '';
                const cleaned = cleanTrackMeta(rawTitle, artistFromDesc);
                tracks.push({
                  id: `sp_${spId}`,
                  title: cleaned.title,
                  artist: cleaned.artist,
                  album: 'Spotify Single',
                  genre: 'Pop',
                  durationSec: 200,
                  coverUrl,
                  audioType: 'youtube',
                  audioUrl: '',
                  chunkCount: 0,
                  mimeType: 'audio/mpeg',
                  fileSizeBytes: 0,
                  uploaderUid: 'spotify_sync',
                  uploaderName: 'Spotify Sync',
                  isPublic: false,
                  playCount: 0,
                  createdAtMs: Date.now(),
                  externalSource: 'spotify',
                });
              } else {
                const songUrls = Array.from(
                  new Set(
                    Array.from(
                      pageHtml.matchAll(/<meta[^>]+name="music:song"[^>]+content="https:\/\/open\.spotify\.com\/track\/([a-zA-Z0-9]+)"/gi),
                      (m) => m[1]
                    )
                  )
                ).slice(0, 12);

                const songMetas = await Promise.all(
                  songUrls.map(async (tid, idx) => {
                    try {
                      const oe = await fetch(
                        `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${tid}`)}`,
                        { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(5000) }
                      );
                      if (!oe.ok) return null;
                      const j = await oe.json();
                      if (!j?.title) return null;
                      const cleaned = cleanTrackMeta(j.title, '');
                      return {
                        id: `sp_${tid}`,
                        title: cleaned.title,
                        artist: cleaned.artist,
                        album: title,
                        genre: 'Pop',
                        durationSec: 200,
                        coverUrl: j.thumbnail_url || coverUrl,
                        audioType: 'youtube',
                        audioUrl: '',
                        chunkCount: 0,
                        mimeType: 'audio/mpeg',
                        fileSizeBytes: 0,
                        uploaderUid: 'spotify_sync',
                        uploaderName: 'Spotify Sync',
                        isPublic: false,
                        playCount: 0,
                        createdAtMs: Date.now() - idx * 300,
                        externalSource: 'spotify',
                      };
                    } catch {
                      return null;
                    }
                  })
                );
                for (const t of songMetas) {
                  if (t) tracks.push(t);
                }
              }
            }
          } catch {
            // Fall through to helpful error
          }
        }
      }
    } else {
      return {
        ok: false,
        status: 400,
        error: 'Paste a public Spotify (open.spotify.com) or YouTube Music (music.youtube.com) link.',
      };
    }

    if (tracks.length === 0) {
      return {
        ok: false,
        status: 404,
        error: 'Could not read tracks from that link. Make sure the playlist is Public, or use "Login & Connect Spotify" above for Private playlists & Liked Songs!',
      };
    }

    return {
      ok: true,
      playlist: {
        id: `ext_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        source,
        sourceUrl: parsed.toString(),
        title,
        coverUrl,
        tracks,
        importedAtMs: Date.now(),
      },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Could not reach Spotify/YouTube right now. Check your internet connection.',
    };
  }
}

async function fetchLyricsLocal(title, artist) {
  try {
    const q = new URLSearchParams({ track_name: title, artist_name: artist });
    const r = await fetch(`https://lrclib.net/api/get?${q.toString()}`, {
      headers: { 'User-Agent': 'AXIAR-Desktop/7.0' },
      signal: AbortSignal.timeout(7000),
    });
    if (r.ok) {
      const data = await r.json();
      if (data.syncedLyrics || data.plainLyrics) {
        return {
          found: true,
          syncedLyrics: data.syncedLyrics || null,
          plainLyrics: data.plainLyrics || null,
          source: 'LRCLIB',
        };
      }
    }
    const sr = await fetch(
      `https://lrclib.net/api/search?q=${encodeURIComponent(`${title} ${artist}`.trim())}`,
      { headers: { 'User-Agent': 'AXIAR-Desktop/7.0' }, signal: AbortSignal.timeout(7000) }
    );
    if (sr.ok) {
      const arr = await sr.json();
      const best = Array.isArray(arr) ? arr.find((x) => x.syncedLyrics || x.plainLyrics) : null;
      if (best) {
        return {
          found: true,
          syncedLyrics: best.syncedLyrics || null,
          plainLyrics: best.plainLyrics || null,
          source: 'LRCLIB',
        };
      }
    }
  } catch {
    // Ignore lyrics lookup errors
  }
  return { found: false, syncedLyrics: null, plainLyrics: null, source: null };
}

async function probeLiveAuthBaseUrl(candidates) {
  const unique = Array.from(
    new Set(
      (Array.isArray(candidates) ? candidates : [])
        .map((u) => String(u || '').trim().replace(/\/+$/, ''))
        .filter((u) => /^https?:\/\//i.test(u))
    )
  );
  for (const base of unique) {
    try {
      const resp = await fetch(`${base}/?axiarDesktopAuth=1&probe=1`, {
        method: 'GET',
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(3500),
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || !ct.includes('text/html')) continue;
      // Reject redirects to Google Accounts or AI Studio interstitial login screens
      if (resp.url && !resp.url.startsWith(base)) continue;
      const body = await resp.text();
      if (/error:\s*page not found|404 not found/i.test(body)) continue;
      if (body.includes('id="root"') && /axiar/i.test(body)) {
        return base;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function searchGlobalAlbumsLocal(query, rawLanguages = '') {
  const langs = parseLocalLanguages(rawLanguages);
  const storefront = getLocalStorefront(langs);
  const cacheKey = `${storefront}:${query.toLowerCase()}`;
  const cached = localAlbumSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < 15 * 60 * 1000) {
    return cached.albums;
  }
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=${encodeURIComponent(storefront)}&media=music&entity=album&limit=24`;
    const r = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(4800) });
    if (!r.ok) return [];
    const data = await r.json();
    const seen = new Set();
    const albums = [];
    for (const item of Array.isArray(data?.results) ? data.results : []) {
      if (!item.collectionId || !item.collectionName) continue;
      const key = String(item.collectionId);
      if (seen.has(key)) continue;
      seen.add(key);
      albums.push({
        id: `alb_it_${item.collectionId}`,
        externalAlbumId: String(item.collectionId),
        title: sanitizeText(item.collectionName, 120) || 'Untitled Album',
        artist: sanitizeText(item.artistName, 100) || 'Unknown Artist',
        coverUrl:
          typeof item.artworkUrl100 === 'string'
            ? item.artworkUrl100.replace('100x100bb', '600x600bb')
            : '',
        releaseYear: typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 4) : undefined,
        genre: normalizeGenre(item.primaryGenreName),
        trackCount: Math.max(1, Number(item.trackCount) || 1),
        source: 'global',
        sourceUrl: item.collectionViewUrl || undefined,
        tracks: [],
      });
    }
    localAlbumSearchCache.set(cacheKey, { albums, cachedAt: Date.now() });
    if (localAlbumSearchCache.size > 100) {
      const firstKey = localAlbumSearchCache.keys().next().value;
      if (firstKey) localAlbumSearchCache.delete(firstKey);
    }
    return albums;
  } catch {
    return [];
  }
}

async function lookupAlbumTracksLocal(albumId, fallbackTitle = '', fallbackArtist = '') {
  const cleanId = String(albumId || '').replace(/[^0-9]/g, '');
  const cleanFallbackTitle = sanitizeText(fallbackTitle, 140);
  const cleanFallbackArtist = sanitizeText(fallbackArtist, 120);
  if (!cleanId && !cleanFallbackTitle) return null;

  const fetchItunesLookup = async (id, country) => {
    try {
      const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&entity=song&limit=60&country=${country}`;
      const r = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7000) });
      if (!r.ok) return [];
      const data = await r.json();
      return Array.isArray(data?.results) ? data.results : [];
    } catch {
      return [];
    }
  };

  const fetchItunesSearch = async (term, entity, country, limit = 16) => {
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=${entity}&limit=${limit}&country=${country}`;
      const r = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7000) });
      if (!r.ok) return [];
      const data = await r.json();
      return Array.isArray(data?.results) ? data.results : [];
    } catch {
      return [];
    }
  };

  const cleanMatchText = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/\b(ep|single|album|deluxe|edition|explicit)\b/g, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const mapRowsToTracks = (rows, resolvedId, albTitle, albCover, meta) =>
    rows
      .filter((x) => x.wrapperType === 'track' && x.kind === 'song' && x.trackName)
      .map((x, idx) => ({
        id: `alb_tr_${x.trackId || `${resolvedId || 'alb'}_${idx}`}`,
        title: sanitizeText(x.trackName, 140) || `Track ${idx + 1}`,
        artist: sanitizeText(x.artistName || meta?.artistName || cleanFallbackArtist, 120) || 'Unknown Artist',
        album: sanitizeText(x.collectionName, 120) || albTitle,
        genre: normalizeGenre(x.primaryGenreName || meta?.primaryGenreName),
        durationSec:
          typeof x.trackTimeMillis === 'number' && x.trackTimeMillis > 5000
            ? Math.max(15, Math.min(1800, Math.round(x.trackTimeMillis / 1000)))
            : 210,
        coverUrl:
          (typeof x.artworkUrl100 === 'string' ? x.artworkUrl100.replace('100x100bb', '600x600bb') : albCover) ||
          albCover,
        audioType: 'youtube',
        audioUrl: '',
        chunkCount: 0,
        mimeType: 'audio/mpeg',
        fileSizeBytes: 0,
        uploaderUid: 'global_album',
        uploaderName: 'Global Catalog',
        isPublic: true,
        playCount: 0,
        createdAtMs: Date.now() - idx * 100,
      }));

  try {
    let resolvedId = cleanId;
    let rows = [];
    if (resolvedId) {
      const [inRows, usRows] = await Promise.all([
        fetchItunesLookup(resolvedId, 'IN'),
        fetchItunesLookup(resolvedId, 'US'),
      ]);
      const inSongs = inRows.filter((x) => x.wrapperType === 'track' && x.kind === 'song');
      const usSongs = usRows.filter((x) => x.wrapperType === 'track' && x.kind === 'song');
      rows = inSongs.length >= usSongs.length ? inRows : usRows;
    }

    let meta = rows.find((x) => x.wrapperType === 'collection');
    let albumTitle = sanitizeText(meta?.collectionName, 120) || cleanFallbackTitle || 'Album';
    let albumArtist = sanitizeText(meta?.artistName, 100) || cleanFallbackArtist || '';
    let albumCover =
      typeof meta?.artworkUrl100 === 'string' ? meta.artworkUrl100.replace('100x100bb', '600x600bb') : '';
    let tracks = mapRowsToTracks(rows, resolvedId, albumTitle, albumCover, meta);

    if (tracks.length === 0 && (cleanFallbackTitle || albumTitle)) {
      const strippedTitle = (cleanFallbackTitle || albumTitle).replace(/\s*[-–—]\s*(EP|Single)\b/i, '').trim();
      const primaryArt = (cleanFallbackArtist || albumArtist).split(/[,&]|feat\.|ft\./i)[0]?.trim() || '';
      const searchTerm = [strippedTitle, primaryArt].filter(Boolean).join(' ').trim();
      if (searchTerm.length >= 2) {
        const [inAlbs, usAlbs] = await Promise.all([
          fetchItunesSearch(searchTerm, 'album', 'IN', 10),
          fetchItunesSearch(searchTerm, 'album', 'US', 10),
        ]);
        const targetNorm = cleanMatchText(strippedTitle);
        const candidates = [...inAlbs, ...usAlbs].filter((a) => a.collectionId && a.collectionName);
        const bestAlb =
          candidates.find((a) => {
            const cNorm = cleanMatchText(a.collectionName);
            return cNorm === targetNorm || cNorm.includes(targetNorm) || targetNorm.includes(cNorm);
          }) || candidates[0];

        if (bestAlb?.collectionId && String(bestAlb.collectionId) !== resolvedId) {
          resolvedId = String(bestAlb.collectionId);
          const [inRows2, usRows2] = await Promise.all([
            fetchItunesLookup(resolvedId, 'IN'),
            fetchItunesLookup(resolvedId, 'US'),
          ]);
          const inSongs2 = inRows2.filter((x) => x.wrapperType === 'track' && x.kind === 'song');
          const usSongs2 = usRows2.filter((x) => x.wrapperType === 'track' && x.kind === 'song');
          const bestRows2 = inSongs2.length >= usSongs2.length ? inRows2 : usRows2;
          meta = bestRows2.find((x) => x.wrapperType === 'collection') || bestAlb;
          albumTitle = sanitizeText(meta.collectionName, 120) || albumTitle;
          albumArtist = sanitizeText(meta.artistName, 100) || albumArtist;
          albumCover =
            typeof meta.artworkUrl100 === 'string' ? meta.artworkUrl100.replace('100x100bb', '600x600bb') : albumCover;
          tracks = mapRowsToTracks(bestRows2, resolvedId, albumTitle, albumCover, meta);
        }

        if (tracks.length === 0) {
          const [inSongsRes, usSongsRes] = await Promise.all([
            fetchItunesSearch(searchTerm, 'song', 'IN', 20),
            fetchItunesSearch(searchTerm, 'song', 'US', 20),
          ]);
          const seen = new Set();
          const uniqueRows = [...inSongsRes, ...usSongsRes].filter((r) => {
            const k = String(r.trackId || `${r.trackName}_${r.artistName}`);
            if (seen.has(k)) return false;
            seen.add(k);
            return Boolean(r.trackName);
          });
          const matching = uniqueRows.filter((r) => {
            const colNorm = cleanMatchText(r.collectionName);
            return targetNorm && colNorm && (colNorm.includes(targetNorm) || targetNorm.includes(colNorm));
          });
          const chosen = matching.length > 0 ? matching : uniqueRows.slice(0, 12);
          if (chosen.length > 0) {
            tracks = mapRowsToTracks(
              chosen.map((r) => ({ ...r, wrapperType: 'track', kind: 'song' })),
              resolvedId || 'search',
              albumTitle,
              albumCover,
              meta
            );
          }
        }

        if (tracks.length === 0) {
          try {
            const svSearch = await fetch(
              `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&p=1&q=${encodeURIComponent(searchTerm)}&_format=json&_marker=0&api_version=4&ctx=web6dot0`,
              { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(6000) }
            );
            if (svSearch.ok) {
              const sData = await svSearch.json();
              const firstAlb = Array.isArray(sData?.results) ? sData.results[0] : null;
              if (firstAlb?.id) {
                const detailResp = await fetch(
                  `https://www.jiosaavn.com/api.php?__call=content.getAlbumDetails&albumid=${encodeURIComponent(firstAlb.id)}&_format=json&_marker=0&api_version=4&ctx=web6dot0`,
                  { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(6000) }
                );
                if (detailResp.ok) {
                  const detail = await detailResp.json();
                  const saavnSongs = Array.isArray(detail?.list) ? detail.list : [];
                  if (saavnSongs.length > 0) {
                    albumCover = albumCover || String(detail.image || firstAlb.image || '').replace('150x150', '500x500');
                    tracks = saavnSongs.map((s, idx) => {
                      const artists = (s.more_info?.artistMap?.primary_artists || [])
                        .map((a) => a.name)
                        .filter(Boolean)
                        .join(', ');
                      const dur = Number(s.more_info?.duration) || 195;
                      return {
                        id: `alb_sv_${s.id || `${firstAlb.id}_${idx}`}`,
                        title: sanitizeText(String(s.title || `Track ${idx + 1}`).replace(/&quot;/g, '"').replace(/&amp;/g, '&'), 140),
                        artist: sanitizeText(artists || albumArtist || cleanFallbackArtist, 120) || 'Unknown Artist',
                        album: sanitizeText(s.more_info?.album || albumTitle, 120) || albumTitle,
                        genre: 'Hip-Hop',
                        durationSec: Math.max(20, Math.min(1200, dur)),
                        coverUrl: String(s.image || albumCover || '').replace('150x150', '500x500'),
                        audioType: 'youtube',
                        audioUrl: '',
                        chunkCount: 0,
                        mimeType: 'audio/mpeg',
                        fileSizeBytes: 0,
                        uploaderUid: 'global_album',
                        uploaderName: 'Global Catalog',
                        isPublic: true,
                        playCount: 0,
                        createdAtMs: Date.now() - idx * 100,
                      };
                    });
                  }
                }
              }
            }
          } catch {
            // ignore JioSaavn fallback errors
          }
        }
      }
    }

    const resolvedArtist = albumArtist || tracks[0]?.artist || cleanFallbackArtist || 'Unknown Artist';

    let moreByArtist = [];
    try {
      const primaryArtist = resolvedArtist.split(/[,&]|feat\.|ft\./i)[0]?.trim() || resolvedArtist;
      if (primaryArtist && primaryArtist.toLowerCase() !== 'various artists' && primaryArtist.toLowerCase() !== 'unknown artist') {
        const discUrl = meta?.artistId
          ? `https://itunes.apple.com/lookup?id=${encodeURIComponent(String(meta.artistId))}&entity=album&limit=14&country=IN`
          : `https://itunes.apple.com/search?term=${encodeURIComponent(primaryArtist)}&media=music&entity=album&limit=14&country=IN`;
        const discResp = await fetch(discUrl, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(5500) });
        if (discResp.ok) {
          const discData = await discResp.json();
          const seenDisc = new Set([resolvedId]);
          for (const item of Array.isArray(discData?.results) ? discData.results : []) {
            if (!item.collectionId || !item.collectionName) continue;
            const cid = String(item.collectionId);
            if (seenDisc.has(cid)) continue;
            seenDisc.add(cid);
            moreByArtist.push({
              id: `alb_it_${item.collectionId}`,
              externalAlbumId: cid,
              title: sanitizeText(item.collectionName, 120) || 'Album',
              artist: sanitizeText(item.artistName, 100) || primaryArtist,
              coverUrl:
                typeof item.artworkUrl100 === 'string'
                  ? item.artworkUrl100.replace('100x100bb', '600x600bb')
                  : '',
              releaseYear: typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 4) : undefined,
              releaseDate: typeof item.releaseDate === 'string' ? item.releaseDate : undefined,
              genre: normalizeGenre(item.primaryGenreName),
              trackCount: Math.max(1, Number(item.trackCount) || 1),
              source: 'global',
              sourceUrl: item.collectionViewUrl || undefined,
              tracks: [],
            });
            if (moreByArtist.length >= 12) break;
          }
        }
      }
    } catch {
      moreByArtist = [];
    }

    return {
      album: {
        id: `alb_it_${resolvedId || 'resolved'}`,
        externalAlbumId: resolvedId || undefined,
        title: albumTitle,
        artist: resolvedArtist,
        coverUrl: albumCover || tracks[0]?.coverUrl || '',
        releaseYear: typeof meta?.releaseDate === 'string' ? meta.releaseDate.slice(0, 4) : undefined,
        releaseDate: typeof meta?.releaseDate === 'string' ? meta.releaseDate : undefined,
        copyright: sanitizeText(meta?.copyright, 180) || undefined,
        genre: normalizeGenre(meta?.primaryGenreName),
        trackCount: tracks.length,
        source: 'global',
        tracks,
        moreByArtist,
      },
      tracks,
      moreByArtist,
    };
  } catch {
    return null;
  }
}

const DEFAULT_LOCAL_REC_ARTISTS = [
  'Arijit Singh',
  'The Weeknd',
  'Pritam',
  'Diljit Dosanjh',
  'AP Dhillon',
  'Karan Aujla',
  'Shreya Ghoshal',
  'Taylor Swift',
  'A.R. Rahman',
  'Travis Scott',
  'Billie Eilish',
  'Atif Aslam',
  'Sajid-Wajid',
  'Vishal-Shekhar',
  'Metro Boomin',
  'Coldplay',
];

const LANGUAGE_ARTIST_POOLS_LOCAL = {
  hindi: ['Arijit Singh', 'Pritam', 'Shreya Ghoshal', 'A.R. Rahman', 'Vishal-Shekhar', 'Atif Aslam', 'Jubin Nautiyal', 'Sajid-Wajid'],
  punjabi: ['Diljit Dosanjh', 'Karan Aujla', 'AP Dhillon', 'Sidhu Moose Wala', 'Shubh', 'Guru Randhawa', 'B Praak', 'Harrdy Sandhu'],
  english: ['The Weeknd', 'Taylor Swift', 'Billie Eilish', 'Travis Scott', 'Coldplay', 'Drake', 'Dua Lipa', 'Metro Boomin'],
  haryanvi: ['Dhanda Nyoliwala', 'Masoom Sharma', 'KP Kundu', 'Sapna Choudhary', 'Raju Punjabi', 'KD Desi Rock', 'Gulzaar Chhaniwala'],
  tamil: ['Anirudh Ravichander', 'A.R. Rahman', 'Yuvan Shankar Raja', 'Sid Sriram', 'G.V. Prakash Kumar', 'Harris Jayaraj'],
  telugu: ['Devi Sri Prasad', 'Thaman S', 'Sid Sriram', 'Anirudh Ravichander', 'Hesham Abdul Wahab', 'M.M. Keeravani'],
  urdu: ['Atif Aslam', 'Rahat Fateh Ali Khan', 'Ali Zafar', 'Kaifi Khalil', 'Hasan Raheem', 'Talha Anjum', 'Nusrat Fateh Ali Khan'],
  kpop: ['BTS', 'BLACKPINK', 'Jung Kook', 'NewJeans', 'Stray Kids', 'SEVENTEEN', 'TWICE', 'AESPA'],
  spanish: ['Bad Bunny', 'Karol G', 'Feid', 'Peso Pluma', 'Shakira', 'Rauw Alejandro', 'J Balvin'],
  lofi: ['Lofi Girl', 'Nujabes', 'Jinsang', 'Idealism', 'Kudasaibeats', 'Kupla', 'Joji'],
};

const LANGUAGE_LABELS_LOCAL = {
  hindi: 'Hindi',
  punjabi: 'Punjabi',
  english: 'English',
  haryanvi: 'Haryanvi',
  tamil: 'Tamil',
  telugu: 'Telugu',
  urdu: 'Urdu',
  kpop: 'K-Pop',
  spanish: 'Spanish',
  lofi: 'Lo-Fi',
};

async function getRecommendationsLocal(rawArtists, rawExclude, seedNum, limit, rawLanguages) {
  const parsedArtists = sanitizeText(rawArtists || '', 400)
    .split(',')
    .map((a) => a.trim())
    .filter((a) => a.length >= 2 && a.toLowerCase() !== 'unknown artist' && a.toLowerCase() !== 'spotify artist');
  const parsedLanguages = sanitizeText(rawLanguages || '', 200)
    .split(',')
    .map((l) => l.trim().toLowerCase())
    .filter((l) => Boolean(LANGUAGE_ARTIST_POOLS_LOCAL[l]));
  const excludeSet = new Set(
    sanitizeText(rawExclude || '', 600)
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
  );
  const uniqueSeeds = Array.from(new Set(parsedArtists));
  const languagePool = [];
  for (const langId of parsedLanguages) {
    for (const artist of LANGUAGE_ARTIST_POOLS_LOCAL[langId] || []) {
      if (!languagePool.includes(artist)) languagePool.push(artist);
    }
  }
  const personalized = uniqueSeeds.length > 0 || parsedLanguages.length > 0;
  let seedArtists = [];
  if (uniqueSeeds.length > 0 && languagePool.length > 0) {
    const rotUser =
      uniqueSeeds.length > 2
        ? [...uniqueSeeds.slice(seedNum % uniqueSeeds.length), ...uniqueSeeds.slice(0, seedNum % uniqueSeeds.length)]
        : uniqueSeeds;
    const rotLang =
      languagePool.length > 2
        ? [...languagePool.slice((seedNum * 2) % languagePool.length), ...languagePool.slice(0, (seedNum * 2) % languagePool.length)]
        : languagePool;
    seedArtists = Array.from(new Set([...rotLang.slice(0, 2), ...rotUser.slice(0, 2)])).slice(0, 4);
  } else if (languagePool.length > 0) {
    const start = Math.abs(seedNum * 2) % languagePool.length;
    for (let i = 0; i < Math.min(4, languagePool.length); i++) {
      seedArtists.push(languagePool[(start + i * 2) % languagePool.length]);
    }
  } else if (uniqueSeeds.length > 0) {
    const rotated =
      uniqueSeeds.length > 4
        ? [...uniqueSeeds.slice(seedNum % uniqueSeeds.length), ...uniqueSeeds.slice(0, seedNum % uniqueSeeds.length)]
        : uniqueSeeds;
    seedArtists = rotated.slice(0, 4);
  } else {
    const start = Math.abs(seedNum * 3) % DEFAULT_LOCAL_REC_ARTISTS.length;
    for (let i = 0; i < 4; i++) {
      seedArtists.push(DEFAULT_LOCAL_REC_ARTISTS[(start + i * 2) % DEFAULT_LOCAL_REC_ARTISTS.length]);
    }
  }
  const langNames = parsedLanguages.map((id) => LANGUAGE_LABELS_LOCAL[id]).filter(Boolean);

  try {
    const buckets = await Promise.all(
      seedArtists.map(async (artistName) => {
        const [songsRes, albumsRes] = await Promise.allSettled([
          fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&media=music&entity=song&limit=10`,
            { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(6500) }
          ).then((r) => (r.ok ? r.json() : { results: [] })),
          fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&media=music&entity=album&limit=4`,
            { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(6500) }
          ).then((r) => (r.ok ? r.json() : { results: [] })),
        ]);
        const songs = [];
        if (songsRes.status === 'fulfilled' && Array.isArray(songsRes.value?.results)) {
          for (const item of songsRes.value.results) {
            if (!item.trackName || !item.artistName) continue;
            const title = sanitizeText(item.trackName, 140);
            const artist = sanitizeText(item.artistName, 120);
            if (!title || excludeSet.has(title.toLowerCase())) continue;
            songs.push({
              id: `rec_it_${item.trackId || crypto.randomBytes(4).toString('hex')}`,
              title,
              artist,
              album: sanitizeText(item.collectionName, 120) || 'Single',
              genre: normalizeGenre(item.primaryGenreName),
              durationSec:
                typeof item.trackTimeMillis === 'number' && item.trackTimeMillis > 5000
                  ? Math.max(15, Math.min(1200, Math.round(item.trackTimeMillis / 1000)))
                  : 210,
              coverUrl:
                typeof item.artworkUrl100 === 'string'
                  ? item.artworkUrl100.replace('100x100bb', '600x600bb')
                  : '',
              audioType: 'youtube',
              audioUrl: '',
              chunkCount: 0,
              mimeType: 'audio/mpeg',
              fileSizeBytes: 0,
              uploaderUid: 'axiar_recs',
              uploaderName: 'AXIAR Mix',
              isPublic: true,
              playCount: 0,
              createdAtMs: Date.now(),
            });
          }
        }
        const albums = [];
        if (albumsRes.status === 'fulfilled' && Array.isArray(albumsRes.value?.results)) {
          for (const item of albumsRes.value.results) {
            if (!item.collectionId || !item.collectionName) continue;
            albums.push({
              id: `alb_it_${item.collectionId}`,
              externalAlbumId: String(item.collectionId),
              title: sanitizeText(item.collectionName, 120) || 'Album',
              artist: sanitizeText(item.artistName, 100) || artistName,
              coverUrl:
                typeof item.artworkUrl100 === 'string'
                  ? item.artworkUrl100.replace('100x100bb', '600x600bb')
                  : '',
              releaseYear: typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 4) : undefined,
              releaseDate: typeof item.releaseDate === 'string' ? item.releaseDate : undefined,
              genre: normalizeGenre(item.primaryGenreName),
              trackCount: Math.max(1, Number(item.trackCount) || 1),
              source: 'global',
              sourceUrl: item.collectionViewUrl || undefined,
              tracks: [],
            });
          }
        }
        return { songs, albums };
      })
    );

    const recommendations = [];
    const seenTracks = new Set();
    for (let round = 0; round < 10 && recommendations.length < limit; round++) {
      for (const bucket of buckets) {
        const song = bucket.songs[round];
        if (!song) continue;
        const key = `${song.title.toLowerCase()}::${song.artist.toLowerCase()}`;
        if (seenTracks.has(key)) continue;
        seenTracks.add(key);
        recommendations.push(song);
        if (recommendations.length >= limit) break;
      }
    }

    const recommendedAlbums = [];
    const seenAlbums = new Set();
    for (let round = 0; round < 4 && recommendedAlbums.length < 12; round++) {
      for (const bucket of buckets) {
        const alb = bucket.albums[round];
        if (!alb || seenAlbums.has(alb.id)) continue;
        seenAlbums.add(alb.id);
        recommendedAlbums.push(alb);
        if (recommendedAlbums.length >= 12) break;
      }
    }

    return {
      ok: true,
      personalized,
      seedArtists,
      reason:
        langNames.length > 0 && uniqueSeeds.length > 0
          ? `${langNames.slice(0, 3).join(' · ')} & your taste (${seedArtists.slice(0, 3).join(', ')})`
          : langNames.length > 0
          ? `Best ${langNames.slice(0, 3).join(' · ')} picks (${seedArtists.slice(0, 3).join(', ')})`
          : uniqueSeeds.length > 0
          ? `Tailored from ${seedArtists.slice(0, 3).join(', ')} & your library`
          : `Global & Indian hits featuring ${seedArtists.slice(0, 3).join(', ')}`,
      recommendations,
      recommendedAlbums,
    };
  } catch {
    return {
      ok: true,
      personalized: false,
      seedArtists,
      reason: 'Global music mix',
      recommendations: [],
      recommendedAlbums: [],
    };
  }
}

function readLocalJsonArray(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalJsonArray(dir, filePath, arr) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${filePath}.${crypto.randomBytes(3).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(arr, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch {
    // Ignore local persistence error
  }
}

function startLocalDesktopServer({
  distDir,
  dataDir,
  remoteAppUrl,
  fallbackRemoteUrls = [],
  preferredPort = 64631,
  onDesktopAuthComplete,
}) {
  return new Promise((resolve, reject) => {
    let activeDistDir = path.resolve(distDir);
    let boundPort = preferredPort;
    const localDataDir = dataDir ? path.resolve(dataDir) : path.join(os.tmpdir(), 'axiar-desktop-data');
    const localPublicChatFile = path.join(localDataDir, 'local-public-chat.json');
    const localPrivateChatFile = path.join(localDataDir, 'local-private-chat.json');
    const localFeedbackFile = path.join(localDataDir, 'local-feedback.json');
    const pendingDesktopAuth = new Map();
    const curatedPlaylistCache = new Map();
    const authBaseCandidates = [remoteAppUrl, ...(Array.isArray(fallbackRemoteUrls) ? fallbackRemoteUrls : [])];

    function hasDistIndex() {
      try {
        return Boolean(activeDistDir) && fs.existsSync(path.join(activeDistDir, 'index.html'));
      } catch {
        return false;
      }
    }

    function cleanupDesktopAuthStates() {
      const now = Date.now();
      for (const [k, v] of pendingDesktopAuth.entries()) {
        if (now - v.createdAt > 5 * 60 * 1000) {
          pendingDesktopAuth.delete(k);
        }
      }
    }

    function createDesktopAuthSession() {
      cleanupDesktopAuthStates();
      const state = crypto.randomBytes(18).toString('hex');
      pendingDesktopAuth.set(state, {
        createdAt: Date.now(),
        status: 'pending',
        idToken: null,
        accessToken: null,
      });
      // Always use the authorized HTTPS Cloud URL for Firebase Google Sign-In
      // because localhost is not in Firebase Auth's authorizedDomains list.
      // Once Google sign-in succeeds on HTTPS, tokens are handed back to http://localhost:<boundPort>.
      const authorizedOrigin = String(
        remoteAppUrl || 'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app'
      ).replace(/\/+$/, '');
      const loginUrl = `${authorizedOrigin}/?axiarDesktopAuth=1&port=${boundPort}&state=${encodeURIComponent(state)}`;
      return { ok: true, state, port: boundPort, loginUrl };
    }

    function pollDesktopAuthSession(state) {
      cleanupDesktopAuthStates();
      const safeState = typeof state === 'string' ? state.trim() : '';
      const entry = pendingDesktopAuth.get(safeState);
      if (!entry) {
        return { status: 'expired' };
      }
      if (entry.status === 'completed') {
        pendingDesktopAuth.delete(safeState);
        return {
          status: 'completed',
          idToken: entry.idToken,
          accessToken: entry.accessToken,
        };
      }
      return { status: 'pending' };
    }

    const handleRequest = async (req, res) => {
      const parsedUrl = new URL(req.url || '/', 'http://localhost');
      const pathname = parsedUrl.pathname;

      // Auto-redirect 127.0.0.1 -> localhost on desktop auth pages so Firebase Auth always sees authorized "localhost" domain!
      const reqHost = String(req.headers.host || '').toLowerCase();
      if (
        req.method === 'GET' &&
        !pathname.startsWith('/api/') &&
        (reqHost.startsWith('127.0.0.1') || reqHost.startsWith('[::1]'))
      ) {
        res.writeHead(302, { Location: `http://localhost:${boundPort}${req.url || '/'}` });
        res.end();
        return;
      }

      // Allow only trusted AXIAR cloud/localhost origins for Desktop Google Sign-In handoff
      if (pathname.startsWith('/api/desktop-auth/')) {
        const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
        const trustedOrigin =
          origin &&
          (/^https:\/\/[a-z0-9.-]+\.run\.app$/i.test(origin) ||
            /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin) ||
            (remoteAppUrl && origin === new URL(remoteAppUrl).origin));
        if (trustedOrigin) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
          res.setHeader('Access-Control-Allow-Private-Network', 'true');
        }
        if (req.method === 'OPTIONS') {
          res.writeHead(trustedOrigin ? 204 : 403);
          res.end();
          return;
        }
      }

      try {
        // 0. Desktop Google Sign-In Browser Handoff
        // Uses http://localhost:<port> (when dist is bundled) or trusted AXIAR Cloud URL in the user's real browser
        if (pathname === '/api/desktop-auth/start' && req.method === 'POST') {
          sendJson(res, 200, createDesktopAuthSession());
          return;
        }

        if (pathname === '/api/desktop-auth/complete' && req.method === 'POST') {
          cleanupDesktopAuthStates();
          const body = await parseJsonBody(req);
          const state = typeof body.state === 'string' ? body.state.trim() : '';
          const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
          const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
          const entry = pendingDesktopAuth.get(state);
          if (!entry || (!idToken && !accessToken)) {
            sendJson(res, 400, { ok: false, error: 'Invalid or expired desktop sign-in session.' });
            return;
          }
          entry.status = 'completed';
          entry.idToken = idToken || null;
          entry.accessToken = accessToken || null;
          try {
            onDesktopAuthComplete?.();
          } catch {
            // Ignore focus errors
          }
          sendJson(res, 200, { ok: true });
          return;
        }

        // Top-level Form-POST callback fallback (immune to Brave Shields / Chrome PNA blocking fetch to localhost)
        if (pathname === '/api/desktop-auth/callback' && req.method === 'POST') {
          cleanupDesktopAuthStates();
          const rawChunks = [];
          let totalSize = 0;
          await new Promise((done) => {
            req.on('data', (chunk) => {
              totalSize += chunk.length;
              if (totalSize <= 1024 * 1024) rawChunks.push(chunk);
            });
            req.on('end', done);
            req.on('error', done);
          });
          const form = new URLSearchParams(Buffer.concat(rawChunks).toString('utf8'));
          const state = (form.get('state') || '').trim();
          const idToken = (form.get('idToken') || '').trim();
          const accessToken = (form.get('accessToken') || '').trim();
          const entry = pendingDesktopAuth.get(state);
          if (!entry || (!idToken && !accessToken)) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              '<!doctype html><html><body style="background:#06090f;color:#f8fafc;font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;"><div><h2>Sign-in session expired</h2><p style="opacity:.7">Please click Continue with Google in AXIAR Desktop again.</p></div></body></html>'
            );
            return;
          }
          entry.status = 'completed';
          entry.idToken = idToken || null;
          entry.accessToken = accessToken || null;
          try {
            onDesktopAuthComplete?.();
          } catch {
            // Ignore focus errors
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<!doctype html><html><body style="background:#06090f;color:#f8fafc;font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;"><div style="max-width:420px;padding:32px;border-radius:24px;background:#0d121c;border:1px solid rgba(255,255,255,.15)"><h2 style="color:#34d399;margin:0 0 10px">Signed in to AXIAR Desktop!</h2><p style="opacity:.8;font-size:14px;line-height:1.5">Your Google account is now connected in AXIAR. You can safely close this browser tab.</p><script>setTimeout(function(){try{window.close()}catch(e){}},1200);</script></div></body></html>'
          );
          return;
        }

        if (pathname === '/api/desktop-auth/poll' && req.method === 'GET') {
          const state = parsedUrl.searchParams.get('state') || '';
          sendJson(res, 200, pollDesktopAuthSession(state));
          return;
        }

        // 1. Local Standalone Language-Aware Global Music, Album & Top 50 Live Curated Playlist Search
        if (pathname === '/api/music/curated-playlist' && req.method === 'GET') {
          const rawQueries = parsedUrl.searchParams.get('queries') || '';
          const languages = parsedUrl.searchParams.get('languages') || '';
          const chartFeed = sanitizeText(parsedUrl.searchParams.get('chartFeed') || '', 40).toLowerCase();
          const limit = Math.max(8, Math.min(50, Number(parsedUrl.searchParams.get('limit')) || 24));
          const queries = rawQueries
            .split('|')
            .map((q) => sanitizeText(q, 80))
            .filter((q) => q.length >= 2)
            .slice(0, 8);
          if (queries.length === 0 && !chartFeed) {
            sendJson(res, 200, { ok: true, tracks: [] });
            return;
          }
          const cacheKey = `${chartFeed}__${queries.join('|').toLowerCase()}__${languages.toLowerCase()}__${limit}`;
          const cached = curatedPlaylistCache.get(cacheKey);
          if (cached && Date.now() - cached.at < 30 * 60 * 1000) {
            sendJson(res, 200, { ok: true, tracks: cached.tracks, cached: true });
            return;
          }

          const sourceTag = chartFeed === 'ytmusic-vol2' ? 'youtube' : 'spotify';
          const fetchLocalRssChart = async (country) => {
            try {
              const r = await fetch(`https://itunes.apple.com/${country}/rss/topsongs/limit=50/json`, {
                headers: BROWSER_HEADERS,
                signal: AbortSignal.timeout(7000),
              });
              if (!r.ok) return [];
              const d = await r.json();
              const entries = Array.isArray(d?.feed?.entry) ? d.feed.entry : [];
              return entries
                .filter((e) => e['im:name']?.label && e['im:artist']?.label)
                .map((e, idx) => {
                  const imgs = Array.isArray(e['im:image']) ? e['im:image'] : [];
                  const rawArt = imgs[imgs.length - 1]?.label || imgs[0]?.label || '';
                  const art = rawArt.replace(/\/\d+x\d+bb\./i, '/600x600bb.');
                  const tid = e.id?.attributes?.['im:id'] || `${country}_${idx}`;
                  return {
                    id: `chart_${country}_${tid}`,
                    title: sanitizeText(e['im:name']?.label, 140),
                    artist: sanitizeText(e['im:artist']?.label, 120),
                    album: sanitizeText(e['im:collection']?.['im:name']?.label, 120) || 'Top 50 Chart',
                    durationSec: 210,
                    genre: normalizeGenre(e.category?.attributes?.label),
                    coverUrl: art,
                    audioType: 'youtube',
                    audioUrl: '',
                    chunkCount: 0,
                    mimeType: 'audio/mpeg',
                    fileSizeBytes: 0,
                    uploaderUid: 'axiar_charts',
                    uploaderName: sourceTag === 'youtube' ? 'YT Music & Spotify' : 'Spotify Top 50',
                    isPublic: true,
                    playCount: Math.max(1000, (55 - idx) * 1850),
                    createdAtMs: Date.now() - idx * 400,
                    externalSource: sourceTag,
                  };
                });
            } catch {
              return [];
            }
          };

          const wantInChart =
            chartFeed === 'spotify-vol1' || chartFeed === 'ytmusic-vol2' || chartFeed === 'hindi-top-50';
          const wantUsChart =
            chartFeed === 'spotify-vol1' || chartFeed === 'ytmusic-vol2' || chartFeed === 'english-top-50';
          const perQueryLimit = limit >= 40 ? 18 : 12;

          const [inChartTracks, usChartTracks, ...settled] = await Promise.all([
            wantInChart ? fetchLocalRssChart('in') : Promise.resolve([]),
            wantUsChart ? fetchLocalRssChart('us') : Promise.resolve([]),
            ...queries.map(async (q, qIdx) => {
              try {
                const cCode =
                  chartFeed === 'english-top-50'
                    ? 'US'
                    : chartFeed === 'spotify-vol1' || chartFeed === 'ytmusic-vol2'
                      ? qIdx % 2 === 0
                        ? 'IN'
                        : 'US'
                      : 'IN';
                const r = await fetch(
                  `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${perQueryLimit}&country=${cCode}`,
                  { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7000) }
                );
                if (!r.ok) return [];
                const d = await r.json();
                const rows = Array.isArray(d?.results) ? d.results : [];
                return rows
                  .filter((x) => typeof x.trackName === 'string' && typeof x.artistName === 'string')
                  .map((x, idx) => ({
                    id: `curated_it_${String(x.trackId || `${qIdx}_${idx}_${Date.now()}`)}`,
                    title: String(x.trackName),
                    artist: String(x.artistName),
                    album: String(x.collectionName || 'Single'),
                    durationSec: Math.max(30, Math.round((Number(x.trackTimeMillis) || 210000) / 1000)),
                    genre: normalizeGenre(x.primaryGenreName),
                    coverUrl: String(x.artworkUrl100 || x.artworkUrl60 || '').replace(/100x100bb/i, '600x600bb'),
                    audioType: 'youtube',
                    audioUrl: '',
                    chunkCount: 0,
                    mimeType: 'audio/mpeg',
                    fileSizeBytes: 0,
                    uploaderUid: 'axiar_curated',
                    uploaderName: sourceTag === 'youtube' ? 'YT Music & Spotify' : 'AXIAR Curated',
                    isPublic: true,
                    playCount: Math.max(500, (30 - idx) * 900),
                    createdAtMs: Date.now() - idx * 500,
                    externalSource: sourceTag,
                  }));
              } catch {
                return [];
              }
            }),
          ]);

          const merged = [];
          const seen = new Set();
          const pushUnique = (item) => {
            if (!item || merged.length >= limit) return;
            const cleanT = String(item.title || '').toLowerCase().replace(/\s*\([^)]*\)/g, '').trim();
            const cleanA = String(item.artist || '').toLowerCase().split(/[,&]/)[0]?.trim() || String(item.artist || '').toLowerCase().trim();
            const dedupeKey = `${cleanT}__${cleanA}`;
            if (seen.has(dedupeKey)) return;
            seen.add(dedupeKey);
            merged.push(item);
          };

          if (chartFeed === 'spotify-vol1') {
            for (let i = 0; i < 30 && merged.length < limit; i++) {
              pushUnique(inChartTracks[i]);
              pushUnique(usChartTracks[i]);
            }
          } else if (chartFeed === 'ytmusic-vol2') {
            for (let i = 0; i < 30 && merged.length < limit; i++) {
              pushUnique(usChartTracks[i + 10] || usChartTracks[i]);
              pushUnique(inChartTracks[i + 12] || inChartTracks[i]);
            }
          } else if (chartFeed === 'hindi-top-50') {
            for (let i = 0; i < 28 && merged.length < limit; i++) {
              pushUnique(inChartTracks[i]);
            }
          } else if (chartFeed === 'english-top-50') {
            for (let i = 0; i < 35 && merged.length < limit; i++) {
              pushUnique(usChartTracks[i]);
            }
          }

          for (let round = 0; round < perQueryLimit && merged.length < limit; round++) {
            for (const bucket of settled) {
              pushUnique(bucket[round]);
              if (merged.length >= limit) break;
            }
          }
          if (curatedPlaylistCache.size > 60) {
            const firstKey = curatedPlaylistCache.keys().next().value;
            if (firstKey) curatedPlaylistCache.delete(firstKey);
          }
          curatedPlaylistCache.set(cacheKey, { at: Date.now(), tracks: merged });
          sendJson(res, 200, { ok: true, tracks: merged, total: merged.length });
          return;
        }

        if (pathname === '/api/music/search' && req.method === 'GET') {
          const q = sanitizeText(parsedUrl.searchParams.get('q') || '', 120);
          const languages = parsedUrl.searchParams.get('languages') || '';
          if (q.length < 2) {
            sendJson(res, 200, { ok: true, query: q, tracks: [] });
            return;
          }
          const tracks = await searchGlobalMusic(q, languages);
          sendJson(res, 200, { ok: true, query: q, tracks });
          return;
        }

        if (pathname === '/api/music/albums' && req.method === 'GET') {
          const q = sanitizeText(parsedUrl.searchParams.get('q') || '', 120);
          const languages = parsedUrl.searchParams.get('languages') || '';
          if (q.length < 2) {
            sendJson(res, 200, { ok: true, query: q, albums: [] });
            return;
          }
          const albums = await searchGlobalAlbumsLocal(q, languages);
          sendJson(res, 200, { ok: true, query: q, albums });
          return;
        }

        if (pathname === '/api/music/album-tracks' && req.method === 'GET') {
          const id = parsedUrl.searchParams.get('id') || '';
          const title = parsedUrl.searchParams.get('title') || '';
          const artist = parsedUrl.searchParams.get('artist') || '';
          const lookup = await lookupAlbumTracksLocal(id, title, artist);
          if (!lookup) {
            sendJson(res, 404, { error: 'Could not load album tracklist right now.' });
            return;
          }
          sendJson(res, 200, { ok: true, ...lookup });
          return;
        }

        if (pathname === '/api/music/recommendations' && req.method === 'GET') {
          const artists = parsedUrl.searchParams.get('artists') || '';
          const languages = parsedUrl.searchParams.get('languages') || '';
          const exclude = parsedUrl.searchParams.get('exclude') || '';
          const seed = Number(parsedUrl.searchParams.get('seed')) || 0;
          const limit = Math.max(8, Math.min(36, Number(parsedUrl.searchParams.get('limit')) || 24));
          const recs = await getRecommendationsLocal(artists, exclude, seed, limit, languages);
          sendJson(res, 200, recs);
          return;
        }

        // 2. Local Standalone Playable Stream Resolver (precision title + artist + duration match)
        if (pathname === '/api/playlist/resolve-stream' && req.method === 'GET') {
          const title = sanitizeText(parsedUrl.searchParams.get('title') || '', 140);
          const artist = sanitizeText(parsedUrl.searchParams.get('artist') || '', 120);
          const durationSec = Number(parsedUrl.searchParams.get('durationSec')) || 0;
          if (!title) {
            sendJson(res, 400, { error: 'Track title is required.' });
            return;
          }
          const resolved = await resolvePlayableStream(title, artist, durationSec);
          if (!resolved.ok) {
            sendJson(res, resolved.status || 404, { error: resolved.error });
            return;
          }
          sendJson(res, 200, resolved);
          return;
        }

        // 2a. Live Range-Enabled Full Audio Stream Proxy for PC .exe (powers Dolby Atmos / 8D / 3D / 10-Band EQ on ALL global & Spotify songs!)
        if (pathname === '/api/audio/stream' && req.method === 'GET') {
          const title = sanitizeText(parsedUrl.searchParams.get('title') || '', 140);
          const artist = sanitizeText(parsedUrl.searchParams.get('artist') || '', 120);
          const rawVid = sanitizeText(parsedUrl.searchParams.get('videoId') || '', 24);
          const durationSec = Number(parsedUrl.searchParams.get('durationSec')) || 0;
          if (!title && !rawVid) {
            sendJson(res, 400, { error: 'Song title or video ID is required.' });
            return;
          }

          const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';
          const pipeLive = async (target) => {
            try {
              const u = new URL(target.url);
              if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'failed';
              const upHeaders = { ...BROWSER_HEADERS, Accept: '*/*' };
              if (rangeHeader) upHeaders.Range = rangeHeader;
              const up = await fetch(target.url, {
                headers: upHeaders,
                signal: AbortSignal.timeout(18000),
              });
              if (up.status === 403 || up.status === 410) return 'expired';
              if (!up.ok && up.status !== 206) return 'failed';

              const ct = up.headers.get('content-type') || target.mimeType || 'audio/mp4';
              const mime = /^audio\//i.test(ct) ? ct.split(';')[0].trim() : target.mimeType || 'audio/mp4';
              const outHeaders = {
                'Content-Type': mime,
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'private, max-age=600',
              };
              const cl = up.headers.get('content-length');
              const cr = up.headers.get('content-range');
              if (cl) outHeaders['Content-Length'] = cl;
              if (cr) outHeaders['Content-Range'] = cr;
              res.writeHead(up.status === 206 ? 206 : 200, outHeaders);
              if (!up.body) {
                res.end();
                return 'ok';
              }
              const nodeStream = Readable.fromWeb(up.body);
              req.on('close', () => nodeStream.destroy());
              nodeStream.on('error', () => {
                if (!res.headersSent) res.writeHead(502);
                res.end();
              });
              nodeStream.pipe(res);
              return 'ok';
            } catch {
              return 'failed';
            }
          };

          let resolved = await resolveDirectFullAudioUrlLocal(title, artist, rawVid, durationSec, false);
          if (!resolved) {
            sendJson(res, 404, { error: 'Direct full audio stream unavailable for this track.' });
            return;
          }
          const st = await pipeLive(resolved);
          if (st === 'expired') {
            resolved = await resolveDirectFullAudioUrlLocal(title, artist, rawVid, durationSec, true);
            if (resolved && (await pipeLive(resolved)) === 'ok') return;
            if (!res.headersSent) sendJson(res, 502, { error: 'Stream link expired.' });
            return;
          }
          if (st === 'failed' && !res.headersSent) {
            sendJson(res, 502, { error: 'Upstream audio stream unavailable.' });
          }
          return;
        }

        // 2b. Universal Standalone Offline Song Downloader for PC .exe
        if (pathname === '/api/audio/offline-stream' && req.method === 'GET') {
          const title = sanitizeText(parsedUrl.searchParams.get('title') || '', 140);
          const artist = sanitizeText(parsedUrl.searchParams.get('artist') || '', 120);
          const rawVid = sanitizeText(parsedUrl.searchParams.get('videoId') || '', 24);
          const durationSec = Number(parsedUrl.searchParams.get('durationSec')) || 0;
          const MAX_BYTES = 24 * 1024 * 1024;

          const pipeAudio = async (audioUrl, fallbackMime = 'audio/mpeg') => {
            try {
              const u = new URL(audioUrl);
              if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
              const up = await fetch(audioUrl, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(22000) });
              if (!up.ok) return false;
              const cl = Number(up.headers.get('content-length') || 0);
              if (cl > MAX_BYTES) return false;
              const buf = Buffer.from(await up.arrayBuffer());
              if (buf.length < 4096 || buf.length > MAX_BYTES) return false;
              const ct = up.headers.get('content-type') || fallbackMime;
              const mime = /^audio\//i.test(ct) ? ct.split(';')[0].trim() : fallbackMime;
              res.writeHead(200, {
                'Content-Type': mime,
                'Content-Length': String(buf.length),
                'Cache-Control': 'private, max-age=3600',
              });
              res.end(buf);
              return true;
            } catch {
              return false;
            }
          };

          const resolved = await resolveDirectFullAudioUrlLocal(title, artist, rawVid, durationSec, false);
          if (resolved && (await pipeAudio(resolved.url, resolved.mimeType))) return;

          sendJson(res, 502, { error: `Could not download full offline audio for "${title || rawVid}" right now.` });
          return;
        }

        // 3. Local Standalone Playlist & Spotify Profile Import
        if (pathname === '/api/playlist/import' && req.method === 'POST') {
          const body = await parseJsonBody(req);
          const extracted = await extractExternalPlaylistLocal(String(body.url || ''));
          if (!extracted.ok) {
            sendJson(res, extracted.status, { error: extracted.error });
            return;
          }
          sendJson(res, 200, { ok: true, playlist: extracted.playlist });
          return;
        }

        if (pathname === '/api/spotify/import-profile' && req.method === 'POST') {
          const body = await parseJsonBody(req);
          const rawUrl = sanitizeText(String(body.url || ''), 1000);
          if (/open\.spotify\.com\/user\//i.test(rawUrl)) {
            try {
              const r = await fetch(rawUrl, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(9000) });
              if (r.ok) {
                const html = await r.text();
                const pids = Array.from(
                  new Set(Array.from(html.matchAll(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]{16,30})/g), (m) => m[1]))
                ).slice(0, 6);
                const playlists = [];
                for (const pid of pids) {
                  const ext = await extractExternalPlaylistLocal(`https://open.spotify.com/playlist/${pid}`);
                  if (ext.ok) playlists.push(ext.playlist);
                }
                if (playlists.length > 0) {
                  sendJson(res, 200, { ok: true, playlists });
                  return;
                }
              }
            } catch {
              // Fall through to helpful error
            }
            sendJson(res, 404, {
              error: 'No public playlists found on that Spotify profile. Use "Login & Connect Spotify" above or paste a direct Spotify playlist link!',
            });
            return;
          }

          const extracted = await extractExternalPlaylistLocal(rawUrl);
          if (!extracted.ok) {
            sendJson(res, extracted.status, { error: extracted.error });
            return;
          }
          sendJson(res, 200, { ok: true, playlists: [extracted.playlist] });
          return;
        }

        // 4. Local Lyrics lookup
        if (pathname === '/api/lyrics' && req.method === 'GET') {
          const title = sanitizeText(parsedUrl.searchParams.get('title') || '', 140);
          const artist = sanitizeText(parsedUrl.searchParams.get('artist') || '', 120);
          const result = await fetchLyricsLocal(title, artist);
          sendJson(res, 200, result);
          return;
        }

        // 5. Local Desktop Spotify & Discord Status (no unreachable cloud errors!)
        if (pathname === '/api/spotify/status' && req.method === 'GET') {
          sendJson(res, 200, {
            oauthConfigured: false,
            desktopNativeConnect: true,
            callbackUrl: `${remoteAppUrl}/api/spotify/callback`,
            connected: false,
            user: null,
          });
          return;
        }

        if (pathname === '/api/discord/status' && req.method === 'GET') {
          sendJson(res, 200, {
            oauthConfigured: false,
            clientId: '1577423830106767422',
            callbackUrl: `${remoteAppUrl}/api/discord/callback`,
            connected: false,
            user: null,
          });
          return;
        }

        if (pathname === '/api/discord/auth-url' && req.method === 'GET') {
          sendJson(res, 400, {
            error: 'AXIAR Desktop connects directly to Discord Desktop automatically via the built-in local bridge — just keep Discord Desktop open!',
          });
          return;
        }

        // 6. Proxy remaining /api/* (host tracks, host playlists, chat, feedback) to remote server with local fallback
        if (pathname.startsWith('/api/')) {
          const method = req.method || 'GET';
          const parsedBody = method !== 'GET' && method !== 'HEAD' ? await parseJsonBody(req) : null;

          try {
            const target = `${remoteAppUrl}${req.url}`;
            const headers = {};
            if (req.headers.authorization) headers.Authorization = req.headers.authorization;
            if (req.headers['x-axiar-local-uid']) headers['x-axiar-local-uid'] = req.headers['x-axiar-local-uid'];
            if (req.headers['x-axiar-local-name']) headers['x-axiar-local-name'] = req.headers['x-axiar-local-name'];
            if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'];
            if (req.headers.range) headers.Range = req.headers.range;
            const body = parsedBody ? JSON.stringify(parsedBody) : undefined;
            const upstream = await fetch(target, {
              method,
              headers,
              body,
              signal: AbortSignal.timeout(12000),
            });
            const ct = upstream.headers.get('content-type') || '';
            if (
              upstream.status < 500 &&
              upstream.status !== 404 &&
              (ct.includes('application/json') || ct.startsWith('audio/') || ct.startsWith('image/') || ct.includes('octet-stream'))
            ) {
              const buf = Buffer.from(await upstream.arrayBuffer());
              const outHeaders = { 'Content-Type': ct };
              const cr = upstream.headers.get('content-range');
              const ar = upstream.headers.get('accept-ranges');
              const cd = upstream.headers.get('content-disposition');
              if (cr) outHeaders['Content-Range'] = cr;
              if (ar) outHeaders['Accept-Ranges'] = ar;
              if (cd) outHeaders['Content-Disposition'] = cd;
              outHeaders['Content-Length'] = String(buf.length);
              res.writeHead(upstream.status, outHeaders);
              res.end(buf);
              return;
            }
          } catch {
            // Fall through to persistent local desktop fallback
          }

          if (pathname === '/api/host/tracks') {
            sendJson(res, 200, { tracks: [] });
            return;
          }
          if (pathname === '/api/host/playlists') {
            sendJson(res, 200, { playlists: [] });
            return;
          }

          // Local persistent Public Chat fallback (never silently drops messages!)
          if (pathname === '/api/chat/public') {
            if (method === 'GET') {
              const messages = readLocalJsonArray(localPublicChatFile).slice(-80);
              sendJson(res, 200, { ok: true, messages, onlineCount: 1, localMode: true });
              return;
            }
            if (method === 'POST') {
              const b = parsedBody || {};
              const text = sanitizeText(String(b.text || ''), 600);
              const sharedTrack = b.sharedTrack && typeof b.sharedTrack === 'object' ? b.sharedTrack : null;
              if (!text && !sharedTrack) {
                sendJson(res, 400, { error: 'Enter a message or share a track.' });
                return;
              }
              const lp = b.localProfile && typeof b.localProfile === 'object' ? b.localProfile : {};
              const senderUid = sanitizeText(
                String(lp.id || req.headers['x-axiar-local-uid'] || 'local_desktop'),
                96
              ) || 'local_desktop';
              const senderName = sanitizeText(
                String(lp.displayName || req.headers['x-axiar-local-name'] || 'AXIAR Listener'),
                60
              ) || 'AXIAR Listener';
              const msg = {
                id: `pub_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
                room: 'public',
                senderUid,
                senderName,
                senderPhotoUrl: null,
                isHost: false,
                text: text || `Shared a track: ${sharedTrack?.title || 'Song'}`,
                sharedTrack,
                createdAtMs: Date.now(),
              };
              const existing = readLocalJsonArray(localPublicChatFile);
              writeLocalJsonArray(localDataDir, localPublicChatFile, [...existing, msg].slice(-120));
              sendJson(res, 201, { ok: true, message: msg, localMode: true });
              return;
            }
          }

          // Local persistent Private Chat fallback (never returns 503!)
          if (pathname === '/api/chat/private') {
            const allPrivate = readLocalJsonArray(localPrivateChatFile);
            const lpHeaderUid = sanitizeText(
              String(req.headers['x-axiar-local-uid'] || parsedUrl.searchParams.get('localUid') || ''),
              96
            );
            if (method === 'GET') {
              const threadUid = sanitizeText(parsedUrl.searchParams.get('threadUid') || lpHeaderUid || 'local_desktop', 128);
              const messages = allPrivate.filter((m) => m.threadUid === threadUid).slice(-100);
              sendJson(res, 200, { ok: true, isHost: false, threads: [], activeThreadUid: threadUid, messages, localMode: true });
              return;
            }
            if (method === 'POST') {
              const b = parsedBody || {};
              const text = sanitizeText(String(b.text || ''), 800);
              const sharedTrack = b.sharedTrack && typeof b.sharedTrack === 'object' ? b.sharedTrack : null;
              if (!text && !sharedTrack) {
                sendJson(res, 400, { error: 'Enter a message or attach a song.' });
                return;
              }
              const lp = b.localProfile && typeof b.localProfile === 'object' ? b.localProfile : {};
              const senderUid = sanitizeText(String(lp.id || lpHeaderUid || 'local_desktop'), 96) || 'local_desktop';
              const senderName = sanitizeText(String(lp.displayName || req.headers['x-axiar-local-name'] || 'AXIAR Listener'), 60) || 'AXIAR Listener';
              const threadUid = sanitizeText(String(b.threadUid || senderUid), 128) || senderUid;
              const msg = {
                id: `dm_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
                room: 'private',
                threadUid,
                senderUid,
                senderName,
                senderPhotoUrl: null,
                isHost: false,
                text: text || `Shared a track: ${sharedTrack?.title || 'Song'}`,
                sharedTrack,
                createdAtMs: Date.now(),
              };
              writeLocalJsonArray(localDataDir, localPrivateChatFile, [...allPrivate, msg].slice(-400));
              sendJson(res, 201, { ok: true, message: msg, localMode: true });
              return;
            }
          }

          // Local persistent Feedback fallback
          if (pathname === '/api/feedback') {
            if (method === 'GET') {
              const items = readLocalJsonArray(localFeedbackFile).slice(0, 80);
              sendJson(res, 200, { ok: true, items, localMode: true });
              return;
            }
            if (method === 'POST') {
              const b = parsedBody || {};
              const message = sanitizeText(String(b.message || ''), 800);
              if (message.length < 2) {
                sendJson(res, 400, { error: 'Write a short message first.' });
                return;
              }
              const lp = b.localProfile && typeof b.localProfile === 'object' ? b.localProfile : {};
              const authorUid = sanitizeText(String(lp.id || req.headers['x-axiar-local-uid'] || 'local_desktop'), 96) || 'local_desktop';
              const authorName = sanitizeText(String(lp.displayName || req.headers['x-axiar-local-name'] || 'AXIAR Listener'), 60) || 'AXIAR Listener';
              const rawCat = typeof b.category === 'string' ? b.category : 'feedback';
              const category = rawCat === 'song-request' || rawCat === 'bug' || rawCat === 'feature' ? rawCat : 'feedback';
              const entry = {
                id: `fb_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
                visibility: b.visibility === 'private' ? 'private' : 'public',
                category,
                rating: Math.max(1, Math.min(5, Math.round(Number(b.rating) || 5))),
                message,
                authorUid,
                authorName,
                authorPhotoUrl: null,
                isHost: false,
                hostReply: null,
                hostReplyAtMs: null,
                createdAtMs: Date.now(),
              };
              const existing = readLocalJsonArray(localFeedbackFile);
              writeLocalJsonArray(localDataDir, localFeedbackFile, [entry, ...existing].slice(0, 150));
              sendJson(res, 201, { ok: true, entry, localMode: true });
              return;
            }
          }

          sendJson(res, 503, { error: 'Remote AXIAR cloud endpoint is currently unreachable.' });
          return;
        }

        // 7. Static files from active dist/ or OTA dist/ (with SPA fallback to index.html)
        if (!hasDistIndex()) {
          sendJson(res, 404, { error: 'Local static bundle not present; use AXIAR Cloud URL.' });
          return;
        }
        const safeRel = decodeURIComponent(pathname).replace(/^\/+/, '');
        let filePath = path.resolve(activeDistDir, safeRel || 'index.html');
        if (!filePath.startsWith(activeDistDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(activeDistDir, 'index.html');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.html' ? 'no-store, no-cache' : 'public, max-age=3600',
        });
        fs.createReadStream(filePath).pipe(res);
      } catch {
        sendJson(res, 500, { error: 'Internal desktop server error.' });
      }
    };

    const server = http.createServer(handleRequest);
    let ipv6Server = null;

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE' && preferredPort !== 0) {
        server.listen(0, '127.0.0.1');
      } else {
        reject(err);
      }
    });

    server.on('listening', () => {
      const addr = server.address();
      boundPort = typeof addr === 'object' && addr ? addr.port : preferredPort;

      // Dual-stack loopback companion on ::1 so Windows 10/11 Chrome/Edge resolving "localhost" -> IPv6 connects instantaneously
      try {
        const v6 = http.createServer(handleRequest);
        v6.on('error', () => {
          // Silently ignore on IPv4-only systems or if ::1 port is busy
          ipv6Server = null;
        });
        v6.listen({ port: boundPort, host: '::1', ipv6Only: true }, () => {
          ipv6Server = v6;
        });
      } catch {
        ipv6Server = null;
      }

      resolve({
        port: boundPort,
        origin: `http://localhost:${boundPort}`,
        hasDist: hasDistIndex,
        createDesktopAuthSession,
        pollDesktopAuthSession,
        getDistDir: () => activeDistDir,
        setDistDir: (nextDir) => {
          const resolved = path.resolve(nextDir);
          if (fs.existsSync(path.join(resolved, 'index.html'))) {
            activeDistDir = resolved;
            return true;
          }
          return false;
        },
        close: () => {
          try {
            server.close();
          } catch {
            // Ignore
          }
          try {
            ipv6Server?.close();
          } catch {
            // Ignore
          }
        },
      });
    });

    server.listen(preferredPort, '127.0.0.1');
  });
}

module.exports = { startLocalDesktopServer };
