'use client';
import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowRight, CircleUserRound, Wallet, LogOut, Mail, X } from 'lucide-react';
import { WalletProvider, useWallet } from './wallet-connect';
import { EmailDialog } from './email-login';
import { SecurityDialog } from './account-security';
import { apiBase } from './api-url';
import { ActionButton, Loading } from './loaders';
import './accounts.css';

const Session = createContext(null);
export const useSession = () => useContext(Session);

async function request(path, method = 'GET', body, { handle, token, privyToken, signal } = {}) {
  const res = await fetch(apiBase + path, {
    method,
    signal,
    cache: 'no-store',
    credentials: token || (method === 'GET' && path.startsWith('/v1/community')) ? 'omit' : 'include',
    headers: {
      ...(token || privyToken
        ? { authorization: 'Bearer ' + (token || privyToken) }
        : handle
          ? { 'x-bonsai-user': handle }
          : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('Workspace unavailable. Please retry.');
  const data = await res.json();
  if (!res.ok) throw Object.assign(Error(data.error || 'Request failed.'), { status: res.status });
  return data;
}

export function SessionProvider({ children }) {
  const [state, setState] = useState({ account: null, ready: false, epoch: 0 });
  const [prompt, setPrompt] = useState(null);
  const serial = useRef(0);
  const channel = useRef(null);
  const handle = state.account?.handle;
  const update = useCallback((account, config) => {
    serial.current++;
    setState((prev) => ({
      account,
      available: config ? config.available : prev.available,
      privyAppId: config ? config.privyAppId : prev.privyAppId,
      emailAppId: config ? config.emailAppId : prev.emailAppId,
      ready: true,
      epoch: prev.account && prev.account.handle !== account?.handle ? prev.epoch + 1 : prev.epoch,
    }));
  }, []);
  const check = useCallback(async () => {
    const id = ++serial.current;
    try {
      const data = await request('/v1/account');
      if (serial.current === id) update(data.account, data);
    } catch {
      if (id === serial.current) setState((prev) => ({ ...prev, ready: true }));
    }
  }, [update]);
  useEffect(() => {
    check();
    const onFocus = () => {
      if (!document.hidden) check();
    };
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('bonsai-session');
      channel.current.onmessage = () => {
        setPrompt(null);
        check();
      };
    }
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('pageshow', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('pageshow', onFocus);
      channel.current?.close();
    };
  }, [check]);
  const api = useCallback(
    async (path, method, body, options = {}) => {
      try {
        return await request(path, method, body, { handle, ...options });
      } catch (error) {
        if (handle && !options.token && [401, 409].includes(error.status)) check();
        throw error;
      }
    },
    [check, handle],
  );
  function open(mode = handle ? 'settings' : 'login', message, after) {
    setPrompt({ mode, message, after });
  }
  function signedIn(account) {
    update(account);
    setPrompt(null);
    channel.current?.postMessage('changed');
    if (account) prompt?.after?.(account.handle);
  }
  return (
    <Session.Provider value={{ ...state, open, api, check, dialogOpen: !!prompt }}>
      <WalletProvider appId={state.privyAppId} epoch={state.epoch}>
        <Fragment key={state.epoch}>{children}</Fragment>
        {prompt &&
          (state.account ||
            ['login', 'signup', 'legacy', 'wallet', 'wallet-signup', 'recover'].includes(prompt.mode)) && (
            <AccountDialog
              key={prompt.mode}
              prompt={prompt}
              change={(mode) => setPrompt({ ...prompt, mode })}
              finish={signedIn}
              close={() => setPrompt(null)}
            />
          )}
      </WalletProvider>
    </Session.Provider>
  );
}

export function useResource(path, refreshMs = 0) {
  const { api } = useSession();
  const load = path && path.startsWith('/v1/community') ? request : api;
  const [state, setState] = useState({});
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const { signal } = controller;
    load(path, 'GET', undefined, { signal })
      .then((data) => {
        if (!signal.aborted) setState({ path, revision, data });
      })
      .catch((e) => {
        if (!signal.aborted) setState({ path, revision, error: e.message });
      });
    return () => controller.abort();
  }, [path, load, revision]);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    if (!path || !refreshMs) return;
    function whenVisible() {
      if (!document.hidden) refresh();
    }
    const timer = setInterval(whenVisible, refreshMs);
    document.addEventListener('visibilitychange', whenVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', whenVisible);
    };
  }, [path, refreshMs, refresh]);
  const same = state.path === path;
  return {
    data: same && state.data,
    error: same && state.error,
    loading: !same || revision !== state.revision,
    refresh,
  };
}

export function AccountButton() {
  const { account, open } = useSession();
  return (
    <button
      className="accountButton"
      onClick={() => open()}
      aria-haspopup="dialog"
      title={account ? '@' + account.handle : undefined}
      aria-label={account ? 'Account settings for @' + account.handle : 'Sign in'}
    >
      {account ? (
        <>
          <span className="avatar">{account.handle[0]}</span>
          <span>@{account.handle}</span>
        </>
      ) : (
        <>
          <CircleUserRound /> Sign in
        </>
      )}
    </button>
  );
}

export function Modal({ children, title, close, busy = false }) {
  const ref = useRef(null);
  const { modalOpen } = useWallet();
  useEffect(() => {
    if (modalOpen) return;
    const element = ref.current;
    element.showModal();
    element.querySelector('input')?.focus();
    return () => element.close();
  }, [modalOpen]);
  return (
    <dialog
      className="accountDialog"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close();
      }}
    >
      <div>
        <div className="row">
          <h2>{title}</h2>
          <button type="button" aria-label="Close" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function AccountDialog({ prompt, change, finish, close }) {
  const { mode, message } = prompt;
  const { account, api, available, ready, emailAppId, check } = useSession();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  if (['security', 'wallet', 'wallet-signup', 'recover'].includes(mode))
    return <SecurityDialog {...{ prompt, change, finish, close }} />;
  if (mode === 'login' || mode === 'signup') {
    if (!ready || available === undefined)
      return (
        <Modal title="Sign in to Bonsai" close={close}>
          {ready ? (
            <p role="alert">
              Sign-in options could not load. <button onClick={check}>Try again</button>
            </p>
          ) : (
            <Loading>Loading sign-in options</Loading>
          )}
        </Modal>
      );
    if (emailAppId && available)
      return <EmailDialog {...{ prompt, change, finish, close }} appId={emailAppId} />;
  }
  const signup = mode === 'signup';
  const profile = mode === 'settings';
  const password = mode === 'password';
  const title = profile
    ? 'Your profile'
    : password
      ? 'Change password'
      : mode === 'legacy'
        ? 'Sign in with a password'
        : signup
          ? 'Create your account'
          : 'Sign in to Bonsai';
  async function submit(action, body) {
    setBusy(action);
    setError('');
    try {
      const result = await api('/v1/account/' + action, 'POST', body);
      finish(action === 'password' ? account : result.account);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }
  const active = profile ? 'profile' : mode === 'legacy' ? 'login' : mode;
  return (
    <Modal title={title} busy={!!busy} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(active, Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        {profile ? (
          <>
            <div className="profileTag">
              <span className="avatar">{account.handle[0]}</span>@{account.handle}
            </div>
            <label>
              Display name
              <input
                name="displayName"
                autoComplete="nickname"
                required
                maxLength={48}
                defaultValue={account.displayName}
              />
            </label>
            <label>
              Bio
              <textarea
                name="bio"
                rows={3}
                maxLength={200}
                defaultValue={account.bio}
                placeholder="What do you trade or test?"
              />
            </label>
            <small>
              These details are public only while you have a published strategy. Your bots and saved runs stay
              private.
            </small>
          </>
        ) : (
          <>
            {!password && (
              <>
                <p>
                  {message
                    ? signup
                      ? message.replace(/^Sign in/, 'Create an account')
                      : message
                    : 'Save strategies, track your portfolio and connect your own AI agent.'}
                </p>
                <label>
                  Handle
                  <input
                    name="handle"
                    required
                    pattern="[A-Za-z][A-Za-z0-9_]{2,23}"
                    maxLength={24}
                    title="3–24 letters, digits or underscores, starting with a letter"
                    autoComplete="username"
                    spellCheck={false}
                    autoCapitalize="none"
                    placeholder="your_handle"
                  />
                </label>
                {signup && (
                  <small>Choose a permanent handle. It appears alongside any strategies you publish.</small>
                )}
              </>
            )}
            {password && (
              <>
                <input type="hidden" name="handle" autoComplete="username" value={account.handle} />
                <label>
                  Current password
                  <input required name="current" type="password" autoComplete="current-password" />
                </label>
              </>
            )}
            <label>
              {password ? 'New password' : 'Password'}
              <input
                name="password"
                type="password"
                required
                minLength={15}
                maxLength={128}
                autoComplete={signup || password ? 'new-password' : 'current-password'}
              />
            </label>
            {(signup || password) && (
              <small>Use at least 15 characters. Save a one-time backup code in Wallet &amp; recovery.</small>
            )}
            {password && (
              <small>
                This signs out other sessions and invalidates your backup code. Agent tokens remain active
                until revoked.
              </small>
            )}
          </>
        )}
        {(error || available === false) && (
          <p role="alert">{error || 'This deployment needs a workspace database to enable accounts.'}</p>
        )}
        <ActionButton
          type="submit"
          className="primary"
          disabled={!!busy || available === false}
          pending={
            busy === active && (profile || password ? 'Saving' : signup ? 'Creating account' : 'Signing in')
          }
        >
          {profile ? 'Save profile' : password ? 'Change password' : signup ? 'Create account' : 'Sign in'}{' '}
          <ArrowRight />
        </ActionButton>
      </form>
      {!profile && !password && (
        <>
          <button
            type="button"
            className="outline walletLogin"
            disabled={!!busy || available === false}
            onClick={() => change(signup ? 'wallet-signup' : 'wallet')}
          >
            <Wallet /> {signup ? 'Create with a wallet' : 'Sign in with a wallet'}
          </button>
          {!signup && (
            <button
              type="button"
              className="textLink forgotLink"
              disabled={!!busy}
              onClick={() => change('recover')}
            >
              Forgot password?
            </button>
          )}
        </>
      )}
      <div className="dialogLinks">
        {profile ? (
          <>
            {account.emailLogin ? (
              <span className="emailMethod">
                <Mail /> Email via Privy
              </span>
            ) : (
              <button disabled={!!busy} onClick={() => change('security')}>
                <Wallet /> Wallet &amp; recovery
              </button>
            )}
            <button disabled={!!busy} onClick={() => submit('logout', {})}>
              <LogOut /> Sign out
            </button>
          </>
        ) : password ? (
          <button disabled={!!busy} onClick={() => change('settings')}>
            Back to profile
          </button>
        ) : mode === 'legacy' ? (
          <button disabled={!!busy} onClick={() => change('login')}>
            <Mail /> Use email instead
          </button>
        ) : (
          <>
            <span>{signup ? 'Already have an account?' : 'New to Bonsai?'}</span>
            <button disabled={!!busy} onClick={() => change(signup ? 'login' : 'signup')}>
              {signup ? 'Sign in' : 'Create account'}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
