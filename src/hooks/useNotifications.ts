import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppNotification, AppView } from '../types/music';

const NOTIFICATIONS_STORAGE_KEY = 'axiar_v7_notifications';
const PUSH_PREF_KEY = 'axiar_v7_push_enabled';

function loadInitialNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as AppNotification[];
      }
    }
  } catch {
    // Ignore storage errors
  }

  return [
    {
      id: 'welcome_axiar_v7',
      title: 'Welcome to AXIAR v7.0',
      message:
        'Explore Global Song Search, Spotify & YT Music Sync, Listening Analytics, and Live Host Chat!',
      category: 'system',
      createdAtMs: Date.now(),
      read: false,
      actionView: 'discover',
    },
  ];
}

export interface NotificationsController {
  notifications: AppNotification[];
  unreadCount: number;
  browserPermission: NotificationPermission | 'unsupported';
  desktopPushEnabled: boolean;
  pushNotification: (
    item: Omit<AppNotification, 'id' | 'createdAtMs' | 'read'> & { id?: string; createdAtMs?: number }
  ) => void;
  markAsRead: (id: string) => void;
  markAllRead: () => void;
  dismissNotification: (id: string) => void;
  clearAll: () => void;
  toggleDesktopPush: () => Promise<boolean>;
}

export function useNotifications(): NotificationsController {
  const [notifications, setNotifications] = useState<AppNotification[]>(() => loadInitialNotifications());
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });
  const [desktopPushEnabled, setDesktopPushEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PUSH_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications.slice(0, 40)));
    } catch {
      // Ignore storage quota errors
    }
  }, [notifications]);

  const pushNotification = useCallback(
    (
      item: Omit<AppNotification, 'id' | 'createdAtMs' | 'read'> & {
        id?: string;
        createdAtMs?: number;
      }
    ) => {
      const next: AppNotification = {
        id: item.id || `ntf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: item.title,
        message: item.message,
        category: item.category,
        actionView: item.actionView as AppView | undefined,
        createdAtMs: item.createdAtMs || Date.now(),
        read: false,
      };

      setNotifications((prev) => {
        if (prev.some((n) => n.id === next.id)) return prev;
        return [next, ...prev].slice(0, 40);
      });

      // Dispatch real OS / Desktop notification when enabled and permitted
      if (
        desktopPushEnabled &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        try {
          new window.Notification(next.title, {
            body: next.message,
            icon: '/pwa-192x192.png',
            silent: false,
          });
        } catch {
          // Ignore notification constructor restrictions in restricted iframes
        }
      }
    },
    [desktopPushEnabled]
  );

  const markAsRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  const toggleDesktopPush = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      return false;
    }

    if (desktopPushEnabled) {
      setDesktopPushEnabled(false);
      try {
        localStorage.setItem(PUSH_PREF_KEY, 'false');
      } catch {
        // Ignore
      }
      return false;
    }

    let perm = window.Notification.permission;
    if (perm === 'default') {
      try {
        perm = await window.Notification.requestPermission();
      } catch {
        perm = 'denied';
      }
    }
    setBrowserPermission(perm);

    if (perm === 'granted') {
      setDesktopPushEnabled(true);
      try {
        localStorage.setItem(PUSH_PREF_KEY, 'true');
      } catch {
        // Ignore
      }
      try {
        new window.Notification('AXIAR v7.0 Notifications Enabled', {
          body: 'You will get instant alerts for new drops, Host replies, and listening milestones.',
          icon: '/pwa-192x192.png',
        });
      } catch {
        // Ignore
      }
      return true;
    }
    return false;
  }, [desktopPushEnabled]);

  const unreadCount = useMemo(
    () => notifications.reduce((acc, n) => acc + (n.read ? 0 : 1), 0),
    [notifications]
  );

  return {
    notifications,
    unreadCount,
    browserPermission,
    desktopPushEnabled,
    pushNotification,
    markAsRead,
    markAllRead,
    dismissNotification,
    clearAll,
    toggleDesktopPush,
  };
}
