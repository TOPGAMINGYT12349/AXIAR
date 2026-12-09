import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ChatMessage,
  ChatSharedTrack,
  FeedbackEntry,
  PrivateChatThreadSummary,
} from '../types/music';

function safeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function timestampToMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function parseSharedTrack(raw: unknown): ChatSharedTrack | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as ChatSharedTrack;
    if (parsed && typeof parsed.id === 'string' && typeof parsed.title === 'string') {
      return parsed;
    }
  } catch {
    // Ignore malformed sharedTrackJson
  }
  return null;
}

function serializeSharedTrack(sharedTrack?: ChatSharedTrack | null): string {
  if (!sharedTrack) return '';
  try {
    const compact: ChatSharedTrack = {
      id: String(sharedTrack.id || '').slice(0, 120),
      title: String(sharedTrack.title || '').slice(0, 120),
      artist: String(sharedTrack.artist || 'Unknown Artist').slice(0, 100),
      coverUrl: /^https?:\/\//i.test(sharedTrack.coverUrl || '') ? sharedTrack.coverUrl.slice(0, 400) : '',
      audioType: sharedTrack.audioType === 'local' ? 'youtube' : sharedTrack.audioType,
      audioUrl: /^https?:\/\//i.test(sharedTrack.audioUrl || '') ? sharedTrack.audioUrl.slice(0, 400) : '',
      durationSec: Math.max(1, Math.min(3600, Math.round(sharedTrack.durationSec || 180))),
      genre: sharedTrack.genre || 'Pop',
      album: String(sharedTrack.album || 'Single').slice(0, 100),
      youtubeVideoId: sharedTrack.youtubeVideoId ? String(sharedTrack.youtubeVideoId).slice(0, 32) : undefined,
      externalSource: sharedTrack.externalSource,
    };
    const json = JSON.stringify(compact);
    return json.length <= 2400 ? json : '';
  } catch {
    return '';
  }
}

function sanitizeDisplayName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'AXIAR Listener').trim();
  return raw.slice(0, 60) || 'AXIAR Listener';
}

function sanitizePhotoUrl(url?: string | null): string {
  if (!url || !/^https?:\/\//i.test(url)) return '';
  return url.slice(0, 500);
}

/**
 * Subscribe to the global AXIAR Public Music Lounge in Firestore (real-time across Web + Desktop .exe).
 */
export function subscribePublicChatFirestore(
  onMessages: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'chat_public'),
    where('isPublic', '==', true),
    limit(80)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: ChatMessage[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          room: 'public',
          senderUid: String(data.senderUid || ''),
          senderName: String(data.senderName || 'AXIAR Listener'),
          senderPhotoUrl: data.senderPhotoUrl ? String(data.senderPhotoUrl) : null,
          isHost: Boolean(data.isHost),
          text: String(data.text || ''),
          sharedTrack: parseSharedTrack(data.sharedTrackJson),
          createdAtMs: timestampToMs(data.createdAt),
        };
      });
      list.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onMessages(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'chat_public');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
      }
    }
  );
}

export async function sendPublicChatFirestore(
  user: User,
  isHost: boolean,
  text: string,
  sharedTrack?: ChatSharedTrack | null
): Promise<ChatMessage> {
  const id = safeId('pub');
  const cleanText = (text.trim() || (sharedTrack ? `Shared a track: ${sharedTrack.title}` : '')).slice(0, 600);
  const sharedTrackJson = serializeSharedTrack(sharedTrack);
  const senderName = sanitizeDisplayName(user);
  const senderPhotoUrl = sanitizePhotoUrl(user.photoURL);

  try {
    await setDoc(doc(db, 'chat_public', id), {
      room: 'public',
      senderUid: user.uid,
      senderName,
      senderPhotoUrl,
      isHost: Boolean(isHost),
      text: cleanText,
      sharedTrackJson,
      isPublic: true,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chat_public/${id}`);
  }

  return {
    id,
    room: 'public',
    senderUid: user.uid,
    senderName,
    senderPhotoUrl: senderPhotoUrl || null,
    isHost: Boolean(isHost),
    text: cleanText,
    sharedTrack: sharedTrack || null,
    createdAtMs: Date.now(),
  };
}

/**
 * Host-only: permanently delete any public lounge message from Firestore.
 */
export async function deletePublicChatMessageFirestore(messageId: string): Promise<void> {
  if (!messageId) return;
  try {
    await deleteDoc(doc(db, 'chat_public', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chat_public/${messageId}`);
  }
}

/**
 * Subscribe to all 1-on-1 listener threads (Host only).
 */
export function subscribePrivateThreadsHostFirestore(
  onThreads: (threads: PrivateChatThreadSummary[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'chat_private'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const threads: PrivateChatThreadSummary[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          threadUid: String(data.threadUid || d.id),
          userName: String(data.userName || 'AXIAR Listener'),
          userPhotoUrl: data.userPhotoUrl ? String(data.userPhotoUrl) : null,
          lastMessage: String(data.lastMessage || ''),
          lastMessageAtMs: timestampToMs(data.updatedAt),
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 1,
        };
      });
      threads.sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
      onThreads(threads);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'chat_private');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
      }
    }
  );
}

/**
 * Subscribe to messages inside a single isolated 1-on-1 private Host thread.
 */
export function subscribePrivateMessagesFirestore(
  threadUid: string,
  onMessages: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'chat_private', threadUid, 'messages'),
    where('threadUid', '==', threadUid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ChatMessage[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          room: 'private',
          threadUid: String(data.threadUid || threadUid),
          senderUid: String(data.senderUid || ''),
          senderName: String(data.senderName || 'AXIAR Listener'),
          senderPhotoUrl: data.senderPhotoUrl ? String(data.senderPhotoUrl) : null,
          isHost: Boolean(data.isHost),
          text: String(data.text || ''),
          sharedTrack: parseSharedTrack(data.sharedTrackJson),
          createdAtMs: timestampToMs(data.createdAt),
        };
      });
      list.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onMessages(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `chat_private/${threadUid}/messages`);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
      }
    }
  );
}

export async function sendPrivateChatFirestore(
  user: User,
  isHost: boolean,
  targetThreadUid: string,
  text: string,
  sharedTrack?: ChatSharedTrack | null,
  existingThreadMeta?: { userName?: string; userPhotoUrl?: string | null }
): Promise<ChatMessage> {
  const cleanText = (text.trim() || (sharedTrack ? `Shared a track: ${sharedTrack.title}` : '')).slice(0, 800);
  const sharedTrackJson = serializeSharedTrack(sharedTrack);
  const senderName = sanitizeDisplayName(user);
  const senderPhotoUrl = sanitizePhotoUrl(user.photoURL);
  const threadRef = doc(db, 'chat_private', targetThreadUid);

  // Step 1: Ensure parent thread exists (satisfies Pillar 1 Master Gate)
  try {
    const existingSnap = await getDoc(threadRef);
    if (!existingSnap.exists()) {
      await setDoc(threadRef, {
        threadUid: targetThreadUid,
        userName: isHost ? (existingThreadMeta?.userName || 'AXIAR Listener').slice(0, 60) : senderName,
        userPhotoUrl: isHost ? sanitizePhotoUrl(existingThreadMeta?.userPhotoUrl) : senderPhotoUrl,
        lastMessage: cleanText,
        messageCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prevData = existingSnap.data();
      const prevCount = typeof prevData.messageCount === 'number' ? prevData.messageCount : 1;
      await updateDoc(threadRef, {
        userName: isHost ? String(prevData.userName || existingThreadMeta?.userName || 'AXIAR Listener').slice(0, 60) : senderName,
        userPhotoUrl: isHost ? String(prevData.userPhotoUrl || '').slice(0, 500) : senderPhotoUrl,
        lastMessage: cleanText,
        messageCount: Math.min(100000, prevCount + 1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `chat_private/${targetThreadUid}`);
  }

  // Step 2: Create message inside parent thread
  const msgId = safeId('dm');
  try {
    await setDoc(doc(db, 'chat_private', targetThreadUid, 'messages', msgId), {
      room: 'private',
      threadUid: targetThreadUid,
      senderUid: user.uid,
      senderName,
      senderPhotoUrl,
      isHost: Boolean(isHost),
      text: cleanText,
      sharedTrackJson,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chat_private/${targetThreadUid}/messages/${msgId}`);
  }

  return {
    id: msgId,
    room: 'private',
    threadUid: targetThreadUid,
    senderUid: user.uid,
    senderName,
    senderPhotoUrl: senderPhotoUrl || null,
    isHost: Boolean(isHost),
    text: cleanText,
    sharedTrack: sharedTrack || null,
    createdAtMs: Date.now(),
  };
}

/**
 * Host-only: permanently delete a message inside a private 1-on-1 DM thread.
 */
export async function deletePrivateChatMessageFirestore(
  threadUid: string,
  messageId: string
): Promise<void> {
  if (!threadUid || !messageId) return;
  try {
    await deleteDoc(doc(db, 'chat_private', threadUid, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chat_private/${threadUid}/messages/${messageId}`);
  }
}

function mapFeedbackDoc(id: string, data: Record<string, unknown>): FeedbackEntry {
  const cat = data.category;
  const category: FeedbackEntry['category'] =
    cat === 'song-request' || cat === 'bug' || cat === 'feature' ? cat : 'feedback';
  const hostReplyStr = typeof data.hostReply === 'string' && data.hostReply.trim() ? data.hostReply : null;
  const hostReplyAtMs =
    typeof data.hostReplyAtMs === 'number' && data.hostReplyAtMs > 0 ? data.hostReplyAtMs : null;

  return {
    id,
    visibility: data.visibility === 'private' ? 'private' : 'public',
    category,
    rating: Math.max(1, Math.min(5, Math.round(Number(data.rating) || 5))),
    message: String(data.message || ''),
    authorUid: String(data.authorUid || ''),
    authorName: String(data.authorName || 'AXIAR Listener'),
    authorPhotoUrl: data.authorPhotoUrl ? String(data.authorPhotoUrl) : null,
    isHost: Boolean(data.isHost),
    hostReply: hostReplyStr,
    hostReplyAtMs,
    createdAtMs: timestampToMs(data.createdAt),
  };
}

/**
 * Subscribe to Public Wall + User's Own Private Feedback (or ALL Feedback for Host).
 */
export function subscribeFeedbackFirestore(
  user: User | null,
  isHost: boolean,
  onItems: (items: FeedbackEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (isHost && user) {
    const qAll = query(collection(db, 'feedback'), limit(80));
    return onSnapshot(
      qAll,
      (snap) => {
        const items = snap.docs
          .map((d) => mapFeedbackDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        onItems(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'feedback');
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
        }
      }
    );
  }

  let publicItems: FeedbackEntry[] = [];
  let myItems: FeedbackEntry[] = [];

  const emitMerged = () => {
    const map = new Map<string, FeedbackEntry>();
    for (const item of publicItems) map.set(item.id, item);
    for (const item of myItems) map.set(item.id, item);
    onItems(Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs));
  };

  const unsubPublic = onSnapshot(
    query(collection(db, 'feedback'), where('visibility', '==', 'public'), limit(60)),
    (snap) => {
      publicItems = snap.docs.map((d) => mapFeedbackDoc(d.id, d.data() as Record<string, unknown>));
      emitMerged();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'feedback');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(err)));
      }
    }
  );

  let unsubMine: Unsubscribe | null = null;
  if (user) {
    unsubMine = onSnapshot(
      query(collection(db, 'feedback'), where('authorUid', '==', user.uid), limit(30)),
      (snap) => {
        myItems = snap.docs.map((d) => mapFeedbackDoc(d.id, d.data() as Record<string, unknown>));
        emitMerged();
      },
      () => {
        // Non-fatal if private listener fails
      }
    );
  }

  return () => {
    unsubPublic();
    unsubMine?.();
  };
}

export async function submitFeedbackFirestore(
  user: User,
  isHost: boolean,
  payload: {
    visibility: 'public' | 'private';
    category: FeedbackEntry['category'];
    rating: number;
    message: string;
  }
): Promise<FeedbackEntry> {
  const id = safeId('fb');
  const authorName = sanitizeDisplayName(user);
  const authorPhotoUrl = sanitizePhotoUrl(user.photoURL);
  const rating = Math.max(1, Math.min(5, Math.round(payload.rating || 5)));
  const message = payload.message.trim().slice(0, 800);

  try {
    await setDoc(doc(db, 'feedback', id), {
      visibility: payload.visibility === 'private' ? 'private' : 'public',
      category: payload.category,
      rating,
      message,
      authorUid: user.uid,
      authorName,
      authorPhotoUrl,
      isHost: Boolean(isHost),
      hostReply: '',
      hostReplyAtMs: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `feedback/${id}`);
  }

  return {
    id,
    visibility: payload.visibility,
    category: payload.category,
    rating,
    message,
    authorUid: user.uid,
    authorName,
    authorPhotoUrl: authorPhotoUrl || null,
    isHost: Boolean(isHost),
    hostReply: null,
    hostReplyAtMs: null,
    createdAtMs: Date.now(),
  };
}

export async function replyFeedbackHostFirestore(feedbackId: string, reply: string): Promise<void> {
  const cleanReply = reply.trim().slice(0, 600);
  try {
    await updateDoc(doc(db, 'feedback', feedbackId), {
      hostReply: cleanReply,
      hostReplyAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `feedback/${feedbackId}`);
  }
}
