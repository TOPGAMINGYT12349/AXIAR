import React, { useCallback, useEffect, useState } from 'react';
import { GoogleAuthProvider, type UserCredential } from 'firebase/auth';
import { CheckCircle2, ExternalLink, Loader2, LogIn, ShieldCheck } from 'lucide-react';
import {
  getGoogleRedirectResult,
  signInWithGooglePopupRaw,
  signInWithGoogleRedirectRaw,
} from '../firebase';
import { NomusLogo } from './NomusLogo';

const HANDOFF_STORAGE_KEY = 'axiar_desktop_auth_handoff_v1';

interface HandoffContext {
  state: string;
  port: number;
}

function readHandoffContext(): HandoffContext | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const urlState = (params.get('state') || '').trim();
  const rawPort = Number(params.get('port') || '64631');
  const urlPort =
    Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535 ? rawPort : 64631;

  if (params.get('axiarDesktopAuth') === '1' && urlState) {
    try {
      window.sessionStorage.setItem(
        HANDOFF_STORAGE_KEY,
        JSON.stringify({ state: urlState, port: urlPort, savedAt: Date.now() })
      );
    } catch {
      // Ignore restricted sessionStorage
    }
    return { state: urlState, port: urlPort };
  }

  try {
    const stored = window.sessionStorage.getItem(HANDOFF_STORAGE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as { state?: string; port?: number; savedAt?: number };
    if (
      parsed.state &&
      typeof parsed.port === 'number' &&
      parsed.port >= 1024 &&
      parsed.port <= 65535 &&
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt < 5 * 60 * 1000
    ) {
      return { state: parsed.state, port: parsed.port };
    }
  } catch {
    // Ignore parse error
  }
  return null;
}

function clearHandoffContext() {
  try {
    window.sessionStorage.removeItem(HANDOFF_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function isDesktopAuthHandoffUrl(): boolean {
  return Boolean(readHandoffContext());
}

const AUTHORIZED_CLOUD_AUTH_ORIGIN =
  'https://ais-pre-5zfudnbofh6szxkj5h5xsa-1025431955647.asia-east1.run.app';

function buildAuthorizedHandoffUrl(ctx: HandoffContext): string {
  return `${AUTHORIZED_CLOUD_AUTH_ORIGIN}/?axiarDesktopAuth=1&port=${ctx.port}&state=${encodeURIComponent(ctx.state)}`;
}

export const DesktopAuthHandoff: React.FC = () => {
  const [status, setStatus] = useState<'idle' | 'signing-in' | 'success' | 'error'>('idle');
  const [userName, setUserName] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // If opened on localhost / 127.0.0.1 (unauthorized in Firebase Auth), immediately hop to the
  // authorized HTTPS Cloud URL while preserving port + state so Google Sign-In succeeds cleanly!
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = window.location.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      const ctx = readHandoffContext();
      if (ctx) {
        window.location.replace(buildAuthorizedHandoffUrl(ctx));
      }
    }
  }, []);

  const deliverCredentialToDesktop = useCallback(
    async (result: UserCredential, ctx: HandoffContext) => {
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const tokenResp = (
        result as unknown as {
          _tokenResponse?: { oauthIdToken?: string; oauthAccessToken?: string; idToken?: string };
        }
      )._tokenResponse;
      const idToken = credential?.idToken || tokenResp?.oauthIdToken || '';
      const accessToken = credential?.accessToken || tokenResp?.oauthAccessToken || '';

      if (!idToken && !accessToken) {
        throw new Error(
          'Google sign-in succeeded but did not return a desktop credential. Click "Use Redirect Sign-In" below to complete login.'
        );
      }

      const isSameLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
        Number(window.location.port) === ctx.port;

      const endpoints = isSameLocalhost
        ? ['/api/desktop-auth/complete']
        : [
            `http://localhost:${ctx.port}/api/desktop-auth/complete`,
            `http://127.0.0.1:${ctx.port}/api/desktop-auth/complete`,
          ];

      let delivered = false;
      for (const endpoint of endpoints) {
        try {
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state: ctx.state, idToken, accessToken }),
          });
          if (resp.ok) {
            delivered = true;
            break;
          }
        } catch {
          // Try next loopback endpoint or form fallback
        }
      }

      clearHandoffContext();

      // Brave Shields / strict Chrome PNA fallback: top-level form POST to loopback is never blocked
      if (!delivered) {
        const callbackEndpoint = isSameLocalhost
          ? '/api/desktop-auth/callback'
          : `http://localhost:${ctx.port}/api/desktop-auth/callback`;
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = callbackEndpoint;
        form.style.display = 'none';
        const fields: Record<string, string> = { state: ctx.state, idToken, accessToken };
        for (const [key, val] of Object.entries(fields)) {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = key;
          input.value = val;
          form.appendChild(input);
        }
        document.body.appendChild(form);
        form.submit();
        return;
      }

      setUserName(result.user.displayName || result.user.email || 'Listener');
      setStatus('success');
      window.setTimeout(() => {
        try {
          window.close();
        } catch {
          // Browser tab may remain open; success state tells user it is safe to close
        }
      }, 1400);
    },
    []
  );

  // Automatically complete redirect-based Google sign-in if the user returned from Google Redirect
  useEffect(() => {
    let active = true;
    const ctx = readHandoffContext();
    if (!ctx) return;

    void getGoogleRedirectResult()
      .then(async (redirectResult) => {
        if (!active || !redirectResult) return;
        setStatus('signing-in');
        await deliverCredentialToDesktop(redirectResult, ctx);
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Could not finish Google redirect sign-in. Click Continue with Google to retry.'
        );
      });

    return () => {
      active = false;
    };
  }, [deliverCredentialToDesktop]);

  const handleRedirectSignIn = async () => {
    const ctx = readHandoffContext();
    if (!ctx) {
      setStatus('error');
      setErrorMsg('Missing desktop authentication state. Please start login from AXIAR Desktop again.');
      return;
    }
    setStatus('signing-in');
    setErrorMsg(null);
    try {
      await signInWithGoogleRedirectRaw();
    } catch (err) {
      setStatus('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Redirect sign-in failed. Please try again.'
      );
    }
  };

  const handleCompleteSignIn = async () => {
    setStatus('signing-in');
    setErrorMsg(null);

    try {
      const ctx = readHandoffContext();
      if (!ctx) {
        throw new Error(
          'Missing desktop authentication state. Please start login from AXIAR Desktop again.'
        );
      }

      const result = await signInWithGooglePopupRaw();
      await deliverCredentialToDesktop(result, ctx);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/unauthorized-domain') {
        const ctx = readHandoffContext();
        if (ctx && window.location.origin !== AUTHORIZED_CLOUD_AUTH_ORIGIN) {
          window.location.replace(buildAuthorizedHandoffUrl(ctx));
          return;
        }
      }
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/internal-error' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithGoogleRedirectRaw();
          return;
        } catch {
          // Fall through to error message below
        }
      }
      setStatus('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Google sign-in failed. Please try again.'
      );
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#06090f] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#0d121c] border border-white/15 shadow-2xl overflow-hidden">
        <div className="bg-black px-6 py-8 flex flex-col items-center border-b border-white/10">
          <NomusLogo variant="lockup" size="md" className="border-none py-1" />
          <p className="mt-3 text-xs text-white/65 text-center">
            AXIAR Desktop · Secure Google Sign-In Handoff
          </p>
        </div>

        <div className="p-6 space-y-5 text-center">
          {status === 'success' ? (
            <div className="space-y-3 py-3">
              <CheckCircle2 size={42} className="mx-auto text-emerald-400" aria-hidden="true" />
              <h1 className="font-display text-xl font-bold text-white">
                Welcome, {userName}!
              </h1>
              <p className="text-xs text-white/70 leading-relaxed">
                Signed in successfully! Returning you to AXIAR Desktop — you can safely close this browser tab.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <h1 className="font-display text-xl font-bold text-white">
                  Sign in to AXIAR Desktop
                </h1>
                <p className="text-xs text-white/65 leading-relaxed">
                  Click below to verify your Google account in your browser and automatically log into your AXIAR Desktop app.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300 text-left"
                >
                  {errorMsg}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={status === 'signing-in'}
                  onClick={() => void handleCompleteSignIn()}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {status === 'signing-in' ? (
                    <>
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      Completing Google Sign-In...
                    </>
                  ) : (
                    <>
                      <LogIn size={16} aria-hidden="true" />
                      Continue with Google
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={status === 'signing-in'}
                  onClick={() => void handleRedirectSignIn()}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 disabled:opacity-50 border border-white/15 text-xs font-semibold text-white/80 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  Popup blocked? Use Redirect Sign-In
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 text-[11px] text-white/50">
                <ShieldCheck size={14} className="text-amber-300 shrink-0" aria-hidden="true" />
                <span>Verified Firebase Auth · Returns directly to your local AXIAR Desktop app</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
