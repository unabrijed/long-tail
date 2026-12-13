'use client';

import { useState, useEffect, useRef } from 'react';
import { Check, Copy, Search, SearchX, Compass, Info, ArrowUpRight, X, ChevronRight } from 'lucide-react';
import { apiBase } from './api-url';
import { Loading, Skeleton } from './loaders';
import { Attribution } from './attribution';

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 2,
});
export const amount = (value) => (value == null ? '—' : money.format(value));
export const price = (value) =>
  value == null
    ? '—'
    : value.toLocaleString('en-US', {
        maximumSignificantDigits: 6,
        minimumSignificantDigits: 4,
        useGrouping: true,
      });
export async function getMarket(path, signal) {
  const response = await fetch(apiBase + path, { signal, credentials: 'omit' });
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Market service unavailable. Please retry.');
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Market data unavailable');
  return data;
}

const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;

export function TokenIcon({ name }) {
  const symbol = name
    .split(/\s*\/\s*/)[0]
    .replace(/^\$/, '')
    .toUpperCase();
  return symbol === 'SOL' ? (
    <span className="token sol" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  ) : (
    <span
      className="token"
      aria-hidden="true"
      style={{ '--hue': ((symbol.codePointAt(0) ?? 0) * 13 + symbol.length * 33) % 360 }}
    >
      {graphemes?.segment(symbol).containing(0)?.segment ?? [...symbol][0] ?? '?'}
    </span>
  );
}

function Address({ label, value }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (copied) {
      const id = setTimeout(() => setCopied(false), 1600);
      return () => clearTimeout(id);
    }
  }, [copied]);
  return (
    <div className="address">
      <label>
        {label}
        <input value={value} readOnly onFocus={(e) => e.target.select()} />
      </label>
      <button
        onClick={async (e) => {
          const field = e.currentTarget.parentNode.querySelector('input');
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            field.focus();
            field.select();
          }
        }}
        aria-label={'Copy ' + label}
      >
        {copied ? <Check /> : <Copy />}
      </button>
    </div>
  );
}
export function MarketInfo({ market }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="iconButton"
        title="Market details"
        aria-label={'Market details for ' + market.name + ' on ' + market.dex}
        onClick={() => {
          setOpen(true);
          ref.current.showModal();
        }}
      >
        <Info />
      </button>
      <dialog
        className="detailsDialog"
        aria-label="Market details"
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === ref.current) ref.current.close();
        }}
      >
        {open && (
          <div className="dialogBody">
            <div className="panelHead">
              <h2>{market.name}</h2>
              <button aria-label="Close details" onClick={() => ref.current.close()}>
                <X />
              </button>
            </div>
            <p>{market.dex} · Solana</p>
            {market.token && <Address label="Token mint" value={market.token.mint} />}
            <Address label="Pool address" value={market.address} />
            <a
              href={'https://www.geckoterminal.com/solana/pools/' + market.address}
              rel="noreferrer"
              target="_blank"
            >
              View on GeckoTerminal <ArrowUpRight />
            </a>
          </div>
        )}
      </dialog>
    </>
  );
}

function MarketLabels({ query, pending }) {
  return (
    <div className="marketRow labels">
      <span>{query ? 'Market' : pending ? <Loading>Finding markets</Loading> : 'Top markets'}</span>
      <span>Liquidity</span>
      <span>24h volume</span>
    </div>
  );
}

function PendingMarkets({ query }) {
  return (
    <>
      {query && (
        <p className="match">
          <Loading>Finding markets</Loading>
        </p>
      )}
      <MarketLabels query={query} pending />
      <div aria-hidden="true">
        {[94, 76, 102, 86, 78, 96, 74, 90, 88, 72].map((width) => (
          <div className="marketRow" key={width}>
            <div className="marketChoice pendingChoice">
              <span className="identity">
                <span className="token skeleton" />
                <span>
                  <Skeleton width={width} height={12} />
                  <Skeleton width={width / 2} />
                </span>
              </span>
              <Skeleton width={56} />
              <Skeleton width={60} />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function singleToken(result) {
  return (
    result?.ticker &&
    result.pools.length > 0 &&
    result.pools.every((pool) => pool.token.mint === result.pools[0].token.mint)
  );
}
export function PoolPicker({ load, loading, loadError, clearError, close }) {
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [text, setText] = useState('');
  const query = text.trim();
  const address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(query);
  const enterPending = useRef(false);
  const input = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const path = query ? '/v1/pools?q=' + encodeURIComponent(query) : '/v1/pools';
          const data = await getMarket(path, controller.signal);
          if (!controller.signal.aborted) setResult(data);
        } catch (e) {
          if (!controller.signal.aborted) setError(e.message);
        }
      },
      query ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, attempt]);

  function search(value) {
    if (value.trim() !== query) {
      setResult(null);
      setError('');
      enterPending.current = false;
    }
    clearError();
    setText(value);
  }
  function submit(event) {
    if (event.nativeEvent.isComposing || loading) return;
    if (event.key === 'Escape' && close) {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowDown' && result?.pools.length) {
      event.preventDefault();
      event.currentTarget.closest('.picker').querySelector('.marketChoice')?.focus();
      return;
    }
    if (event.key !== 'Enter' || event.repeat || !query || error) return;
    event.preventDefault();
    if (!result) enterPending.current = true;
    else if (singleToken(result)) load(result.pools[0]);
  }
  useEffect(() => {
    if (!result && !error) return;
    if (enterPending.current && singleToken(result)) load(result.pools[0]);
    enterPending.current = false;
  }, [result, error, load]);

  const { ticker, pools } = result || {};
  const ambiguous = ticker && !singleToken(result);
  return (
    <section className="panel picker">
      <div className="panelHead">
        <h2>
          <Compass />
          {close ? 'Switch market' : 'Discover markets'}
        </h2>
        {close ? (
          <button aria-label="Close search" onClick={close}>
            <X />
          </button>
        ) : (
          <span>Solana</span>
        )}
      </div>
      <Attribution />
      <div className="searchField">
        <Search />
        <input
          type="search"
          ref={input}
          autoFocus={!!close}
          aria-label="Search markets by ticker"
          placeholder="Search by ticker, e.g. $BONK"
          maxLength={100}
          value={text}
          disabled={!!loading}
          spellCheck={false}
          autoComplete="off"
          onKeyDown={submit}
          onChange={(e) => search(e.target.value)}
        />
        {close && <kbd>Esc</kbd>}
      </div>
      <div className="examples">
        {['SOL', 'BONK', 'JUP', 'WIF', 'SOL/USDC'].map((example) => (
          <button
            key={example}
            aria-pressed={query.toUpperCase().replace(/^\$/, '') === example}
            disabled={!!loading}
            onClick={() => {
              search(example);
              input.current?.focus();
            }}
          >
            {example}
          </button>
        ))}
      </div>
      {address && (
        <button
          className="outline"
          disabled={!!loading}
          onClick={() => load({ name: 'Custom market', address: query, dex: 'Solana' })}
        >
          {loading === query ? <Loading>Opening market</Loading> : 'Open as a pool address'}
        </button>
      )}
      {loadError && <p role="alert">{loadError}</p>}
      {error ? (
        <p role="alert">
          {error}{' '}
          <button
            onClick={() => {
              setError('');
              setAttempt(attempt + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : !pools ? (
        <PendingMarkets query={query} />
      ) : !pools.length ? (
        <p className="empty" role="status">
          <SearchX />
          <strong>No markets found</strong>
          Try a different ticker or pair.
        </p>
      ) : (
        <>
          {ticker && (
            <p className="match" role="status">
              {ambiguous ? (
                'Several tokens use ' + ticker + '. Check market details to confirm the token.'
              ) : (
                <>
                  {pools[0].token.name}
                  <span className="keyHint">
                    <kbd>↑</kbd>
                    <kbd>↓</kbd> Navigate <kbd>Enter</kbd> Open
                  </span>
                </>
              )}
            </p>
          )}
          <MarketLabels query={query} />
          {pools.map((pool) => (
            <div key={pool.address} className="marketRow">
              <button
                className="marketChoice"
                aria-label={'Open ' + pool.name + ' on ' + pool.dex}
                aria-busy={loading === pool.address}
                disabled={!!loading}
                onKeyDown={(e) => {
                  if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
                  e.preventDefault();
                  const row = e.currentTarget.parentElement;
                  const next = e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
                  const choice = next?.querySelector('.marketChoice');
                  if (choice) choice.focus();
                  else if (e.key === 'ArrowUp') input.current.focus();
                }}
                onClick={() => load(pool)}
              >
                <span className="identity">
                  <TokenIcon name={pool.name} />
                  <span>
                    <strong>{pool.name}</strong>
                    <small>
                      {loading === pool.address ? (
                        <Loading>Opening market</Loading>
                      ) : (
                        <>
                          {pool.dex}
                          {ambiguous && ' · ' + pool.token.name + (pool.token.listed ? ' · Listed' : '')}
                        </>
                      )}
                    </small>
                  </span>
                </span>
                <span>{amount(pool.liquidityUsd)}</span>
                <span>{amount(pool.volume24hUsd)}</span>
                <ChevronRight />
              </button>
              <MarketInfo market={pool} />
            </div>
          ))}
        </>
      )}
    </section>
  );
}
