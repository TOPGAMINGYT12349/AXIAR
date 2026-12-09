import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Guarantee persistent login sessions across reloads in Web and Windows PC .exe
const persistenceReady: Promise<void> = setPersistence(auth, browserLocalPersistence).catch(() =>
  setPersistence(auth, inMemoryPersistence).catch(() => {})
);

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const HOST_EMAIL = 'pratyaksh.tyagi24@gmail.com';
export const ADMIN_EMAIL = HOST_EMAIL;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /resource-exhausted|quota limit exceeded|quota exceeded/i.test(msg);
}

export function formatFirestoreFriendlyError(error: unknown, fallback = 'Database request failed.'): string {
  if (isQuotaExceededError(error)) {
    return 'Firestore free daily write quota has been reached for today. Streaming remains available and write quota resets tomorrow.';
  }
  if (error instanceof Error) {
    if (error.message.startsWith('{')) {
      try {
        const parsed = JSON.parse(error.message) as { error?: string };
        if (parsed.error && /resource-exhausted|quota/i.test(parsed.error)) {
          return 'Firestore free daily write quota has been reached for today. Write quota resets tomorrow.';
        }
        return parsed.error || fallback;
      } catch {
        return fallback;
      }
    }
    return error.message;
  }
  return fallback;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGooglePopupRaw() {
  await persistenceReady;
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithGoogleRedirectRaw() {
  await persistenceReady;
  return signInWithRedirect(auth, googleProvider);
}

export async function getGoogleRedirectResult() {
  await persistenceReady;
  return getRedirectResult(auth);
}

let desktopSignInCancelId = 0;
let activeWebSignInPromise: Promise<UserCredential> | null = null;

export function cancelDesktopSignIn() {
  desktopSignInCancelId += 1;
}

function formatGoogleAuthError(err: unknown): Error {
  const code = (err as { code?: string } | null)?.code || '';
  if (code === 'auth/popup-closed-by-user') {
    return new Error('Google sign-in window was closed before finishing. Click Continue with Google to retry.');
  }
  if (code === 'auth/cancelled-popup-request') {
    return new Error('A sign-in window is already open — finish signing in there or click retry.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Your browser blocked the Google sign-in popup. Allow popups for AXIAR and click Continue with Google again.');
  }
  if (code === 'auth/network-request-failed') {
    return new Error('Network error while contacting Google Auth. Check your internet connection and retry.');
  }
  if (code === 'auth/invalid-credential' || code === 'auth/internal-error') {
    return new Error('Google token expired or was rejected. Click Continue with Google again for a fresh sign-in.');
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return new Error(
      `Domain "${host}" is not authorized in Firebase Auth. Open AXIAR via http://localhost or use Quick Local Profile below.`
    );
  }
  if (err instanceof Error) return err;
  return new Error('Google sign-in failed. You can retry or sign in instantly with Quick Local Profile.');
}

async function signInWithGoogleDesktopHandoff(
  onDesktopAuthUrl?: (url: string) => void,
  mode: 'browser' | 'in-app' = 'browser'
): Promise<UserCredential> {
  await persistenceReady;
  const myAttempt = ++desktopSignInCancelId;

  let startData: {
    ok?: boolean;
    state?: string;
    loginUrl?: string;
    error?: string;
  } = {};
  let useIpcBridge = false;

  // Primary path: direct Electron IPC to local loopback server (opens authorized HTTPS domain in external browser or in-app window)
  const startFn =
    mode === 'in-app'
      ? window.axiarDesktop?.startInAppDesktopGoogleAuth ||
        window.axiarDesktop?.startDesktopGoogleAuth
      : window.axiarDesktop?.startDesktopGoogleAuth;

  if (typeof window !== 'undefined' && typeof startFn === 'function') {
    try {
      const ipcStart = await startFn();
      if (ipcStart?.ok && ipcStart.state && ipcStart.loginUrl) {
        startData = ipcStart;
        useIpcBridge = true;
      }
    } catch {
      useIpcBridge = false;
    }
  }

  // Secondary path: same-origin HTTP desktop-auth endpoint (older desktop shell compatibility)
  if (!useIpcBridge) {
    try {
      const startResp = await fetch('/api/desktop-auth/start', { method: 'POST' });
      if (startResp.ok) {
        startData = (await startResp.json().catch(() => ({}))) as typeof startData;
      }
    } catch {
      startData = {};
    }
  }

  // Final fallback: direct Firebase popup if local handoff bridge is unavailable
  if (!startData.ok || !startData.state || !startData.loginUrl) {
    try {
      return await signInWithPopup(auth, googleProvider);
    } catch (popupErr) {
      throw formatGoogleAuthError(popupErr);
    }
  }

  // Notify LoginModal so the user always gets Re-open Browser & Copy Sign-In Link controls
  try {
    onDesktopAuthUrl?.(startData.loginUrl);
  } catch {
    // Ignore callback errors
  }

  // When using the HTTP fallback (older shell), explicitly open the external browser
  if (!useIpcBridge) {
    if (window.axiarDesktop?.openExternalUrl) {
      await window.axiarDesktop.openExternalUrl(startData.loginUrl);
    } else {
      window.open(startData.loginUrl, '_blank', 'noopener,noreferrer');
    }
  }

  const deadline = Date.now() + 3 * 60 * 1000;
  while (Date.now() < deadline) {
    if (myAttempt !== desktopSignInCancelId) {
      throw new Error('Google sign-in cancelled.');
    }
    await new Promise((r) => window.setTimeout(r, 550));
    if (myAttempt !== desktopSignInCancelId) {
      throw new Error('Google sign-in cancelled.');
    }

    let pollData: {
      status?: 'pending' | 'completed' | 'expired';
      idToken?: string | null;
      accessToken?: string | null;
    } | null = null;

    if (useIpcBridge && typeof window.axiarDesktop?.pollDesktopGoogleAuth === 'function') {
      pollData = await window.axiarDesktop.pollDesktopGoogleAuth(startData.state).catch(() => null);
    } else {
      const pollResp = await fetch(
        `/api/desktop-auth/poll?state=${encodeURIComponent(startData.state)}`,
        { cache: 'no-store' }
      ).catch(() => null);
      if (pollResp?.ok) {
        pollData = (await pollResp.json().catch(() => null)) as typeof pollData;
      }
    }

    if (!pollData) continue;

    if (pollData.status === 'completed' && (pollData.idToken || pollData.accessToken)) {
      const candidates = [
        pollData.idToken ? GoogleAuthProvider.credential(pollData.idToken) : null,
        pollData.accessToken ? GoogleAuthProvider.credential(null, pollData.accessToken) : null,
        pollData.idToken && pollData.accessToken
          ? GoogleAuthProvider.credential(pollData.idToken, pollData.accessToken)
          : null,
      ].filter((c): c is NonNullable<typeof c> => Boolean(c));

      let lastErr: unknown = null;
      for (const cred of candidates) {
        try {
          return await signInWithCredential(auth, cred);
        } catch (err) {
          lastErr = err;
        }
      }
      throw formatGoogleAuthError(lastErr);
    }
    if (pollData.status === 'expired') {
      throw new Error('Google sign-in timed out. Please click Continue with Google again.');
    }
  }
  throw new Error('Google sign-in timed out. Please finish signing in in your browser and try again.');
}

export async function signInWithGoogleInAppPopup(): Promise<UserCredential> {
  await persistenceReady;
  if (typeof window !== 'undefined' && window.axiarDesktop?.isElectron) {
    return signInWithGoogleDesktopHandoff(undefined, 'in-app');
  }
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    throw formatGoogleAuthError(err);
  }
}

// Silently finish any pending web redirect login on page reload
void persistenceReady
  .then(() => {
    if (typeof window !== 'undefined' && !window.location.search.includes('axiarDesktopAuth=1')) {
      return getRedirectResult(auth).catch(() => null);
    }
    return null;
  })
  .catch(() => {});

export async function signInWithGoogle(options?: {
  onDesktopAuthUrl?: (url: string) => void;
}): Promise<UserCredential> {
  await persistenceReady;
  if (typeof window !== 'undefined' && window.axiarDesktop?.isElectron) {
    return signInWithGoogleDesktopHandoff(options?.onDesktopAuthUrl);
  }
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === '[::1]')
  ) {
    const localhostUrl = `${window.location.protocol}//localhost${
      window.location.port ? `:${window.location.port}` : ''
    }${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.replace(localhostUrl);
    throw new Error('Switching to authorized localhost domain for Google Sign-In...');
  }
  if (activeWebSignInPromise) {
    return activeWebSignInPromise;
  }
  activeWebSignInPromise = signInWithPopup(auth, googleProvider)
    .catch(async (err) => {
      const code = (err as { code?: string } | null)?.code || '';
      const isTopLevelWindow = typeof window !== 'undefined' && window.self === window.top;
      if (
        isTopLevelWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        await signInWithRedirect(auth, googleProvider);
        throw new Error('Redirecting to Google Sign-In...');
      }
      throw formatGoogleAuthError(err);
    })
    .finally(() => {
      activeWebSignInPromise = null;
    });
  return activeWebSignInPromise;
}

export async function signOutUser() {
  cancelDesktopSignIn();
  return signOut(auth);
}
