import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Crown,
  Globe,
  Headphones,
  Loader2,
  Lock,
  LogIn,
  MessageCircle,
  MessageSquareHeart,
  Monitor,
  Music2,
  Play,
  Radio,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { RealtimeHubController } from '../hooks/useRealtimeHub';
import type {
  ChatMessage,
  ChatSharedTrack,
  FeedbackEntry,
  ListenerPresence,
  LocalProfile,
  PrivateChatThreadSummary,
  Track,
} from '../types/music';
import { resolveApiUrl } from '../utils/apiBase';
import {
  getChatStrikeState,
  moderateChatMessage,
  recordProfanityStrike,
} from '../utils/chatModeration';
import { computeLiveSyncedPositionSec } from '../services/presenceService';
import {
  deletePrivateChatMessageFirestore,
  deletePublicChatMessageFirestore,
  replyFeedbackHostFirestore,
  sendPrivateChatFirestore,
  sendPublicChatFirestore,
  submitFeedbackFirestore,
  subscribeFeedbackFirestore,
  subscribePrivateMessagesFirestore,
  subscribePrivateThreadsHostFirestore,
  subscribePublicChatFirestore,
} from '../services/chatService';
import { CreatorSocialBar } from './CreatorSocialBar';
import { TrackCover } from './TrackCover';

type ConnectTab = 'public' | 'listen-along' | 'private' | 'feedback';

interface ConnectViewProps {
  user: User | null;
  localProfile?: LocalProfile | null;
  isHost: boolean;
  currentTrack: Track | null;
  realtime: RealtimeHubController;
  onSignIn: () => void;
  onLocalSignIn?: (displayName: string) => void;
  onPlaySharedTrack: (track: Track, startAtSec?: number) => void;
  onToast: (msg: string) => void;
}

function formatMessageTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function toSharedTrackPayload(track: Track): ChatSharedTrack {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    coverUrl: track.coverUrl,
    audioType: track.audioType === 'local' ? 'youtube' : track.audioType,
    audioUrl: track.audioType === 'local' ? '' : track.audioUrl,
    durationSec: track.durationSec,
    genre: track.genre,
    album: track.album,
    youtubeVideoId: track.youtubeVideoId,
    externalSource: track.externalSource,
  };
}

function sharedTrackToPlayable(shared: ChatSharedTrack): Track {
  return {
    id: shared.id,
    title: shared.title,
    artist: shared.artist,
    album: shared.album || 'Shared in Chat',
    genre: shared.genre || 'Pop',
    durationSec: shared.durationSec || 180,
    coverUrl: shared.coverUrl || '',
    audioType: shared.audioType,
    audioUrl: shared.audioUrl || '',
    chunkCount: 0,
    mimeType: 'audio/mpeg',
    fileSizeBytes: 0,
    uploaderUid: 'chat_share',
    uploaderName: 'AXIAR Lounge',
    isPublic: true,
    playCount: 0,
    createdAtMs: Date.now(),
    youtubeVideoId: shared.youtubeVideoId,
    externalSource: shared.externalSource,
  };
}

function mergeMessages(a: ChatMessage[], b: ChatMessage[], maxItems = 120): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const m of a) map.set(m.id, m);
  for (const m of b) map.set(m.id, m);
  return Array.from(map.values())
    .sort((x, y) => x.createdAtMs - y.createdAtMs)
    .slice(-maxItems);
}

function mergeFeedback(a: FeedbackEntry[], b: FeedbackEntry[], maxItems = 100): FeedbackEntry[] {
  const map = new Map<string, FeedbackEntry>();
  for (const f of a) map.set(f.id, f);
  for (const f of b) {
    const existing = map.get(f.id);
    if (!existing || (f.hostReply && !existing.hostReply)) {
      map.set(f.id, f);
    }
  }
  return Array.from(map.values())
    .sort((x, y) => y.createdAtMs - x.createdAtMs)
    .slice(0, maxItems);
}

export const ConnectView: React.FC<ConnectViewProps> = ({
  user,
  localProfile = null,
  isHost,
  currentTrack,
  realtime,
  onSignIn,
  onLocalSignIn,
  onPlaySharedTrack,
  onToast,
}) => {
  const [tab, setTab] = useState<ConnectTab>('public');
  const [quickNameDraft, setQuickNameDraft] = useState('');

  // Public Lounge state (Cloud Firestore + Local/Express merged)
  const [cloudPublicMessages, setCloudPublicMessages] = useState<ChatMessage[]>([]);
  const [serverPublicMessages, setServerPublicMessages] = useState<ChatMessage[]>([]);
  const [publicLoading, setPublicLoading] = useState(true);
  const [publicDraft, setPublicDraft] = useState('');
  const [publicSending, setPublicSending] = useState(false);
  const [attachTrackPublic, setAttachTrackPublic] = useState(false);

  // Private 1-on-1 Host DM state
  const [cloudPrivateThreads, setCloudPrivateThreads] = useState<PrivateChatThreadSummary[]>([]);
  const [serverPrivateThreads, setServerPrivateThreads] = useState<PrivateChatThreadSummary[]>([]);
  const [activeThreadUid, setActiveThreadUid] = useState<string>('');
  const [cloudPrivateMessages, setCloudPrivateMessages] = useState<ChatMessage[]>([]);
  const [serverPrivateMessages, setServerPrivateMessages] = useState<ChatMessage[]>([]);
  const [privateLoading, setPrivateLoading] = useState(false);
  const [privateDraft, setPrivateDraft] = useState('');
  const [privateSending, setPrivateSending] = useState(false);
  const [attachTrackPrivate, setAttachTrackPrivate] = useState(false);

  // Feedback & Song Requests state
  const [cloudFeedbackItems, setCloudFeedbackItems] = useState<FeedbackEntry[]>([]);
  const [serverFeedbackItems, setServerFeedbackItems] = useState<FeedbackEntry[]>([]);
  const [feedbackLoading, setFeedbackLoading] = useState(true);
  const [fbVisibility, setFbVisibility] = useState<'public' | 'private'>('public');
  const [fbCategory, setFbCategory] = useState<FeedbackEntry['category']>('feedback');
  const [fbRating, setFbRating] = useState<number>(5);
  const [fbMessage, setFbMessage] = useState('');
  const [fbSubmitting, setFbSubmitting] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [moderationWarning, setModerationWarning] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());

  const publicListRef = useRef<HTMLDivElement | null>(null);
  const privateListRef = useRef<HTMLDivElement | null>(null);
  const activeThreadRef = useRef<string>(activeThreadUid);
  activeThreadRef.current = activeThreadUid;

  const activeActorUid = user?.uid || localProfile?.id || '';
  const canChat = Boolean(user || localProfile);

  const publicMessages = useMemo(
    () =>
      mergeMessages(serverPublicMessages, cloudPublicMessages, 120).filter(
        (m) => !deletedIds.has(m.id)
      ),
    [serverPublicMessages, cloudPublicMessages, deletedIds]
  );

  const privateThreads = useMemo(() => {
    const map = new Map<string, PrivateChatThreadSummary>();
    for (const t of serverPrivateThreads) map.set(t.threadUid, t);
    for (const t of cloudPrivateThreads) {
      const existing = map.get(t.threadUid);
      if (!existing || t.lastMessageAtMs >= existing.lastMessageAtMs) {
        map.set(t.threadUid, t);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
  }, [serverPrivateThreads, cloudPrivateThreads]);

  const privateMessages = useMemo(
    () =>
      mergeMessages(serverPrivateMessages, cloudPrivateMessages, 120).filter(
        (m) => !deletedIds.has(m.id)
      ),
    [serverPrivateMessages, cloudPrivateMessages, deletedIds]
  );

  const feedbackItems = useMemo(
    () => mergeFeedback(serverFeedbackItems, cloudFeedbackItems, 100),
    [serverFeedbackItems, cloudFeedbackItems]
  );

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (user) {
      try {
        const token = await user.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      } catch {
        // Ignore token refresh errors
      }
    }
    if (localProfile) {
      headers['x-axiar-local-uid'] = localProfile.id;
      headers['x-axiar-local-name'] = localProfile.displayName;
    }
    return headers;
  }, [user, localProfile]);

  // 1. Live Global Cloud Firestore Subscription — Public Lounge (works across Web + Desktop .exe!)
  useEffect(() => {
    const unsub = subscribePublicChatFirestore(
      (msgs) => {
        setCloudPublicMessages(msgs);
        setPublicLoading(false);
      },
      () => {
        setPublicLoading(false);
      }
    );
    return () => unsub();
  }, []);

  // 2. Live Global Cloud Firestore Subscription — Feedback Wall & Private Feedback
  useEffect(() => {
    const unsub = subscribeFeedbackFirestore(
      user,
      isHost,
      (items) => {
        setCloudFeedbackItems(items);
        setFeedbackLoading(false);
      },
      () => {
        setFeedbackLoading(false);
      }
    );
    return () => unsub();
  }, [user, isHost]);

  // 3. Live Global Cloud Firestore Subscription — Private 1-on-1 Host Chat (Google signed-in users)
  useEffect(() => {
    if (!user) {
      setCloudPrivateThreads([]);
      setCloudPrivateMessages([]);
      return;
    }

    if (isHost) {
      const unsubThreads = subscribePrivateThreadsHostFirestore(
        (threads) => {
          setCloudPrivateThreads(threads);
          if (!activeThreadRef.current && threads.length > 0) {
            setActiveThreadUid(threads[0].threadUid);
          }
        },
        () => {}
      );
      return () => unsubThreads();
    } else {
      setActiveThreadUid(user.uid);
    }
  }, [user, isHost]);

  useEffect(() => {
    const targetUid = isHost ? activeThreadUid : user?.uid || '';
    if (!user || !targetUid) {
      setCloudPrivateMessages([]);
      return;
    }
    setPrivateLoading(true);
    const unsub = subscribePrivateMessagesFirestore(
      targetUid,
      (msgs) => {
        setCloudPrivateMessages(msgs);
        setPrivateLoading(false);
      },
      () => {
        setPrivateLoading(false);
      }
    );
    return () => unsub();
  }, [user, isHost, activeThreadUid]);

  // 4. Express / Local Server fallback loaders (supports Quick Local Profile & offline desktop persistence)
  const loadServerPublicMessages = useCallback(async () => {
    try {
      const resp = await fetch(resolveApiUrl('/api/chat/public'));
      const data = (await resp.json().catch(() => ({}))) as { messages?: ChatMessage[] };
      if (resp.ok && Array.isArray(data.messages)) {
        setServerPublicMessages(data.messages);
      }
    } catch {
      // Ignore offline fetch failure
    } finally {
      setPublicLoading(false);
    }
  }, []);

  const loadServerPrivateChat = useCallback(
    async (threadUid?: string) => {
      if (!canChat) {
        setServerPrivateMessages([]);
        setServerPrivateThreads([]);
        return;
      }
      setPrivateLoading(true);
      try {
        const headers = await getAuthHeaders();
        const params = new URLSearchParams();
        if (threadUid) params.set('threadUid', threadUid);
        else if (!isHost && activeActorUid) params.set('threadUid', activeActorUid);
        if (localProfile) {
          params.set('localUid', localProfile.id);
          params.set('localName', localProfile.displayName);
        }
        const qs = params.toString() ? `?${params.toString()}` : '';
        const resp = await fetch(resolveApiUrl(`/api/chat/private${qs}`), { headers });
        const data = (await resp.json().catch(() => ({}))) as {
          threads?: PrivateChatThreadSummary[];
          activeThreadUid?: string;
          messages?: ChatMessage[];
        };
        if (resp.ok) {
          if (Array.isArray(data.threads)) setServerPrivateThreads(data.threads);
          if (typeof data.activeThreadUid === 'string' && !activeThreadRef.current) {
            setActiveThreadUid(data.activeThreadUid);
          }
          if (Array.isArray(data.messages)) setServerPrivateMessages(data.messages);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setPrivateLoading(false);
      }
    },
    [canChat, getAuthHeaders, isHost, activeActorUid, localProfile]
  );

  const loadServerFeedback = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(resolveApiUrl('/api/feedback'), { headers });
      const data = (await resp.json().catch(() => ({}))) as { items?: FeedbackEntry[] };
      if (resp.ok && Array.isArray(data.items)) {
        setServerFeedbackItems(data.items);
      }
    } catch {
      // Ignore offline errors
    } finally {
      setFeedbackLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void loadServerPublicMessages();
    void loadServerFeedback();
  }, [loadServerPublicMessages, loadServerFeedback]);

  useEffect(() => {
    if (canChat) {
      if (!isHost && activeActorUid) {
        setActiveThreadUid(activeActorUid);
      }
      void loadServerPrivateChat(isHost ? activeThreadUid || undefined : activeActorUid || undefined);
    } else {
      setServerPrivateMessages([]);
      setServerPrivateThreads([]);
      setActiveThreadUid('');
    }
  }, [canChat, isHost, activeActorUid, activeThreadUid, loadServerPrivateChat]);

  // 5. Live WebSocket updates (for Web instant server broadcasts)
  useEffect(() => {
    return realtime.subscribe((event) => {
      if (event.type === 'chat:public') {
        setServerPublicMessages((prev) =>
          prev.some((m) => m.id === event.message.id) ? prev : [...prev, event.message].slice(-100)
        );
      } else if (event.type === 'chat:private') {
        const incoming = event.message;
        const threadId = incoming.threadUid || '';
        if (isHost && threadId) {
          setServerPrivateThreads((prev) => {
            const existing = prev.find((t) => t.threadUid === threadId);
            const updated: PrivateChatThreadSummary = {
              threadUid: threadId,
              userName: !incoming.isHost
                ? incoming.senderName
                : existing?.userName || 'AXIAR Listener',
              userPhotoUrl: !incoming.isHost
                ? incoming.senderPhotoUrl
                : existing?.userPhotoUrl || null,
              lastMessage: incoming.text,
              lastMessageAtMs: incoming.createdAtMs,
              messageCount: (existing?.messageCount || 0) + 1,
            };
            return [updated, ...prev.filter((t) => t.threadUid !== threadId)];
          });
        }
        if (!isHost || activeThreadRef.current === threadId || !activeThreadRef.current) {
          if (isHost && !activeThreadRef.current && threadId) {
            setActiveThreadUid(threadId);
          }
          setServerPrivateMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming].slice(-120)
          );
        }
      } else if (event.type === 'feedback:new') {
        setServerFeedbackItems((prev) =>
          prev.some((f) => f.id === event.entry.id) ? prev : [event.entry, ...prev]
        );
      } else if (event.type === 'feedback:updated') {
        setServerFeedbackItems((prev) =>
          prev.map((f) => (f.id === event.entry.id ? event.entry : f))
        );
      }
    });
  }, [realtime, isHost]);

  useEffect(() => {
    if (tab === 'public' && publicMessages.length > 0 && publicListRef.current) {
      publicListRef.current.scrollTop = publicListRef.current.scrollHeight;
    }
  }, [publicMessages.length, tab]);

  useEffect(() => {
    if (tab === 'private' && privateMessages.length > 0 && privateListRef.current) {
      privateListRef.current.scrollTop = privateListRef.current.scrollHeight;
    }
  }, [privateMessages.length, tab]);

  const handleQuickProfileStart = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickNameDraft.trim();
    if (cleaned.length < 2) {
      onToast('Enter a display name (at least 2 characters) to join chat.');
      return;
    }
    if (onLocalSignIn) {
      onLocalSignIn(cleaned);
      setQuickNameDraft('');
      onToast(`Joined AXIAR Lounge as ${cleaned}!`);
    } else {
      onSignIn();
    }
  };

  const applyModerationGate = useCallback(
    (rawText: string): { allowed: boolean; text: string } => {
      if (!isHost) {
        const strikeState = getChatStrikeState();
        if (strikeState.mutedRemainingSec > 0) {
          const msg = `Chat temporarily paused (${strikeState.mutedRemainingSec}s left) due to repeated abusive language.`;
          setModerationWarning(msg);
          onToast(msg);
          return { allowed: false, text: '' };
        }
      }
      const mod = moderateChatMessage(rawText);
      if (mod.flagged) {
        if (!isHost) {
          const strike = recordProfanityStrike();
          setModerationWarning(strike.warningBanner);
          onToast(strike.warningBanner);
        } else {
          setModerationWarning(mod.warningMessage);
        }
      }
      return { allowed: true, text: mod.cleanText };
    },
    [isHost, onToast]
  );

  const handleDeleteMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!isHost) return;
      setDeletingMsgId(msg.id);
      setDeletedIds((prev) => {
        const next = new Set(prev);
        next.add(msg.id);
        return next;
      });
      setCloudPublicMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setServerPublicMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setCloudPrivateMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setServerPrivateMessages((prev) => prev.filter((m) => m.id !== msg.id));

      try {
        if (user) {
          if (msg.room === 'public') {
            await deletePublicChatMessageFirestore(msg.id);
          } else {
            const targetThread = msg.threadUid || activeThreadRef.current;
            if (targetThread) {
              await deletePrivateChatMessageFirestore(targetThread, msg.id);
            }
          }
        }
        onToast('Message deleted by Host.');
      } catch {
        onToast('Removed message from view.');
      } finally {
        setDeletingMsgId(null);
      }
    },
    [isHost, user, onToast]
  );

  const handleListenAlong = useCallback(
    (listener: ListenerPresence) => {
      const liveTrack = listener.currentTrack;
      if (!liveTrack || !liveTrack.title) {
        onToast(`${listener.displayName} is not playing a song right now.`);
        return;
      }
      const syncedPos = Math.floor(computeLiveSyncedPositionSec(listener));
      const playable: Track = {
        id: liveTrack.id || `live_${listener.sessionId}`,
        title: liveTrack.title,
        artist: liveTrack.artist || 'Unknown Artist',
        album: liveTrack.album || 'Listen Along',
        genre: 'Pop',
        durationSec: liveTrack.durationSec || 210,
        coverUrl: liveTrack.coverUrl || '',
        audioType: 'youtube',
        audioUrl: '',
        chunkCount: 0,
        mimeType: 'audio/mpeg',
        fileSizeBytes: 0,
        uploaderUid: listener.uid || 'listen_along',
        uploaderName: listener.displayName,
        isPublic: true,
        playCount: 0,
        createdAtMs: Date.now(),
        externalSource: 'youtube',
      };
      onPlaySharedTrack(playable, syncedPos);
      onToast(
        `Listening along live with ${listener.displayName} — ${liveTrack.title}${
          syncedPos > 3 ? ` (synced to ${Math.floor(syncedPos / 60)}:${String(syncedPos % 60).padStart(2, '0')})` : ''
        }`
      );
    },
    [onPlaySharedTrack, onToast]
  );

  const handleSendPublic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canChat) {
      onSignIn();
      return;
    }
    const rawText = publicDraft.trim();
    const sharedTrack = attachTrackPublic && currentTrack ? toSharedTrackPayload(currentTrack) : null;
    if (!rawText && !sharedTrack) return;

    const gated = applyModerationGate(rawText);
    if (!gated.allowed) return;
    const text = gated.text;

    setPublicSending(true);
    try {
      if (user) {
        const msg = await sendPublicChatFirestore(user, isHost, text, sharedTrack);
        setCloudPublicMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        setPublicDraft('');
        setAttachTrackPublic(false);
        return;
      }

      const headers = await getAuthHeaders();
      const resp = await fetch(resolveApiUrl('/api/chat/public'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ text, sharedTrack, localProfile }),
      });
      const data = (await resp.json().catch(() => ({}))) as { message?: ChatMessage; error?: string };
      if (!resp.ok) {
        onToast(data.error || 'Could not send message.');
        return;
      }
      if (data.message) {
        setServerPublicMessages((prev) =>
          prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!]
        );
      }
      setPublicDraft('');
      setAttachTrackPublic(false);
    } catch {
      onToast('Could not send message right now. Please try again.');
    } finally {
      setPublicSending(false);
    }
  };

  const handleSendPrivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canChat) {
      onSignIn();
      return;
    }
    const rawText = privateDraft.trim();
    const sharedTrack = attachTrackPrivate && currentTrack ? toSharedTrackPayload(currentTrack) : null;
    if (!rawText && !sharedTrack) return;
    if (isHost && !activeThreadUid) {
      onToast('Select a listener conversation on the left to reply.');
      return;
    }

    const gated = applyModerationGate(rawText);
    if (!gated.allowed) return;
    const text = gated.text;

    const targetThreadUid = isHost ? activeThreadUid : activeActorUid;
    setPrivateSending(true);
    try {
      if (user) {
        const threadMeta = privateThreads.find((t) => t.threadUid === targetThreadUid);
        const msg = await sendPrivateChatFirestore(
          user,
          isHost,
          targetThreadUid,
          text,
          sharedTrack,
          threadMeta ? { userName: threadMeta.userName, userPhotoUrl: threadMeta.userPhotoUrl } : undefined
        );
        setCloudPrivateMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        setPrivateDraft('');
        setAttachTrackPrivate(false);
        return;
      }

      const headers = await getAuthHeaders();
      const resp = await fetch(resolveApiUrl('/api/chat/private'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text,
          sharedTrack,
          threadUid: targetThreadUid,
          localProfile,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { message?: ChatMessage; error?: string };
      if (!resp.ok) {
        onToast(data.error || 'Could not send private message.');
        return;
      }
      if (data.message) {
        setServerPrivateMessages((prev) =>
          prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!]
        );
      }
      setPrivateDraft('');
      setAttachTrackPrivate(false);
    } catch {
      onToast('Could not send private message right now.');
    } finally {
      setPrivateSending(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canChat) {
      onSignIn();
      return;
    }
    const rawMsg = fbMessage.trim();
    if (rawMsg.length < 2) {
      onToast('Write a short message first.');
      return;
    }
    const gated = applyModerationGate(rawMsg);
    if (!gated.allowed) return;
    const msg = gated.text;

    setFbSubmitting(true);
    try {
      if (user) {
        const entry = await submitFeedbackFirestore(user, isHost, {
          visibility: fbVisibility,
          category: fbCategory,
          rating: fbRating,
          message: msg,
        });
        setCloudFeedbackItems((prev) => (prev.some((f) => f.id === entry.id) ? prev : [entry, ...prev]));
        setFbMessage('');
        onToast(
          fbVisibility === 'private'
            ? 'Sent privately to Host (Pratyaksh)!'
            : 'Posted to Public Feedback Wall!'
        );
        return;
      }

      const headers = await getAuthHeaders();
      const resp = await fetch(resolveApiUrl('/api/feedback'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          visibility: fbVisibility,
          category: fbCategory,
          rating: fbRating,
          message: msg,
          localProfile,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { entry?: FeedbackEntry; error?: string };
      if (!resp.ok) {
        onToast(data.error || 'Could not submit feedback.');
        return;
      }
      if (data.entry) {
        setServerFeedbackItems((prev) =>
          prev.some((f) => f.id === data.entry!.id) ? prev : [data.entry!, ...prev]
        );
      }
      setFbMessage('');
      onToast(
        fbVisibility === 'private'
          ? 'Saved privately for Host (Pratyaksh)!'
          : 'Posted to Feedback Wall!'
      );
    } catch {
      onToast('Could not submit feedback right now.');
    } finally {
      setFbSubmitting(false);
    }
  };

  const handleHostReply = async (feedbackId: string) => {
    const reply = (replyDrafts[feedbackId] || '').trim();
    if (!reply || !isHost) return;
    setReplyingId(feedbackId);
    try {
      const isCloudItem = cloudFeedbackItems.some((item) => item.id === feedbackId);
      if (user && isCloudItem) {
        await replyFeedbackHostFirestore(feedbackId, reply);
        setCloudFeedbackItems((prev) =>
          prev.map((item) =>
            item.id === feedbackId ? { ...item, hostReply: reply, hostReplyAtMs: Date.now() } : item
          )
        );
      } else {
        const headers = await getAuthHeaders();
        const resp = await fetch(resolveApiUrl(`/api/feedback/${encodeURIComponent(feedbackId)}/reply`), {
          method: 'POST',
          headers,
          body: JSON.stringify({ reply }),
        });
        const data = (await resp.json().catch(() => ({}))) as { entry?: FeedbackEntry; error?: string };
        if (!resp.ok) {
          onToast(data.error || 'Could not post Host reply.');
          return;
        }
        if (data.entry) {
          setServerFeedbackItems((prev) =>
            prev.map((item) => (item.id === data.entry!.id ? data.entry! : item))
          );
        }
      }
      setReplyDrafts((prev) => ({ ...prev, [feedbackId]: '' }));
      onToast('Host reply published!');
    } catch {
      onToast('Could not send Host reply.');
    } finally {
      setReplyingId(null);
    }
  };

  const renderMessageBubble = (msg: ChatMessage) => {
    const isMine = Boolean(activeActorUid && msg.senderUid === activeActorUid);
    return (
      <div key={msg.id} className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
        <div className="flex items-center gap-1.5 mb-1 px-1">
          <span className="text-[11px] font-semibold text-[var(--text-primary)]">{msg.senderName}</span>
          {msg.isHost && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
              <Crown size={10} aria-hidden="true" />
              Host
            </span>
          )}
          <span className="text-[10px] font-mono-tabular text-[var(--text-muted)]">
            {formatMessageTime(msg.createdAtMs)}
          </span>
          {isHost && (
            <button
              type="button"
              disabled={deletingMsgId === msg.id}
              onClick={() => void handleDeleteMessage(msg)}
              title="Delete message (Host Moderation)"
              aria-label={`Delete message from ${msg.senderName}`}
              className="ml-1 p-1 rounded-md text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Trash2 size={11} aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed space-y-2 ${
            isMine
              ? 'bg-[var(--accent)] text-[var(--accent-contrast)] rounded-tr-sm'
              : msg.isHost
              ? 'bg-[var(--accent-soft)] border border-[var(--accent)]/40 text-[var(--text-primary)] rounded-tl-sm'
              : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-tl-sm'
          }`}
        >
          <p className="whitespace-pre-wrap break-words">{msg.text}</p>

          {msg.sharedTrack && (
            <div
              className={`flex items-center gap-2.5 p-2 rounded-xl border ${
                isMine
                  ? 'bg-black/20 border-black/20'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
              }`}
            >
              <TrackCover
                src={msg.sharedTrack.coverUrl}
                alt={msg.sharedTrack.title}
                className="w-10 h-10 rounded-lg shrink-0"
                iconSize={16}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">{msg.sharedTrack.title}</p>
                <p className="text-[11px] opacity-80 truncate">{msg.sharedTrack.artist}</p>
              </div>
              <button
                type="button"
                onClick={() => onPlaySharedTrack(sharedTrackToPlayable(msg.sharedTrack!))}
                aria-label={`Play ${msg.sharedTrack.title}`}
                className="w-8 h-8 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0 hover:scale-105 transition-transform cursor-pointer"
              >
                <Play size={13} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderQuickJoinBar = (ctaHint: string) => (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 py-1">
      {onLocalSignIn ? (
        <form onSubmit={handleQuickProfileStart} className="flex-1 flex items-center gap-2">
          <input
            type="text"
            maxLength={32}
            value={quickNameDraft}
            onChange={(e) => setQuickNameDraft(e.target.value)}
            placeholder={ctaHint}
            aria-label="Enter display name to join chat"
            className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <UserCheck size={14} aria-hidden="true" />
            Join Chat
          </button>
        </form>
      ) : null}
      <button
        type="button"
        onClick={onSignIn}
        className="min-h-[40px] px-4 py-1.5 rounded-xl border border-[var(--border-strong)] hover:border-[var(--accent)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
      >
        <LogIn size={14} aria-hidden="true" />
        Sign in with Google
      </button>
    </div>
  );

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <section className="rounded-2xl nomus-surface border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            <MessageCircle size={14} aria-hidden="true" />
            <span>Connect with Pratyaksh (Host) &amp; Community</span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-400 normal-case tracking-normal font-medium font-mono-tabular">
              <Users size={12} aria-hidden="true" />
              {realtime.onlineCount} online
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="normal-case tracking-normal font-medium text-[var(--text-secondary)]">
              {user ? 'Cloud Live Sync Active' : localProfile ? `Quick Profile: ${localProfile.displayName}` : 'Instant Join Ready'}
            </span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            AXIAR Live Lounge &amp; Direct Host Chat
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-2xl">
            Chat in real time across Web and Windows Desktop, drop a 1-on-1 Private Message directly to Pratyaksh, share what you&apos;re listening to, or connect on YouTube &amp; Discord.
          </p>
          <div className="pt-1">
            <CreatorSocialBar compact onCopied={onToast} />
          </div>
        </div>

        {/* Segmented Tab Switcher */}
        <div
          role="tablist"
          aria-label="Connect sections"
          className="inline-flex flex-wrap p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] gap-1 self-start"
        >
          {[
            { id: 'public' as const, label: 'Public Lounge', icon: <Globe size={14} aria-hidden="true" /> },
            {
              id: 'listen-along' as const,
              label: `Listen Along (${(realtime?.liveListeners || []).length})`,
              icon: <Headphones size={14} aria-hidden="true" />,
            },
            {
              id: 'private' as const,
              label: isHost ? `Host Inbox (${privateThreads.length})` : 'Private Host DM',
              icon: <Lock size={14} aria-hidden="true" />,
            },
            {
              id: 'feedback' as const,
              label: `Feedback (${feedbackItems.length})`,
              icon: <MessageSquareHeart size={14} aria-hidden="true" />,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </section>

      {moderationWarning && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert size={15} className="text-amber-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{moderationWarning}</span>
          </div>
          <button
            type="button"
            onClick={() => setModerationWarning(null)}
            aria-label="Dismiss warning"
            className="text-amber-300/80 hover:text-amber-200 cursor-pointer shrink-0"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* TAB 1B: LIVE LISTENERS & LISTEN ALONG (VISIBLE TO ALL USERS) */}
      {tab === 'listen-along' && (
        <section className="rounded-2xl nomus-surface border p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <Radio size={14} className="animate-pulse" aria-hidden="true" />
                <span>Live Community Pulse · {realtime.onlineCount} Online Now</span>
              </div>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                Active AXIAR Listeners &amp; Listen Along Live
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                See what everyone is vibing to right now and click <strong>Listen Along</strong> to sync your player to their exact song and timestamp.
              </p>
            </div>
          </div>

          {(realtime?.liveListeners || []).length === 0 ? (
            <div className="py-12 text-center space-y-2 rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)]">
              <Headphones size={26} className="mx-auto text-[var(--accent)]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Play any song while signed in to appear live!
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Friends on AXIAR Windows PC, Web, and Discord can click Listen Along to sync directly with your live session.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(realtime?.liveListeners || []).map((listener) => {
                const isSelf = Boolean(user?.uid && listener.uid === user.uid);
                const PlatformIcon =
                  listener.platform === 'windows-exe'
                    ? Monitor
                    : listener.platform === 'mobile'
                    ? Smartphone
                    : Globe;
                return (
                  <article
                    key={listener.sessionId}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 p-4 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            listener.isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400/70'
                          }`}
                          aria-hidden="true"
                        />
                        <p className="text-sm font-bold text-[var(--text-primary)] truncate">
                          {listener.displayName}
                          {isSelf ? ' (You)' : ''}
                        </p>
                        {listener.isHost && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold uppercase tracking-wider shrink-0">
                            <Crown size={9} aria-hidden="true" />
                            Host
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)] shrink-0">
                        <PlatformIcon size={11} aria-hidden="true" />
                        {listener.platform === 'windows-exe'
                          ? 'PC .exe'
                          : listener.platform === 'mobile'
                          ? 'Mobile'
                          : 'Web'}
                      </span>
                    </div>

                    {listener.currentTrack ? (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                        <TrackCover
                          src={listener.currentTrack.coverUrl}
                          alt={listener.currentTrack.title}
                          className="w-12 h-12 rounded-lg shrink-0"
                          iconSize={16}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] uppercase tracking-wider font-semibold text-emerald-400">
                            {listener.isPlaying ? 'Listening Live' : 'Paused'}
                          </p>
                          <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {listener.currentTrack.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            {listener.currentTrack.artist}
                          </p>
                        </div>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleListenAlong(listener)}
                            className="axiar-press px-3 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <Headphones size={12} aria-hidden="true" />
                            Listen Along
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                        Online on AXIAR · Browsing music
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 1: PUBLIC LOUNGE */}
      {tab === 'public' && (
        <section className="rounded-2xl nomus-surface border flex flex-col h-[560px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe size={16} className="text-[var(--accent)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Public Music Lounge
              </h3>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">
              {user ? 'Real-time cloud sync across Web & Desktop' : 'Visible to AXIAR listeners'}
            </span>
          </div>

          <div ref={publicListRef} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {publicLoading && publicMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)] gap-2">
                <Loader2 size={16} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                Loading live lounge...
              </div>
            ) : publicMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-2">
                <Sparkles size={26} className="text-[var(--accent)]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Start the conversation!
                </p>
                <p className="text-xs text-[var(--text-muted)] max-w-sm">
                  Say hi to Pratyaksh &amp; fellow listeners, or share the song you&apos;re vibing to right now.
                </p>
              </div>
            ) : (
              publicMessages.map(renderMessageBubble)
            )}
          </div>

          <div className="p-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 space-y-2">
            {attachTrackPublic && currentTrack && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-xs">
                <span className="truncate text-[var(--text-primary)]">
                  Attaching: <strong>{currentTrack.title}</strong> — {currentTrack.artist}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachTrackPublic(false)}
                  aria-label="Remove attached song"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            )}

            {!canChat ? (
              renderQuickJoinBar('Enter your name to start chatting instantly...')
            ) : (
              <div className="space-y-2">
                {!user && localProfile && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] px-0.5">
                    <span>Chatting as {localProfile.displayName}</span>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="text-[var(--accent)] hover:underline font-medium cursor-pointer"
                    >
                      Connect Google for global cloud sync
                    </button>
                  </div>
                )}
                <form onSubmit={handleSendPublic} className="flex items-center gap-2">
                  {currentTrack && (
                    <button
                      type="button"
                      onClick={() => setAttachTrackPublic((p) => !p)}
                      title="Attach Now Playing song card"
                      aria-label="Attach Now Playing song"
                      className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                        attachTrackPublic
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--accent)]'
                      }`}
                    >
                      <Music2 size={16} aria-hidden="true" />
                    </button>
                  )}
                  <input
                    type="text"
                    maxLength={600}
                    value={publicDraft}
                    onChange={(e) => setPublicDraft(e.target.value)}
                    placeholder="Write a public message to everyone..."
                    aria-label="Public lounge message"
                    className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.94 }}
                    disabled={publicSending || (!publicDraft.trim() && !attachTrackPublic)}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {publicSending ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Send size={14} aria-hidden="true" />
                    )}
                    Send
                  </motion.button>
                </form>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: PRIVATE 1-ON-1 HOST CHAT */}
      {tab === 'private' && (
        <section className="rounded-2xl nomus-surface border overflow-hidden">
          {!canChat ? (
            <div className="p-8 sm:p-10 text-center space-y-4 max-w-lg mx-auto">
              <Lock size={28} className="mx-auto text-[var(--accent)]" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Private 1-on-1 Chat with Host (Pratyaksh)
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Enter your name to start messaging right away, or sign in with Google for cross-device private cloud sync with Pratyaksh.
              </p>
              {renderQuickJoinBar('Your name for private Host DM...')}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 h-[560px]">
              {/* Host Multi-Thread Inbox Sidebar */}
              {isHost && (
                <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] flex flex-col min-h-0 max-h-[180px] lg:max-h-none overflow-y-auto">
                  <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Crown size={13} className="text-[var(--accent)]" aria-hidden="true" />
                      Host Private Inbox
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      {privateThreads.length}
                    </span>
                  </div>
                  {privateThreads.length === 0 ? (
                    <p className="p-4 text-xs text-[var(--text-muted)]">
                      No private messages from listeners yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {privateThreads.map((thread) => {
                        const active = activeThreadUid === thread.threadUid;
                        return (
                          <button
                            key={thread.threadUid}
                            type="button"
                            onClick={() => {
                              setActiveThreadUid(thread.threadUid);
                              void loadServerPrivateChat(thread.threadUid);
                            }}
                            className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                              active ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-surface-hover)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={`text-xs font-semibold truncate ${
                                  active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {thread.userName}
                              </p>
                              <span className="text-[10px] font-mono-tabular text-[var(--text-muted)] shrink-0">
                                {formatMessageTime(thread.lastMessageAtMs)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] truncate">
                              {thread.lastMessage}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Active Private Conversation */}
              <div className={`${isHost ? 'lg:col-span-8' : 'lg:col-span-12'} flex flex-col min-h-0`}>
                <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck size={16} className="text-emerald-400 shrink-0" aria-hidden="true" />
                    <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                      {isHost
                        ? privateThreads.find((t) => t.threadUid === activeThreadUid)?.userName ||
                          'Select a Listener Thread'
                        : 'Private DM · Pratyaksh (AXIAR Host)'}
                    </h3>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                    {user ? 'Cloud Encrypted · Only you & Host' : 'Local Profile DM'}
                  </span>
                </div>

                <div ref={privateListRef} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                  {privateLoading && privateMessages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)] gap-2">
                      <Loader2 size={16} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                      Loading private messages...
                    </div>
                  ) : privateMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center space-y-2">
                      <Lock size={24} className="text-[var(--accent)]" aria-hidden="true" />
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        {isHost
                          ? 'No messages in this conversation'
                          : 'Send a direct private message to Pratyaksh'}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] max-w-sm">
                        Ask for a custom song upload, share personal feedback, or just say hello — replies arrive in real time!
                      </p>
                    </div>
                  ) : (
                    privateMessages.map(renderMessageBubble)
                  )}
                </div>

                <div className="p-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 space-y-2">
                  {attachTrackPrivate && currentTrack && (
                    <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-xs">
                      <span className="truncate text-[var(--text-primary)]">
                        Attaching: <strong>{currentTrack.title}</strong> — {currentTrack.artist}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachTrackPrivate(false)}
                        aria-label="Remove attached song"
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleSendPrivate} className="flex items-center gap-2">
                    {currentTrack && (
                      <button
                        type="button"
                        onClick={() => setAttachTrackPrivate((p) => !p)}
                        title="Attach Now Playing song"
                        aria-label="Attach Now Playing song"
                        className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          attachTrackPrivate
                            ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--accent)]'
                        }`}
                      >
                        <Music2 size={16} aria-hidden="true" />
                      </button>
                    )}
                    <input
                      type="text"
                      maxLength={800}
                      value={privateDraft}
                      onChange={(e) => setPrivateDraft(e.target.value)}
                      placeholder={
                        isHost
                          ? 'Reply privately to this listener...'
                          : 'Write a private message to Host...'
                      }
                      aria-label="Private message"
                      className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.94 }}
                      disabled={privateSending || (!privateDraft.trim() && !attachTrackPrivate)}
                      className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {privateSending ? (
                        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Send size={14} aria-hidden="true" />
                      )}
                      Send
                    </motion.button>
                  </form>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: PUBLIC & PRIVATE FEEDBACK + SONG REQUESTS */}
      {tab === 'feedback' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Submission Form */}
          <div className="lg:col-span-5 rounded-2xl nomus-surface border p-5 space-y-4 h-fit">
            <div>
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Send Feedback or Song Request
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Choose Public to display on the community wall, or Private so only Pratyaksh (Host) sees it.
              </p>
            </div>

            <form onSubmit={handleSubmitFeedback} className="space-y-4">
              {/* Public vs Private Visibility Toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFbVisibility('public')}
                  className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    fbVisibility === 'public'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Globe size={13} aria-hidden="true" />
                  Public Wall
                </button>
                <button
                  type="button"
                  onClick={() => setFbVisibility('private')}
                  className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    fbVisibility === 'private'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Lock size={13} aria-hidden="true" />
                  Private to Host
                </button>
              </div>

              {/* Category */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'feedback' as const, label: 'Feedback' },
                  { id: 'song-request' as const, label: 'Song Request' },
                  { id: 'feature' as const, label: 'Feature Idea' },
                  { id: 'bug' as const, label: 'Bug Report' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setFbCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                      fbCategory === cat.id
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)] font-semibold'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Rating */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Experience Rating
                </span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFbRating(star)}
                      aria-label={`Rate ${star} stars`}
                      className="p-1 cursor-pointer transition-transform hover:scale-110"
                    >
                      <Star
                        size={18}
                        className={star <= fbRating ? 'text-amber-400' : 'text-[var(--text-muted)]'}
                        fill={star <= fbRating ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={4}
                maxLength={800}
                value={fbMessage}
                onChange={(e) => setFbMessage(e.target.value)}
                placeholder="Tell Pratyaksh what you love, request a song/playlist, or suggest an idea for AXIAR..."
                aria-label="Feedback message"
                className="w-full p-3.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] resize-none"
              />

              {!canChat ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogIn size={14} aria-hidden="true" />
                  Sign in or Set Quick Profile to Submit
                </button>
              ) : (
                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.97 }}
                  disabled={fbSubmitting || fbMessage.trim().length < 2}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {fbSubmitting ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Send size={14} aria-hidden="true" />
                  )}
                  {fbVisibility === 'private' ? 'Send Privately to Host' : 'Publish to Feedback Wall'}
                </motion.button>
              )}
            </form>
          </div>

          {/* Feedback Wall & Host Replies */}
          <div className="lg:col-span-7 space-y-3">
            {feedbackLoading && feedbackItems.length === 0 ? (
              <div className="rounded-2xl nomus-surface border p-8 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 size={16} className="animate-spin text-[var(--accent)]" aria-hidden="true" />
                Loading community feedback...
              </div>
            ) : feedbackItems.length === 0 ? (
              <div className="rounded-2xl nomus-surface border p-8 text-center space-y-2">
                <MessageSquareHeart size={26} className="mx-auto text-[var(--accent)]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  No feedback entries yet
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Be the first to share a rating, song request, or idea with Pratyaksh!
                </p>
              </div>
            ) : (
              feedbackItems.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-2xl nomus-surface border p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {entry.authorName}
                      </span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        {entry.category.replace('-', ' ')}
                      </span>
                      {entry.visibility === 'private' && (
                        <>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="inline-flex items-center gap-1 text-amber-300 text-[11px] font-semibold">
                            <Lock size={10} aria-hidden="true" />
                            Private
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          size={13}
                          className={i < entry.rating ? 'text-amber-400' : 'text-[var(--text-muted)]/40'}
                          fill={i < entry.rating ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                  </div>

                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                    {entry.message}
                  </p>

                  {entry.hostReply && (
                    <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/35 p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent)]">
                        <Crown size={12} aria-hidden="true" />
                        Host Reply · Pratyaksh
                      </div>
                      <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                        {entry.hostReply}
                      </p>
                    </div>
                  )}

                  {isHost && !entry.hostReply && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={600}
                        value={replyDrafts[entry.id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [entry.id]: e.target.value }))
                        }
                        placeholder="Write official Host reply..."
                        className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        disabled={replyingId === entry.id || !(replyDrafts[entry.id] || '').trim()}
                        onClick={() => void handleHostReply(entry.id)}
                        className="min-h-[36px] px-3 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {replyingId === entry.id ? 'Sending...' : 'Reply'}
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
};
