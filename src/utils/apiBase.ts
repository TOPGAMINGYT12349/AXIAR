const SHARED_AXIAR_SERVER_ORIGIN =
  'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app';

export function isDesktopFileProtocol(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'file:';
}

export function getApiBaseOrigin(): string {
  const envBase =
    typeof import.meta !== 'undefined' &&
    typeof (import.meta as { env?: Record<string, unknown> }).env?.VITE_API_BASE_URL === 'string'
      ? String((import.meta as { env?: Record<string, unknown> }).env?.VITE_API_BASE_URL)
          .trim()
          .replace(/\/+$/, '')
      : '';
  if (envBase && /^https?:\/\//i.test(envBase)) {
    return envBase;
  }
  if (isDesktopFileProtocol()) {
    return SHARED_AXIAR_SERVER_ORIGIN;
  }
  return '';
}

export function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseOrigin();
  return base ? `${base}${normalized}` : normalized;
}

export function resolveMediaUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('/api/')) {
    return resolveApiUrl(url);
  }
  return url;
}
