'use client';

import { useState } from 'react';
import { ArrowLeft, ArrowRight, BookCopy, Check, Link2, Play, RefreshCw, Trophy, Users } from 'lucide-react';
import { useResource, useSession } from './session';
import { Loading, ActionButton } from './loaders';
import { MarketLabel, Trader, PoolLink, Score, RuleSummary, usd, short } from './strategy-card';
import { historyLabel } from './history';
import { demoHistory } from '@tailsmith/core';
import { Follow, Following, LiveNote, LivePanel, LiveScore } from './social';

function Share({ hash }) {
  const [state, setState] = useState('');
  async function copy() {
    const url = new URL('/' + hash, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      setState(url);
    }
  }
  return (
    <div className="shareLink">
      <button onClick={copy}>
        {state === 'copied' ? (
          <>
            <Check /> Copied
          </>
        ) : (
          <>
            <Link2 /> Copy link
          </>
        )}
      </button>
      {state && state !== 'copied' && (
        <input aria-label="Public link" value={state} readOnly onFocus={(e) => e.target.select()} />
      )}
    </div>
  );
}

function BenchmarkNote() {
  return (
    <details className="benchmarkNote">
      <summary>How the leaderboard works</summary>
      <p>
        Each pool has its own ranking. Bonsai backtests published rules on {historyLabel(demoHistory)} UTC
        using the same CoinGecko candles, $10,000 starting cash, a 0.30% fee and 0.50% slippage per fill. Each
        strategy keeps its published interval. Orders fill at the next open with positive volume.
      </p>
      <p>
        We rank each trader’s best eligible strategy by net P&amp;L, then lower maximum drawdown. A complete
        week and at least one fill are required. Even the highest-ranked strategy can lose money. Results are
        historical simulations.
      </p>
    </details>
  );
}

function SharedStrategy({ entry, navigate, openStrategy, refresh }) {
  const { account, open, api } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const own = account?.handle === entry.trader.handle;
  const { strategy, benchmark } = entry;
  async function clone(handle) {
    setBusy(true);
    setError('');
    try {
      await api('/v1/community/' + entry.id + '/clone', 'POST', {}, { handle });
      navigate('Portfolio', false, '#library');
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <>
      <div className="sectionTitle">
        <a href="#traders">
          <ArrowLeft /> All traders
        </a>
        <Share hash={'#strategy/' + entry.id} />
      </div>
      <div className="publicDetail">
        <div className="panel">
          <div className="actions traderActions">
            <Trader trader={entry.trader} />
            <Follow handle={entry.trader.handle} />
          </div>
          <h1>{strategy.name}</h1>
          <MarketLabel entry={entry} />
          <PoolLink address={entry.market.address} />
          <div className="savedSizing">
            <span>
              <small>Order size</small>
              {usd(strategy.orderUsd)}
            </span>
            <span>
              <small>Max exposure</small>
              {usd(strategy.maxExposureUsd)}
            </span>
          </div>
          <RuleSummary strategy={strategy} />
          <div className="actions">
            <button className="primary" onClick={() => openStrategy(entry)}>
              <Play /> Try in Studio
            </button>
            {own ? (
              <a href="#library">
                <BookCopy /> My strategies
              </a>
            ) : (
              <ActionButton
                className="outline"
                pending={busy && 'Cloning'}
                onClick={() =>
                  account
                    ? clone(account.handle)
                    : open('login', 'Sign in to save a private copy. Cloning never starts a bot.', clone)
                }
              >
                <BookCopy /> Clone strategy
              </ActionButton>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          <p className="finePrint">
            Open the rules in Studio to edit and test them. A clone is an independent copy in your portfolio.
            No bot starts automatically.
          </p>
        </div>
        <div className="panel">
          <span className="eyebrow">
            <Trophy /> Historical benchmark
          </span>
          <p>{historyLabel(demoHistory)} UTC</p>
          <Score value={benchmark} />
          {benchmark && (
            <>
              <p>
                {benchmark.candleCount.toLocaleString('en-US')} × {entry.timeframe} candles ·{' '}
                {benchmark.closedTrades} closed trades
              </p>
              <small>CoinGecko candle SHA-256</small>
              <code>{benchmark.inputSha256}</code>
            </>
          )}
          <BenchmarkNote />
        </div>
      </div>
      <LivePanel entry={entry} navigate={navigate} refresh={refresh} own={own} />
    </>
  );
}

function Card({ entry, live }) {
  return (
    <article className="strategyCard panel">
      <div className="row">
        <Trader trader={entry.trader} />
        {entry.rank && (
          <span className="rank">
            <Trophy /> #{entry.rank}
          </span>
        )}
      </div>
      <h2>
        <a href={'#strategy/' + entry.id}>{entry.strategy.name}</a>
      </h2>
      <MarketLabel entry={entry} />
      {live ? <LiveScore live={entry.live} /> : <Score value={entry.benchmark} />}
      <a className="textLink" href={'#strategy/' + entry.id}>
        View strategy <ArrowRight />
        {!live && entry.live && (
          <span className="trackedBadge" aria-hidden="true">
            Tracking
          </span>
        )}
      </a>
    </article>
  );
}

function Browse({ route, navigate, openStrategy }) {
  const live = route === '#live';
  const following = route === '#following';
  const ranked = route === '#leaderboard' || live;
  const trader = route.startsWith('#trader/') ? route.split('/')[1] : '';
  const id = route.startsWith('#strategy/') ? route.split('/')[1] : '';
  const [pool, setPool] = useState('');
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({
    page,
    ...(trader && { trader }),
    ...(ranked && { sort: live ? 'live' : 'ranked' }),
    ...(pool && { pool }),
  });
  const { data, error, loading, refresh } = useResource(
    !following && '/v1/community' + (id ? '/' + id : '?' + query),
    live || id ? 30000 : 0,
  );
  const profile = trader && data?.strategies?.[0]?.trader;
  if (id && data)
    return <SharedStrategy entry={data} navigate={navigate} openStrategy={openStrategy} refresh={refresh} />;
  return (
    <>
      {trader || id ? (
        <div className="sectionTitle">
          <a href="#traders">
            <ArrowLeft /> All traders
          </a>
          {profile && <Share hash={route} />}
        </div>
      ) : (
        <section className="workspaceHeading">
          <div>
            <span className="eyebrow">
              <Users /> Community
            </span>
            <h1>
              {following
                ? 'Traders I follow'
                : live
                  ? 'Live rankings'
                  : ranked
                    ? 'Leaderboard'
                    : 'Trader strategies'}
            </h1>
            <p>
              {following
                ? 'Your private list of public profiles. Following never starts a trade.'
                : live
                  ? 'Track forward performance on new CoinGecko candles and copy paper trades.'
                  : ranked
                    ? 'Compare the strongest result from each trader on one pool.'
                    : 'Inspect the rules, test a strategy, or make it your own.'}
            </p>
          </div>
          <button className="outline" onClick={() => navigate('Portfolio', false, '#library')}>
            My strategies <ArrowRight />
          </button>
        </section>
      )}
      {profile && (
        <section className="publicProfile panel">
          <span className="avatar">{profile.handle[0]}</span>
          <div>
            <h1>{profile.displayName}</h1>
            <span>@{profile.handle}</span>
            {profile.bio && <p>{profile.bio}</p>}
          </div>
          <Follow handle={profile.handle} />
        </section>
      )}
      {!id && (
        <>
          <div className="sectionTitle">
            {!trader ? (
              <div className="switch" role="group" aria-label="Community view">
                <button aria-pressed={!ranked && !following} onClick={() => navigate('Traders')}>
                  Latest
                </button>
                <button
                  aria-pressed={ranked && !live}
                  onClick={() => navigate('Traders', false, '#leaderboard')}
                >
                  <Trophy /> Leaderboard
                </button>
                <button aria-pressed={live} onClick={() => navigate('Traders', false, '#live')}>
                  Live
                </button>
                <button aria-pressed={following} onClick={() => navigate('Traders', false, '#following')}>
                  Following
                </button>
              </div>
            ) : (
              <h2>Published strategies</h2>
            )}
            {following ? (
              <a href="#copies">
                My paper copies <ArrowRight />
              </a>
            ) : (
              <div className="poolFilter">
                {!trader && data?.markets?.length > 0 && (
                  <select
                    aria-label="Filter strategies by pool"
                    value={data.pool || ''}
                    onChange={(e) => {
                      setPage(1);
                      setPool(e.target.value);
                    }}
                  >
                    {!ranked && <option value="">All pools</option>}
                    {data.markets.map((m) => (
                      <option key={m.address} value={m.address}>
                        {m.name} · {m.dex} · {short(m.address)}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  aria-label="Refresh community"
                  title="Refresh community"
                  disabled={loading}
                  onClick={refresh}
                >
                  <RefreshCw />
                </button>
              </div>
            )}
          </div>
          {following ? (
            <Following />
          ) : live ? (
            <div className="weekLabel">
              <span>Simulated · Updated every 30 seconds</span>
              <LiveNote />
            </div>
          ) : (
            <div className="weekLabel">
              <span>Historical simulation · {historyLabel(demoHistory)} UTC</span>
              <BenchmarkNote />
            </div>
          )}
        </>
      )}
      {!following && loading && !data && <Loading>Loading strategies</Loading>}
      {error && (
        <p role="alert">
          {error}
          <button onClick={refresh}>Retry</button>
        </p>
      )}
      {data?.strategies?.length ? (
        <div className="strategyGrid">
          {data.strategies.map((entry) => (
            <Card entry={entry} key={entry.id} live={live} />
          ))}
        </div>
      ) : (
        !following &&
        !error &&
        !data?.warming?.length &&
        !loading && (
          <div className="empty panel">
            <Users />
            <strong>
              {live
                ? 'No live runs yet'
                : ranked
                  ? 'No ranked strategies yet'
                  : trader
                    ? 'No public strategies for @' + trader
                    : 'No published strategies yet'}
            </strong>
            <p>
              {live
                ? 'Publish a strategy from your library and start live tracking to appear here.'
                : ranked
                  ? 'Eligible strategies appear after a complete comparison week with at least one fill.'
                  : 'Save a strategy in Studio and publish it from your portfolio.'}
            </p>
            <button
              className="outline"
              onClick={() => (live ? navigate('Portfolio', false, '#library') : navigate('Studio'))}
            >
              {live ? 'Open library' : 'Open Studio'} <ArrowRight />
            </button>
          </div>
        )
      )}
      {!!data?.warming?.length && (
        <>
          <div className="sectionTitle">
            <h2>Awaiting a rank</h2>
            <small>Waiting for the first fill or fresh data</small>
          </div>
          <div className="strategyGrid">
            {data.warming.map((entry) => (
              <Card entry={entry} key={entry.id} live />
            ))}
          </div>
        </>
      )}
      {(page > 1 || data?.more) && (
        <div className="pagination">
          <button disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>
            <ArrowLeft /> Previous
          </button>
          Page {page}
          <button disabled={!data?.more || loading} onClick={() => setPage(page + 1)}>
            Next <ArrowRight />
          </button>
        </div>
      )}
    </>
  );
}

export default function Community(props) {
  return (
    <div className="communityPage">
      <Browse key={props.route} {...props} />
    </div>
  );
}
