'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowUpRight,
  Check,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useResource, useSession } from './session';
import { useWallet, WalletChoice } from './wallet-connect';
import { ActionButton, Loading } from './loaders';
import { TokenIcon } from './pool-picker';
import { PoolLink } from './strategy-card';
import { mainnet } from './solana-rpc';
import { quoteSwap, swapStatus } from './jupiter';
import { displayAmount, SwapError, SLIPPAGE } from './swap-transaction';
import './swap.css';

const explorer = 'https://explorer.solana.com/';
const amount = (value, token) => displayAmount(value, token.decimals) + ' ' + token.symbol;

function Mint({ token, side }) {
  return (
    <div className="swapMint">
      <small>
        {side} · {token.symbol} · {token.decimals} decimals
      </small>
      <a href={explorer + 'address/' + token.mint} target="_blank" rel="noreferrer">
        <code>{token.mint}</code>
        <ArrowUpRight />
      </a>
    </div>
  );
}

// Keep a receipt across navigation and refresh, including an ambiguous network
// timeout. Only the public signature is needed to check status again.
function receiptFor(wallet) {
  if (!wallet) return null;
  try {
    const signature = sessionStorage.getItem('bonsai:swap:' + wallet);
    if (/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) return signature;
  } catch {}
  return null;
}

function Outcome({ signature, rpc, done }) {
  const [state, setState] = useState('pending');
  const [attempt, refresh] = useState(0);
  useEffect(() => {
    let timer,
      tries = 0;
    const controller = new AbortController();
    async function read() {
      const next = await swapStatus(rpc, signature, controller.signal).catch(() => 'pending');
      if (controller.signal.aborted) return;
      if (next === 'pending' && ++tries < 12) timer = setTimeout(read, 2500);
      else setState(next === 'pending' ? 'unknown' : next);
    }
    setState('pending');
    read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [signature, attempt, rpc]);
  const complete = state === 'confirmed' || state === 'failed';
  return (
    <div className="panel swapCard swapOutcome" role="status">
      <small>Latest submission from this wallet in this tab</small>
      <h2>
        {state === 'confirmed' ? (
          <>
            <Check /> Confirmed on Solana
          </>
        ) : state === 'failed' ? (
          'Transaction failed'
        ) : state === 'unknown' ? (
          'Confirmation unavailable'
        ) : (
          <Loading>Confirming on Solana</Loading>
        )}
      </h2>
      <p>
        {complete
          ? state === 'confirmed'
            ? 'The wallet swap was confirmed. Check the transaction for the final amounts.'
            : 'The swap failed. Network fees may still apply.'
          : 'Check this signature before starting another swap. Bonsai never resubmits a transaction.'}
      </p>
      <a target="_blank" rel="noreferrer" href={explorer + 'tx/' + signature}>
        View on Solana Explorer <ArrowUpRight />
      </a>
      <code>{signature}</code>
      {complete ? (
        <button className="outline" onClick={done}>
          New swap
        </button>
      ) : (
        state === 'unknown' && (
          <div className="actions">
            <button className="outline" onClick={() => refresh((n) => n + 1)}>
              <RefreshCw /> Check status
            </button>
            <button className="outline" onClick={done}>
              I checked this signature
            </button>
          </div>
        )
      )}
    </div>
  );
}

function Review({ quote, input, output, busy, request, submit }) {
  const [now, setNow] = useState(Date.now);
  const [checked, setChecked] = useState(false);
  const seconds = Math.max(0, Math.ceil((quote.expires - now) / 1000));
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, []);
  const valid = quote.approve && seconds > 0;
  return (
    <section className="swapReview">
      <dl>
        <div>
          <dt>Minimum received</dt>
          <dd>{amount(quote.minimum, output)}</dd>
        </div>
        <div>
          <dt>Slippage limit</dt>
          <dd>{(SLIPPAGE / 100).toFixed(2)}%</dd>
        </div>
        <div>
          <dt>Route via Jupiter</dt>
          <dd>{quote.venues.join(' · ')}</dd>
        </div>
        {quote.priceImpact != null && quote.priceImpact !== 0 && (
          <div>
            <dt>Est. price impact</dt>
            <dd>{quote.priceImpact.toFixed(3)}%</dd>
          </div>
        )}
        {quote.fee != null && (
          <>
            <div>
              <dt>Network fee</dt>
              <dd>{displayAmount(quote.fee, 9)} SOL</dd>
            </div>
            <div>
              <dt>New account deposit</dt>
              <dd>{displayAmount(quote.rent, 9)} SOL</dd>
            </div>
            <div>
              <dt>Simulated receipt</dt>
              <dd>{amount(quote.received, output)}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Quote</dt>
          <dd>{seconds ? 'Expires in ' + seconds + 's' : 'Expired'}</dd>
        </div>
      </dl>
      {quote.warning && (
        <p className="swapWarning" role="status">
          {quote.warning}
        </p>
      )}
      {valid && (
        <label className="realCheck">
          <input
            type="checkbox"
            disabled={!!busy}
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          <span>
            I checked both mints and will spend {amount(quote.amount, input)} plus fees with real funds.
          </span>
        </label>
      )}
      {valid || busy ? (
        <ActionButton className="primary" disabled={!valid || !checked} pending={busy} onClick={submit}>
          <Wallet /> Review in wallet
        </ActionButton>
      ) : (
        <button className="outline" onClick={request}>
          <RefreshCw /> Refresh quote
        </button>
      )}
    </section>
  );
}

function Form({ pair, linked, rpc, security, submitted }) {
  const { api, open } = useSession();
  const { wallet, active } = useWallet();
  const [reverse, setReverse] = useState(false);
  const [value, setValue] = useState('');
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const lifecycle = useRef(null);
  const lock = useRef(false);
  const [input, output] = reverse ? [pair.quote, pair.base] : [pair.base, pair.quote];
  const ready = linked && wallet?.address === linked && !!wallet.signTransaction;
  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    return () => controller.abort();
  }, []);
  function reset(next = '') {
    setQuote(null);
    setError('');
    setValue(next);
  }
  async function verifyAccount() {
    const data = await api('/v1/account/security', 'GET', undefined, { signal: lifecycle.current.signal });
    if (!linked || data.wallet !== linked) {
      security.refresh();
      throw new SwapError('Wallet link changed. Check your profile before swapping.');
    }
  }
  async function request() {
    if (lock.current || !ready) return;
    lock.current = true;
    setBusy('Checking route');
    setQuote(null);
    setError('');
    try {
      await verifyAccount();
      const offer = await quoteSwap({
        rpc,
        owner: linked,
        input,
        output,
        text: value,
        signal: lifecycle.current.signal,
      });
      if (active(wallet)) setQuote(offer);
    } catch (e) {
      setError(
        e instanceof SwapError ? e.message : 'Could not load a verified quote. Refresh and try again.',
      );
    } finally {
      lock.current = false;
      setBusy('');
    }
  }
  async function submit() {
    if (lock.current || !ready || !quote?.approve) return;
    lock.current = true;
    setBusy('Awaiting approval');
    try {
      await quote.approve({
        wallet,
        active: () => active(wallet) && !lifecycle.current.signal.aborted,
        verifyAccount,
        onSubmit: submitted,
      });
    } catch (e) {
      setQuote(null);
      setError(e instanceof SwapError ? e.message : 'Could not verify your approval. Nothing was submitted.');
    } finally {
      lock.current = false;
      setBusy('');
    }
  }
  return (
    <div className="swapLayout">
      <section className="panel swapCard">
        <div className="row">
          <h2>Swap tokens</h2>
          <span className="realLabel">Real funds</span>
        </div>
        <div className="swapField">
          <label htmlFor="swap-amount">You pay</label>
          <div>
            <input
              id="swap-amount"
              type="text"
              autoComplete="off"
              inputMode="decimal"
              placeholder="0"
              maxLength={40}
              disabled={!!busy}
              value={value}
              onChange={(e) => reset(e.target.value)}
            />
            <strong>
              <TokenIcon name={input.symbol} />
              {input.symbol}
            </strong>
          </div>
          {quote && <small>Available {amount(quote.balance, input)}</small>}
        </div>
        <button
          type="button"
          className="swapFlip"
          disabled={!!busy}
          aria-label="Reverse swap direction"
          onClick={() => {
            reset();
            setReverse(!reverse);
          }}
        >
          <ArrowDownUp />
        </button>
        <div className="swapField">
          <small>You receive · Estimate</small>
          <div>
            <output aria-label="Estimated output">
              {quote ? displayAmount(quote.expected, output.decimals) : '—'}
            </output>
            <strong>
              <TokenIcon name={output.symbol} />
              {output.symbol}
            </strong>
          </div>
        </div>
        {linked ? (
          <>
            <WalletChoice disabled={!!busy} />
            {wallet && wallet.address !== linked && (
              <p role="alert">Connect the wallet linked to this account.</p>
            )}
            {wallet && !wallet.signTransaction && (
              <p role="alert">This wallet cannot sign Solana transactions.</p>
            )}
            {ready &&
              (quote ? (
                <Review
                  quote={quote}
                  input={input}
                  output={output}
                  busy={busy}
                  request={request}
                  submit={submit}
                />
              ) : (
                <ActionButton className="primary" pending={busy} disabled={!value.trim()} onClick={request}>
                  Get live quote
                </ActionButton>
              ))}
          </>
        ) : (
          <>
            <p>Link a wallet to your account before getting a quote.</p>
            <button className="outline" onClick={() => open('security')}>
              <Wallet /> Wallet &amp; recovery
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      <section className="swapDetails">
        <h2>
          <ShieldCheck /> Check the token addresses
        </h2>
        <p>Different tokens can share the same symbol. Verify each mint before approving a swap.</p>
        <Mint token={input} side="Pay" />
        <Mint token={output} side="Receive" />
        {linked && (
          <div className="swapMint">
            <small>Linked wallet · Sender and recipient</small>
            <code>{linked}</code>
          </div>
        )}
        <div className="swapMint">
          <small>CoinGecko pool</small>
          <PoolLink address={pair.pool} />
        </div>
        <p>
          Jupiter finds a live route across Solana exchanges. It may use different pools from the chart.
          Quotes share your public wallet address and token details with Jupiter and the network provider.
        </p>
        <p>Each swap needs a separate wallet approval. Bots, copies and agents cannot use this wallet.</p>
      </section>
    </div>
  );
}

function WalletSwap({ pool, rpc, linked, security }) {
  const { wallet } = useWallet();
  const [receipt, setReceipt] = useState(() => receiptFor(linked));
  const pair = useResource(!receipt && '/v1/swap/market?pool=' + pool);
  function submitted(signature) {
    try {
      sessionStorage.setItem('bonsai:swap:' + linked, signature);
    } catch {}
    setReceipt(signature);
  }
  function done() {
    try {
      sessionStorage.removeItem('bonsai:swap:' + linked);
    } catch {}
    setReceipt(null);
  }
  if (receipt) return <Outcome signature={receipt} rpc={rpc} done={done} />;
  if (pair.error)
    return (
      <p role="alert">
        {pair.error} <button onClick={pair.refresh}>Retry</button>
      </p>
    );
  if (!pair.data) return <Loading>Checking market</Loading>;
  return (
    <Form
      key={wallet?.address || 'none'}
      pair={pair.data}
      linked={linked}
      security={security}
      rpc={rpc}
      submitted={submitted}
    />
  );
}

function Connected({ pool, appId }) {
  const { dialogOpen } = useSession();
  const rpc = useMemo(() => mainnet(appId).rpc, [appId]);
  const security = useResource(!dialogOpen && '/v1/account/security');
  if (security.error)
    return (
      <p role="alert">
        {security.error} <button onClick={security.refresh}>Retry</button>
      </p>
    );
  if (!security.data) return <Loading>Checking wallet</Loading>;
  const linked = security.data.wallet;
  return <WalletSwap key={linked} pool={pool} rpc={rpc} linked={linked} security={security} />;
}

export default function Swap({ pool, navigate, choose }) {
  const { ready, account, open, privyAppId, available } = useSession();
  return (
    <div className="swapPage">
      <div className="sectionTitle">
        <button onClick={() => navigate('Studio')}>
          <ArrowLeft /> Studio
        </button>
        <button onClick={choose}>
          <Search /> Change pair
        </button>
      </div>
      <div className="workspaceHeading">
        <div>
          <span className="eyebrow">
            <Wallet /> Solana mainnet
          </span>
          <h1>Wallet swap</h1>
          <p>Use real tokens at current prices. Historical results and paper balances stay separate.</p>
        </div>
      </div>
      {!ready ? (
        <Loading>Checking account</Loading>
      ) : !available || !privyAppId ? (
        <p role="alert">Wallet swaps are unavailable on this deployment.</p>
      ) : !account ? (
        <div className="empty panel">
          <Wallet />
          <strong>Sign in to review this pair</strong>
          <p>Link a Solana wallet or sign in with Privy to get a live quote.</p>
          <button className="outline" onClick={() => open('login')}>
            Sign in to swap
          </button>
        </div>
      ) : (
        <Connected pool={pool} appId={privyAppId} />
      )}
    </div>
  );
}
