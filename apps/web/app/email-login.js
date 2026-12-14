'use client';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, KeyRound, Mail, Wallet } from 'lucide-react';
import { Modal, useSession } from './session';
import { ProviderBoundary } from './wallet-connect';
import { ActionButton } from './loaders';

const EmailProvider = dynamic(() => import('./email-provider'), { ssr: false });

export function EmailDialog({ appId, prompt, change, close, finish }) {
  const { api } = useSession();
  const connection = useRef(null);
  const input = useRef(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [options, setOptions] = useState(false);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (ready || failed) return;
    const timer = setTimeout(() => setFailed('Email sign-in took too long to load.'), 15000);
    return () => clearTimeout(timer);
  }, [ready, failed, attempt]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    input.current?.focus();
  }, [sent]);

  function editEmail() {
    setSent(false);
    setCode('');
    setCooldown(0);
    setError('');
  }
  async function send() {
    if (!ready || busy || cooldown) return;
    setBusy('Sending code');
    setError('');
    try {
      const address = email.trim();
      await connection.current.send(address);
      setEmail(address);
      setSent(true);
      setCode('');
      setCooldown(30);
      input.current?.focus();
    } catch {
      setError('We couldn’t send a code. Check your email address and try again in a moment.');
    } finally {
      setBusy('');
    }
  }
  async function signIn() {
    if (!ready || busy || code.length !== 6) return;
    setBusy('Verifying code');
    setError('');
    const provider = connection.current;
    let verified = false;
    try {
      const privyToken = await provider.verify(code);
      verified = true;
      let result;
      try {
        if (!privyToken) throw Error('No access token.');
        result = await api('/v1/account/privy', 'POST', {}, { privyToken });
      } finally {
        // Bonsai owns the workspace session. Clear Privy even if the exchange fails.
        await provider.logout().catch(() => {});
      }
      finish(result.account);
    } catch (e) {
      if (verified) {
        editEmail();
        setError(e.status ? e.message : 'Couldn’t open your workspace. Please sign in again.');
      } else {
        setError('That code didn’t work. Check the latest email or request a new code.');
        input.current?.select();
      }
    } finally {
      setBusy('');
    }
  }

  return (
    <Modal title={sent ? 'Check your email' : 'Sign in to Bonsai'} busy={!!busy} close={close}>
      <form
        className="emailLogin"
        onSubmit={(event) => {
          event.preventDefault();
          if (sent) signIn();
          else send();
        }}
      >
        {sent ? (
          <>
            <p role="status">
              Enter the six-digit code sent to <strong>{email}</strong>.
            </p>
            <label>
              Verification code
              <input
                key="code"
                ref={input}
                className="verificationCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                placeholder="000000"
                required
                readOnly={!!busy}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </label>
          </>
        ) : (
          <>
            <p>{prompt.message || 'Enter your email to sign in or create an account.'}</p>
            <label>
              Email address
              <input
                key="email"
                ref={input}
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={254}
                readOnly={!!busy}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <small>Privy will send you a one-time code.</small>
          </>
        )}
        {!failed && (
          <ProviderBoundary key={attempt} fail={setFailed}>
            <EmailProvider appId={appId} connection={connection} onReady={setReady} />
          </ProviderBoundary>
        )}
        {(failed || error) && <p role="alert">{failed || error}</p>}
        {failed ? (
          <button
            type="button"
            className="primary"
            onClick={() => {
              editEmail();
              setFailed('');
              setAttempt((n) => n + 1);
            }}
          >
            Retry email sign-in
          </button>
        ) : (
          <ActionButton
            className="primary"
            type="submit"
            pending={busy || (!ready && 'Preparing sign-in')}
            disabled={sent && code.length !== 6}
          >
            {sent ? (
              <>
                Sign in <ArrowRight />
              </>
            ) : (
              <>
                <Mail /> Continue with email
              </>
            )}
          </ActionButton>
        )}
      </form>
      {sent ? (
        <div className="dialogLinks codeActions">
          <button disabled={!!busy} onClick={editEmail}>
            Change email
          </button>
          <button disabled={!!busy || cooldown > 0} onClick={send}>
            {cooldown ? 'Resend in ' + cooldown + 's' : 'Resend code'}
          </button>
        </div>
      ) : (
        <div className="signInOptions">
          <button aria-expanded={options} disabled={!!busy} onClick={() => setOptions(!options)}>
            Other sign-in options <ChevronDown />
          </button>
          {options && (
            <>
              <button className="outline" disabled={!!busy} onClick={() => change('wallet')}>
                <Wallet /> Sign in with a wallet
              </button>
              <button disabled={!!busy} onClick={() => change('legacy')}>
                <KeyRound /> Use an existing password
              </button>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
