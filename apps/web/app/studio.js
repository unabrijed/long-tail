'use client';
import { useEffect, useEffectEvent, useRef, useState, useMemo, useTransition } from 'react';
import { preconnect } from 'react-dom';
import dynamic from 'next/dynamic';
import {
  Bot,
  ChartCandlestick,
  Compass,
  Users,
  WalletCards,
  Terminal,
  Search,
  ArrowLeft,
} from 'lucide-react';
import { template, candlesAt, defaultMarket, demoHistory } from '@tailsmith/core';
import { Attribution } from './attribution';
import { apiBase } from './api-url';
import { loadHistory } from './history';
import { useSimulation } from './simulation';
import { PoolPicker, getMarket } from './pool-picker';
import { Loading } from './loaders';
import { MarketChart, Results } from './charts';
import { Strategy } from './strategy';
import { AccountButton, SessionProvider, useSession } from './session';

const BotConsole = dynamic(() => import('./workspace').then((module) => module.BotConsole), {
  loading: () => <Loading>Loading paper bots</Loading>,
});
const AgentConsole = dynamic(() => import('./agent').then((module) => module.AgentConsole), {
  loading: () => <Loading>Loading agent settings</Loading>,
});
const GuidedDemo = dynamic(() => import('./guided-demo'), {
  loading: () => <Loading>Loading guided demo</Loading>,
});
const Portfolio = dynamic(() => import('./portfolio'), {
  loading: () => <Loading>Loading portfolio</Loading>,
});
const Community = dynamic(() => import('./community'), {
  loading: () => <Loading>Loading strategies</Loading>,
});
const Swap = dynamic(() => import('./swap'), {
  loading: () => <Loading>Loading swap</Loading>,
  ssr: false,
});

const tabs = {
  Studio: ChartCandlestick,
  Discover: Compass,
  Traders: Users,
  Portfolio: WalletCards,
  Bots: Bot,
  Agent: Terminal,
};
const initial = JSON.stringify(template, null, 2);

function Navigation({ tab, navigate, choose }) {
  return (
    <header className="studioHeader">
      <a className="brand" href="/" aria-label="Bonsai home">
        <img src="/bonsai.svg" width="32" height="32" alt="" />
        Bonsai
      </a>
      <nav aria-label="Workspace">
        {Object.entries(tabs).map(([name, Icon]) => (
          <button key={name} aria-current={name === tab ? 'page' : undefined} onClick={() => navigate(name)}>
            <Icon />
            {name}
          </button>
        ))}
      </nav>
      <button className="searchToggle" onClick={choose} aria-label="Search ticker" aria-keyshortcuts="/">
        <Search />
        <span>Search ticker</span>
        <kbd aria-hidden="true">/</kbd>
      </button>
      <AccountButton />
    </header>
  );
}

function Decisions({ result, market, back }) {
  return (
    <section className="panel inspector">
      <div className="panelHead">
        <h2>Decision history</h2>
        <button onClick={back}>
          <ArrowLeft /> Studio
        </button>
      </div>
      {!result ? (
        <p className="empty">Run a backtest to inspect its decisions.</p>
      ) : (
        <>
          <div className="decisionSource">
            <p>{market.name} · Latest 50 signals · UTC</p>
            <Attribution />
          </div>
          {result.decisions
            .slice(-50)
            .reverse()
            .map((d) => (
              <details key={d.time}>
                <summary>
                  {new Date(d.time * 1000).toISOString().slice(0, 16).replace('T', ' ')} ·{' '}
                  <b className={d.action === 'buy' ? 'up' : d.action === 'sell' ? 'down' : ''}>
                    {d.action.toUpperCase()}
                  </b>{' '}
                  · {d.reason}
                </summary>
                <pre>{JSON.stringify(d, null, 2)}</pre>
              </details>
            ))}
        </>
      )}
    </section>
  );
}

export default function Studio({ children }) {
  return (
    <SessionProvider>
      <Workbench>{children}</Workbench>
    </SessionProvider>
  );
}

function Workbench({ children }) {
  const { account, privyAppId, available } = useSession();
  if (/^https?:/.test(apiBase)) preconnect(apiBase, { crossOrigin: 'anonymous' });
  const [tab, setTab] = useState('Studio');
  const [workspace, setWorkspace] = useState(false);
  const [route, setRoute] = useState('');
  const [editorId, setEditorId] = useState(0);
  const [source, setSource] = useState(initial);
  const [market, setMarket] = useState(null);
  const [interval, setIntervalSize] = useState('5m');
  const [requested, setRequested] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dataChanged, setDataChanged] = useState(false);
  const [loading, setLoading] = useState(defaultMarket.address);
  const [search, setSearch] = useState(false);
  const [runId, newRun] = useState(0);
  const [transitioning, startRun] = useTransition();
  const [progress, setProgress] = useState(null);
  const failed = useRef(null);
  const chart = useRef(null);
  const dialog = useRef(null);
  const controller = useRef(null);

  const results = useRef(null);

  const bars = useMemo(() => candlesAt(market?.candles || [], interval), [market, interval]);
  const history = market?.history ?? 'recent';
  const { result, strategy, pending, error } = useSimulation(bars, source, requested, runId);
  const running = transitioning || pending;
  const label = market && [market.name, market.dex, result && strategy.name].filter(Boolean).join(' · ');

  function update(value) {
    setSource(value);
    setRequested(false);
  }
  function run() {
    startRun(() => {
      setRequested(true);
      newRun((n) => n + 1);
    });
  }
  useEffect(() => {
    if (runId && result && window.innerWidth <= 900) results.current?.scrollIntoView({ block: 'start' });
  }, [runId, result]);
  function cancel() {
    controller.current?.abort();
    setLoading('');
    setProgress(null);
    setLoadError('');
  }
  function navigate(name, privateView = false, destination, preview) {
    cancel();
    setWorkspace(privateView);
    const hash =
      destination ??
      (name === 'Studio' || name === 'Decisions'
        ? ''
        : name === 'Agent' && privateView
          ? '#workspace'
          : '#' + name.toLowerCase());
    setRoute(hash);
    if (location.hash !== hash)
      window.history.replaceState(window.history.state, '', location.pathname + location.search + hash);
    setTab(name);
    setSearch(false);
    if (preview) {
      const { candles, inputSha256 } = preview.data;
      setMarket({ ...defaultMarket, candles, inputSha256, history: demoHistory, partial: false });
      setDataChanged(false);
      restoreRules(preview);
    } else if (name === 'Studio' && !market) load(defaultMarket, true);
    window.scrollTo(0, 0);
  }
  function choose() {
    cancel();
    if (tab === 'Discover') {
      document.querySelector('.picker input')?.focus();
      window.scrollTo(0, 0);
      return;
    }
    setSearch(true);
  }
  function close() {
    cancel();
    setSearch(false);
    if (tab === 'Studio' && !market) load(defaultMarket, true);
  }
  useEffect(() => {
    if (search) {
      dialog.current.showModal();
      dialog.current.querySelector('input')?.focus();
    } else dialog.current.close();
  }, [search]);
  useEffect(() => {
    function shortcut(e) {
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !document.querySelector('dialog[open]') &&
        !e.target.matches('input,textarea,select,[contenteditable]')
      ) {
        e.preventDefault();
        choose();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [tab, market]);

  function restoreRules({ strategy, timeframe }) {
    setSource(JSON.stringify(strategy, null, 2));
    setIntervalSize(timeframe);
    setRequested(true);
    setEditorId((value) => value + 1);
    newRun(0);
  }
  async function load(pool, first = false, selection = history, restore) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    const { signal } = request;
    setLoadError('');
    setLoading(pool.address);
    setProgress({ selection });
    try {
      const [data, metadata] = await Promise.all([
        loadHistory(pool.address, selection, signal, (page) => {
          if (!signal.aborted) setProgress({ selection, ...page });
        }),
        first || restore || (pool === market && selection === history)
          ? getMarket('/v1/pools?q=' + (first ? 'SOL%2FUSDC' : pool.address), signal).catch(() => null)
          : null,
      ]);
      if (signal.aborted) return;
      if (!data.candles.length)
        throw Error('No completed candles in this period. Try another range or market.');
      const selected = metadata?.pools.find((row) => row.address === pool.address);
      const next = {
        ...pool,
        ...selected,
        candles: data.candles,
        history: selection,
        partial: data.partial,
        inputSha256: data.inputSha256,
      };
      failed.current = null;
      setMarket(next);
      const original = restore?.recordedHash || (!restore?.history && restore?.benchmark?.inputSha256);
      setDataChanged(!!original && original !== data.inputSha256);
      if (restore) restoreRules(restore);
      else newRun(0);
      setSearch(false);
      if (restore || (tab !== 'Agent' && tab !== 'Bots')) {
        setTab('Studio');
        if (!first && location.hash && !location.hash.startsWith('#demo-'))
          window.history.replaceState(window.history.state, '', location.pathname + location.search);
      }
      if (!first && pool !== market) window.scrollTo(0, 0);
    } catch (e) {
      if (!signal.aborted) {
        failed.current = () => load(pool, first, selection, restore);
        setLoadError(e.message);
      }
    } finally {
      if (!signal.aborted) {
        setLoading('');
        setProgress(null);
      }
    }
  }
  function openStrategy(entry) {
    setSearch(false);
    setTab('Studio');
    window.history.replaceState(window.history.state, '', location.pathname + location.search);
    window.scrollTo(0, 0);
    load(entry.market, false, entry.history || entry.benchmark?.history || 'recent', entry);
  }
  const followLink = useEffectEvent(() => {
    const match = location.hash.match(/^#demo-(5m|15m)$/);
    if (location.hash === '#demo') navigate('Demo');
    else if (match) {
      setTab('Studio');
      setSearch(false);
      setIntervalSize(match[1]);
      setSource(initial);
      setEditorId((value) => value + 1);
      setRequested(true);
      load(defaultMarket, true, demoHistory);
    } else if (
      /^#(traders|leaderboard|live|following|trader\/[a-z0-9_]+|strategy\/[a-f\d-]+)$/.test(location.hash)
    )
      navigate('Traders', false, location.hash);
    else if (/^#(portfolio|library|history|copies)$/.test(location.hash))
      navigate('Portfolio', false, location.hash);
    else if (/^#swap(\/[1-9A-HJ-NP-Za-km-z]{32,44})?$/.test(location.hash))
      navigate('Swap', false, location.hash);
    else if (location.hash === '#workspace') navigate('Agent', true);
    else navigate(Object.keys(tabs).find((key) => '#' + key.toLowerCase() === location.hash) || 'Studio');
  });
  useEffect(() => {
    followLink();
    window.addEventListener('hashchange', followLink);
    return () => {
      controller.current?.abort();
      window.removeEventListener('hashchange', followLink);
    };
  }, []);
  const openSwap = (pool) => navigate('Swap', false, '#swap/' + pool.address);
  const picker = {
    load: tab === 'Swap' ? openSwap : load,
    loading,
    loadError,
    clearError: () => setLoadError(''),
  };
  return (
    <>
      <Navigation tab={tab === 'Demo' ? 'Studio' : tab} choose={choose} navigate={navigate} />
      <main>
        {/* Keep the plot mounted so a trip to Decisions preserves the viewport and selected fill. */}
        <div hidden={tab !== 'Studio'}>
          {children}
          {dataChanged && (
            <p className="changedHistory" role="status">
              This run uses different candles from the saved result. Rolling dates and CoinGecko revisions can
              change the comparison.
            </p>
          )}
          {loadError && !search && !market && (
            <div role="alert">
              {loadError} <button onClick={() => failed.current()}>Retry</button>
            </div>
          )}
          <div className="studio">
            {market || (loading && !search) ? (
              <MarketChart
                market={market || defaultMarket}
                swap={market && available && privyAppId ? () => openSwap(market) : null}
                chartRef={chart}
                bars={bars}
                result={result}
                strategy={strategy}
                history={history}
                selectHistory={(selection) => load(market, false, selection)}
                progress={!search && progress}
                cancel={cancel}
                loadError={!search && loadError}
                retry={() => failed.current()}
                interval={interval}
                change={(value) => {
                  setIntervalSize(value);
                  newRun(0);
                }}
                choose={choose}
                busy={!!loading && !search}
                reload={() => load(market)}
              />
            ) : (
              <div className="panel chart empty">
                <ChartCandlestick />
                <h2>Select a market</h2>
                <button className="outline" onClick={choose}>
                  <Search />
                  Search ticker
                </button>
              </div>
            )}
            <Strategy
              key={editorId}
              market={market}
              strategy={strategy}
              result={result}
              viewLibrary={() => navigate('Portfolio', false, '#library')}
              source={source}
              update={update}
              run={run}
              running={running}
              interval={interval}
              completed={result && runId}
              disabled={!market || bars.length < 16 || !!loading || !!running}
              error={error}
            />
            <div className="resultBox" ref={results} aria-live="polite" data-nosnippet="">
              <Results
                key={JSON.stringify([runId, market?.address, interval, history])}
                result={result}
                pending={!!pending || (!market && !!loading && !search)}
                jump={(fill) => chart.current?.showFill(fill)}
                count={bars.length}
                interval={interval}
                label={label}
                connect={() => navigate('Agent', true)}
                inspect={() => navigate('Decisions')}
              />
            </div>
          </div>
        </div>
        {tab === 'Demo' ? (
          <GuidedDemo exit={() => navigate('Studio')} openStudio={(run) => navigate('Studio', false, '', run)} />
        ) : tab !== 'Studio' && (
          <div className="content">
            {tab === 'Discover' && <PoolPicker {...picker} />}
            {tab === 'Traders' && <Community route={route} openStrategy={openStrategy} navigate={navigate} />}
            {tab === 'Swap' && (
              <Swap
                key={route}
                pool={route.split('/')[1] || market?.address || defaultMarket.address}
                choose={choose}
                navigate={navigate}
              />
            )}
            {tab === 'Portfolio' && (
              <Portfolio route={route} openStrategy={openStrategy} navigate={navigate} />
            )}
            {tab === 'Decisions' && (
              <Decisions result={result} market={market} back={() => navigate('Studio')} />
            )}
            {tab === 'Bots' && (
              <BotConsole
                key={account?.handle || 'guest'}
                source={source}
                market={market}
                choose={choose}
                edit={() => navigate('Studio')}
              />
            )}
            {tab === 'Agent' && (
              <AgentConsole
                key={account?.handle || 'guest'}
                workspace={workspace}
                switchMode={(privateMode) => navigate('Agent', privateMode)}
                market={market}
                history={history}
                source={source}
                interval={interval}
                choose={choose}
                edit={() => navigate('Studio')}
              />
            )}
          </div>
        )}
        <footer>
          <Attribution />
          <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
            TradingView Lightweight Charts™ © 2025 TradingView, Inc.
          </a>
          <a href="/agents" target="_blank" rel="noopener">
            MCP setup guide
          </a>
          <span>
            {tab === 'Swap'
              ? 'Real funds · Approval required for every swap'
              : 'Backtests, bots and copies use simulated funds'}
          </span>
        </footer>
      </main>
      <dialog
        className="searchDialog"
        ref={dialog}
        aria-label="Switch market"
        onCancel={close}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        {search && <PoolPicker {...picker} close={close} />}
      </dialog>
    </>
  );
}
