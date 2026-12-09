import { useCallback, useEffect, useState } from 'react';
import type { ThemeId, WidgetMode } from '../types/music';
import { isDarkTheme } from '../utils/themeConfig';

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window: Window | null;
}

function getDocumentPiP(): DocumentPictureInPictureApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi })
    .documentPictureInPicture;
  return api && typeof api.requestWindow === 'function' ? api : null;
}

function copyStylesToWindow(targetDoc: Document) {
  const head = targetDoc.head;
  // Copy all linked and inline stylesheets so Tailwind + theme variables work identically inside PiP
  Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).forEach((node) => {
    head.appendChild(node.cloneNode(true));
  });
}

export function useDesktopWidgetPiP(theme: ThemeId, mode: WidgetMode) {
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipSupported = Boolean(getDocumentPiP());

  // Sync active theme attribute onto PiP window's root element whenever theme changes
  useEffect(() => {
    if (!pipWindow || pipWindow.closed) return;
    const root = pipWindow.document.documentElement;
    root.setAttribute('data-theme', theme);
    if (isDarkTheme(theme)) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [pipWindow, theme]);

  const closePiP = useCallback(() => {
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
    }
    setPipWindow(null);
    setPipContainer(null);
  }, [pipWindow]);

  const openPiP = useCallback(async (): Promise<boolean> => {
    const api = getDocumentPiP();
    if (!api) return false;

    if (pipWindow && !pipWindow.closed) {
      pipWindow.focus();
      return true;
    }

    try {
      const win = await api.requestWindow({
        width: 360,
        height: mode === 'compact' ? 164 : 272,
      });

      copyStylesToWindow(win.document);
      win.document.title = 'AXIAR Desktop Widget';

      const root = win.document.documentElement;
      root.setAttribute('data-theme', theme);
      if (isDarkTheme(theme)) root.classList.add('dark');
      else root.classList.remove('dark');

      win.document.body.style.margin = '0';
      win.document.body.style.padding = '6px';
      win.document.body.style.height = '100vh';
      win.document.body.style.boxSizing = 'border-box';
      win.document.body.style.background = 'transparent';
      win.document.body.style.overflow = 'hidden';

      const mount = win.document.createElement('div');
      mount.style.width = '100%';
      mount.style.height = '100%';
      win.document.body.appendChild(mount);

      win.addEventListener('pagehide', () => {
        setPipWindow(null);
        setPipContainer(null);
      });

      setPipWindow(win);
      setPipContainer(mount);
      return true;
    } catch {
      return false;
    }
  }, [mode, pipWindow, theme]);

  return {
    pipSupported,
    pipActive: Boolean(pipWindow && !pipWindow.closed),
    pipContainer,
    openPiP,
    closePiP,
  };
}
