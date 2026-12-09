const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('axiarDesktop', {
  isElectron: true,
  platform: process.platform,
  onMediaCommand(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, command) => {
      if (
        command === 'toggle-play' ||
        command === 'next' ||
        command === 'prev' ||
        command === 'toggle-like'
      ) {
        callback(command);
      }
    };
    ipcRenderer.on('axiar:media-command', handler);
    return () => {
      ipcRenderer.removeListener('axiar:media-command', handler);
    };
  },
  sendPlaybackState(state) {
    if (!state || typeof state !== 'object') return;
    const payload = {
      isPlaying: Boolean(state.isPlaying),
      title: typeof state.title === 'string' ? state.title.slice(0, 120) : '',
      artist: typeof state.artist === 'string' ? state.artist.slice(0, 100) : '',
      hasTrack: Boolean(state.hasTrack),
    };
    if (typeof state.isLiked === 'boolean') {
      payload.isLiked = state.isLiked;
    }
    ipcRenderer.send('axiar:playback-state', payload);
  },
  sendThemeChange(theme) {
    if (typeof theme !== 'string') return;
    ipcRenderer.send('axiar:theme-change', theme.slice(0, 48));
  },
  onUpdateStatus(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      callback(payload);
    };
    ipcRenderer.on('axiar:update-status', handler);
    return () => {
      ipcRenderer.removeListener('axiar:update-status', handler);
    };
  },
  getUpdateState() {
    return ipcRenderer.invoke('axiar:get-update-state');
  },
  checkForUpdates() {
    return ipcRenderer.invoke('axiar:check-updates');
  },
  applyUpdate() {
    return ipcRenderer.invoke('axiar:apply-update');
  },
  openExternalUrl(url) {
    if (typeof url !== 'string') return Promise.resolve(false);
    return ipcRenderer.invoke('axiar:open-external', url);
  },
  startDesktopGoogleAuth() {
    return ipcRenderer.invoke('axiar:desktop-auth-start');
  },
  startInAppDesktopGoogleAuth() {
    return ipcRenderer.invoke('axiar:desktop-auth-start-inapp');
  },
  pollDesktopGoogleAuth(state) {
    if (typeof state !== 'string') return Promise.resolve({ status: 'expired' });
    return ipcRenderer.invoke('axiar:desktop-auth-poll', state);
  },
  openSpotifyConnect() {
    return ipcRenderer.invoke('axiar:open-spotify-connect');
  },
  clearSpotifySession() {
    return ipcRenderer.invoke('axiar:clear-spotify-session');
  },
  onSpotifyCaptured(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      callback(payload);
    };
    ipcRenderer.on('axiar:spotify-captured', handler);
    return () => {
      ipcRenderer.removeListener('axiar:spotify-captured', handler);
    };
  },
  onSpotifyFullSync(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      callback(payload);
    };
    ipcRenderer.on('axiar:spotify-full-sync', handler);
    return () => {
      ipcRenderer.removeListener('axiar:spotify-full-sync', handler);
    };
  },
  showDesktopNotification(payload) {
    if (!payload || typeof payload !== 'object') return Promise.resolve(false);
    return ipcRenderer.invoke('axiar:notify', {
      title: typeof payload.title === 'string' ? payload.title.slice(0, 120) : 'AXIAR',
      body: typeof payload.body === 'string' ? payload.body.slice(0, 260) : '',
      silent: payload.silent !== false,
    });
  },
  onDeepLink(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, rawUrl) => {
      if (typeof rawUrl === 'string') callback(rawUrl);
    };
    ipcRenderer.on('axiar:deep-link', handler);
    return () => {
      ipcRenderer.removeListener('axiar:deep-link', handler);
    };
  },
  getAppVersion() {
    return ipcRenderer.invoke('axiar:get-app-version');
  },
});
