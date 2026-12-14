'use client';
import { useState } from 'react';
import { ArrowRight, Check, Copy, KeyRound, ShieldCheck, Wallet } from 'lucide-react';
import { Modal, useResource, useSession } from './session';
import { ActionButton, Loading } from './loaders';
import { useWallet, WalletChoice, proveWallet } from './wallet-connect';

function Handle() {
  return (
    <label>
      Handle
      <input
        name="handle"
        required
        autoComplete="username"
        spellCheck={false}
        autoCapitalize="none"
        maxLength={24}
        pattern="[A-Za-z][A-Za-z0-9_]{2,23}"
        title="3–24 letters, digits or underscores, starting with a letter"
      />
    </label>
  );
}

function Backup({ code, done }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <p>
        Save this one-time code in a password manager. You will need it and your handle if you lose your
        sign-in method.
      </p>
      <div className="backupCode">
        <code>{code}</code>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? 'Copied' : 'Copy code'}
        </button>
      </div>
      <small>
        This replaces any earlier code. It restores Bonsai access only. It cannot recover a wallet or the
        funds in it.
      </small>
      <div className="actions">
        <button className="primary" onClick={done}>
          I saved my code
        </button>
      </div>
    </>
  );
}

function Security({ change, done, busy, setBusy }) {
  const { api } = useSession();
  const { wallet } = useWallet();
  const { data, error: failed, refresh } = useResource('/v1/account/security');
  const [error, setError] = useState('');
  const [view, setView] = useState('');
  const [code, setCode] = useState('');
  if (failed)
    return (
      <p role="alert">
        {failed} <button onClick={refresh}>Retry</button>
      </p>
    );
  if (!data) return <Loading>Loading login methods</Loading>;
  if (code) return <Backup code={code} done={done} />;
  const { wallet: linked, hasBackup, hasPassword } = data;
  const linking = view === 'link',
    unlinking = view === 'unlink';
  const needsWallet = linking || !hasPassword;
  function select(action) {
    setView(action);
    setError('');
  }
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const current = new FormData(form).get('current');
    setBusy(view);
    setError('');
    try {
      if (unlinking) await api('/v1/account/wallet', 'DELETE', { current, address: linked });
      else if (linking) await proveWallet(api, wallet, 'link', { current });
      else {
        const backup = hasPassword
          ? await api('/v1/account/backup', 'POST', { current })
          : await proveWallet(api, wallet, 'backup');
        setCode(backup.code);
      }
      form.reset();
      select('');
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }
  if (view)
    return (
      <>
        <h3>
          {linking
            ? 'Link a wallet'
            : unlinking
              ? 'Unlink wallet'
              : hasBackup
                ? 'Replace backup code'
                : 'Create a backup code'}
        </h3>
        <p>
          {linking
            ? 'Confirm your password and sign a message. This wallet will be able to sign in to this account.'
            : unlinking
              ? 'This removes wallet sign-in and signs out other sessions. Your funds remain in the wallet.'
              : 'Your new code can reset the password once. Creating it invalidates the previous code.'}
        </p>
        {linked && <code className="walletAddress">{linked}</code>}
        {needsWallet && <WalletChoice disabled={!!busy} />}
        {!hasPassword && wallet && wallet.address !== linked && (
          <p role="alert">Connect your linked wallet.</p>
        )}
        <form onSubmit={submit}>
          {hasPassword && (
            <label>
              Current password
              <input
                name="current"
                autoComplete="current-password"
                type="password"
                minLength={15}
                maxLength={128}
                required
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <ActionButton
            type="submit"
            className="primary"
            pending={!!busy && 'Confirming'}
            disabled={needsWallet && (!wallet || (!hasPassword && wallet.address !== linked))}
          >
            {linking ? 'Sign and link wallet' : unlinking ? 'Unlink wallet' : 'Generate backup code'}
          </ActionButton>
        </form>
        <div className="dialogLinks">
          <button disabled={!!busy} onClick={() => select('')}>
            Back to security
          </button>
        </div>
      </>
    );
  return (
    <>
      <div className="loginMethods">
        <section>
          <h3>
            <Wallet /> Solana wallet
          </h3>
          {linked ? (
            <>
              <code className="walletAddress">{linked}</code>
              <small>Linked for sign-in. Each swap still needs your approval.</small>
            </>
          ) : (
            <p>Sign in with a wallet or create one through Privy if available.</p>
          )}
          {hasPassword && (
            <button className="outline" onClick={() => select(linked ? 'unlink' : 'link')}>
              {linked ? 'Unlink wallet' : 'Link wallet'}
            </button>
          )}
        </section>
        <section>
          <h3>
            <ShieldCheck /> Account recovery
          </h3>
          <p>
            {hasBackup
              ? 'A one-time backup code is active.'
              : 'Save a one-time backup code in case you lose your password or wallet access.'}
          </p>
          <button className="outline" onClick={() => select('backup')}>
            {hasBackup ? 'Replace backup code' : 'Create backup code'}
          </button>
        </section>
        {hasPassword && (
          <button onClick={() => change('password')}>
            <KeyRound /> Change password
          </button>
        )}
      </div>
      <div className="dialogLinks">
        <button onClick={() => change('settings')}>Back to profile</button>
      </div>
    </>
  );
}

export function SecurityDialog({ prompt, change, close, finish }) {
  const { mode } = prompt;
  const { api, emailAppId } = useSession();
  const { wallet } = useWallet();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const signup = mode === 'wallet-signup';
  const recover = mode === 'recover';
  const settings = mode === 'security';
  const title = settings
    ? 'Wallet & recovery'
    : recover
      ? 'Recover account'
      : signup
        ? 'Create with a wallet'
        : 'Wallet sign-in';
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      if (recover) {
        const { handle, code, password, confirm } = values;
        if (confirm !== password) throw Error('The two passwords must match.');
        await api('/v1/account/recover', 'POST', { handle, code, password });
        setRecovered(true);
      } else {
        const result = await proveWallet(api, wallet, signup ? 'signup' : 'login', values);
        finish(result.account);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={title} busy={busy} close={close}>
      {settings ? (
        <Security change={change} done={close} busy={busy} setBusy={setBusy} />
      ) : recovered ? (
        <>
          <p role="status">
            Your new password is ready. Sign in and save a fresh backup code in Wallet &amp; recovery.
          </p>
          <button className="primary" onClick={() => change(emailAppId ? 'legacy' : 'login')}>
            Back to sign in
          </button>
        </>
      ) : (
        <>
          {recover ? (
            <p>
              Use your saved backup code. Resetting signs out every session, revokes agent keys and unlinks
              wallet sign-in. Your wallet and its funds are unaffected.
            </p>
          ) : (
            <>
              <p>Connect your wallet, then approve a sign-in message. No fee or transaction is involved.</p>
              <WalletChoice disabled={busy} />
            </>
          )}
          <form onSubmit={submit}>
            {(signup || recover) && <Handle />}
            {recover ? (
              <>
                <label>
                  Backup code
                  <input
                    type="text"
                    required
                    name="code"
                    autoComplete="one-time-code"
                    spellCheck={false}
                    autoCapitalize="none"
                    maxLength={100}
                  />
                </label>
                <label>
                  New password
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={15}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </label>
                <label>
                  Confirm new password
                  <input
                    name="confirm"
                    type="password"
                    required
                    minLength={15}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </label>
                <small>Use at least 15 characters. You can also sign in with a linked wallet.</small>
              </>
            ) : signup ? (
              <small>
                Choose a permanent public handle. Save a backup code in your profile after signing in.
              </small>
            ) : null}
            {error && <p role="alert">{error}</p>}
            {(recover || wallet) && (
              <ActionButton
                className="primary"
                type="submit"
                pending={busy && (recover ? 'Resetting' : 'Awaiting signature')}
              >
                {recover ? 'Reset password' : signup ? 'Sign and create account' : 'Sign in with this wallet'}{' '}
                <ArrowRight />
              </ActionButton>
            )}
          </form>
          <div className="dialogLinks">
            {!recover && (
              <button disabled={busy} onClick={() => change(signup ? 'wallet' : 'wallet-signup')}>
                {signup ? 'I have an account' : 'Create a wallet account'}
              </button>
            )}
            <button disabled={busy} onClick={() => change(recover && emailAppId ? 'legacy' : 'login')}>
              {recover ? 'Back to sign in' : emailAppId ? 'Use email instead' : 'Use a password'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
