'use client';
import { useEffect, useEffectEvent, useRef, useState, useMemo, useTransition } from 'react';
import { preconnect } from 'react-dom';
import dynamic from 'next/dynamic';
import { Bot, ChartCandlestick, Compass, FileClock, Terminal, Search, ArrowLeft } from 'lucide-react';
import { template, candlesAt, defaultMarket, demoHistory } from '@tailsmith/core';
import { Attribution } from './attribution';
import { apiBase } from './api-url';
import { loadHistory } from './history';
import { useSimulation } from './simulation';
import { PoolPicker, TokenIcon, getMarket } from './pool-picker';
import { Loading } from './loaders';
import { MarketChart, Results } from './charts';
import { Strategy } from './strategy';

const BotConsole = dynamic(() => import('./workspace').then((module) => module.BotConsole), {
  loading: () => <Loading>Loading paper bots</Loading>,
});
const AgentConsole = dynamic(() => import('./agent').then((module) => module.AgentConsole), {
  loading: () => <Loading>Loading agent settings</Loading>,
});

const tabs = {
  Studio: ChartCandlestick,
  Discover: Compass,
  Bots: Bot,
  Decisions: FileClock,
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
      <span className="network">
        <TokenIcon name="SOL" />
        Solana
      </span>
      <span className="paper">
        <i />
        Paper trading
      </span>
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
  if (apiBase) preconnect(apiBase, { crossOrigin: 'anonymous' });
  const [tab, setTab] = useState('Studio');
  const [workspace, setWorkspace] = useState(false);
  const [source, setSource] = useState(initial);
  const [market, setMarket] = useState(null);
  const [interval, setIntervalSize] = useState('5m');
  const [requested, setRequested] = useState(true);
  const [loadError, setLoadError] = useState('');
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
  function navigate(name, privateView = false) {
    cancel();
    setWorkspace(privateView);
    const hash = name === 'Agent' && !privateView ? '#agent' : '';
    if (location.hash !== hash)
      window.history.replaceState(window.history.state, '', location.pathname + location.search + hash);
    setTab(name);
    setSearch(false);
    if (name === 'Studio' && !market) load(defaultMarket, true);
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

  async function load(pool, first = false, selection = history) {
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
        first || (pool === market && selection === history)
          ? getMarket('/v1/pools?q=' + (first ? 'SOL%2FUSDC' : pool.address), signal).catch(() => null)
          : null,
      ]);
      if (signal.aborted) return;
      if (!data.candles.length)
        throw Error('No completed candles in this period. Try another range or market.');
      const selected = metadata?.pools.find((row) => row.address === pool.address);
      const next = { ...pool, ...selected, candles: data.candles, history: selection, partial: data.partial };
      failed.current = null;
      setMarket(next);
      newRun(0);
      setSearch(false);
      if (tab !== 'Agent' && tab !== 'Bots') setTab('Studio');
      if (!first && pool !== market) window.scrollTo(0, 0);
    } catch (e) {
      if (!signal.aborted) {
        failed.current = () => load(pool, first, selection);
        setLoadError(e.message);
      }
    } finally {
      if (!signal.aborted) {
        setLoading('');
        setProgress(null);
      }
    }
  }
  const followLink = useEffectEvent(() => {
    const match = location.hash.match(/^#demo-(5m|15m)$/);
    if (match) {
      setTab('Studio');
      setSearch(false);
      setIntervalSize(match[1]);
      setSource(initial);
      setRequested(true);
      load(defaultMarket, true, demoHistory);
    } else {
      navigate(location.hash === '#agent' ? 'Agent' : 'Studio');
    }
  });
  useEffect(() => {
    followLink();
    window.addEventListener('hashchange', followLink);
    return () => {
      controller.current?.abort();
      window.removeEventListener('hashchange', followLink);
    };
  }, []);
  const picker = { load, loading, loadError, clearError: () => setLoadError('') };
  return (
    <>
      <Navigation tab={tab} choose={choose} navigate={navigate} />
      <main>
        {/* Keep the plot mounted so a trip to Decisions preserves the viewport and selected fill. */}
        <div hidden={tab !== 'Studio'}>
          {children}
          {loadError && !search && !market && (
            <div role="alert">
              {loadError} <button onClick={() => failed.current()}>Retry</button>
            </div>
          )}
          <div className="studio">
            {market || (loading && !search) ? (
              <MarketChart
                market={market || defaultMarket}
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
        {tab !== 'Studio' && (
          <div className="content">
            {tab === 'Discover' && <PoolPicker {...picker} />}
            {tab === 'Decisions' && (
              <Decisions result={result} market={market} back={() => navigate('Studio')} />
            )}
            {tab === 'Bots' && (
              <BotConsole source={source} market={market} choose={choose} edit={() => navigate('Studio')} />
            )}
            {tab === 'Agent' && (
              <AgentConsole
                workspace={workspace}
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
          <span>Historical simulation · No real funds</span>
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
