'use client';

import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  ChartCandlestick,
  EyeOff,
  Globe2,
  Library,
  LockKeyhole,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  Users,
  WalletCards,
} from 'lucide-react';
import { portfolio, demoHistory } from '@tailsmith/core';
import { Modal, useResource, useSession } from './session';
import { ActionButton, Loading } from './loaders';
import { historyLabel } from './history';
import { MarketLabel, PoolLink, RuleSummary, Visibility, usd, percent, tone, utc } from './strategy-card';
import { TrackButton, PaperCopies } from './social';

function Welcome({ navigate }) {
  const { open, emailAppId } = useSession();
  return (
    <section className="accountWelcome panel">
      <span className="eyebrow">
        <LockKeyhole /> Private by default
      </span>
      <h1>Your trading workspace</h1>
      <p>
        Keep your rules and backtests together. Track each bot’s paper balance and give your AI agent access
        to the strategies you choose.
      </p>
      <div className="actions">
        <button className="primary" onClick={() => open(emailAppId ? 'login' : 'signup')}>
          {emailAppId ? 'Sign in or create account' : 'Create account'} <ArrowRight />
        </button>
        {!emailAppId && (
          <button className="outline" onClick={() => open('login')}>
            Sign in
          </button>
        )}
      </div>
      <button className="textLink" onClick={() => navigate('Traders')}>
        <Users /> Browse public strategies
      </button>
    </section>
  );
}

function Empty({ icon: Icon, title, body, action, children }) {
  return (
    <div className="empty panel">
      <Icon />
      <strong>{title}</strong>
      <p>{body}</p>
      <button className="outline" onClick={action}>
        {children}
        <ArrowRight />
      </button>
    </div>
  );
}

function Overview({ bots, navigate }) {
  const { positions, equity, cash, capital, netPnl, openPnl, realizedPnl, running } = portfolio(bots);
  return (
    <>
      <div className="portfolioTotals panel">
        <div>
          <small>Paper equity</small>
          <strong>{usd(equity)}</strong>
          <span>
            {usd(capital)} starting balance · {running} of {bots.length} running
          </span>
        </div>
        {[
          ['Cash', cash],
          ['Net P&L', netPnl],
          ['Realized', realizedPnl],
          ['Open P&L', openPnl],
        ].map(([name, value]) => (
          <div key={name}>
            <small>{name}</small>
            <strong className={name !== 'Cash' ? tone(value) : ''}>{usd(value)}</strong>
          </div>
        ))}
      </div>
      <div className="sectionTitle">
        <h2>
          <Bot /> Paper positions
        </h2>
        <button onClick={() => navigate('Bots')}>
          Manage bots <ArrowRight />
        </button>
      </div>
      {!positions.length ? (
        <Empty
          icon={WalletCards}
          title="No bots in your portfolio yet"
          body="Each bot starts stopped with its own $10,000 paper balance."
          action={() => navigate('Bots')}
        >
          Create a bot
        </Empty>
      ) : (
        <div className="panel">
          {positions.map((p) => (
            <div className="position" key={p.id}>
              <div>
                <h3>
                  {p.name}
                  <span className="pill">{p.status}</span>
                </h3>
                <PoolLink address={p.pool} />
              </div>
              <div>
                <small>Quantity</small>
                {p.quantity.toLocaleString('en-US', { maximumSignificantDigits: 6 })}
              </div>
              <div>
                <small>Position value</small>
                {usd(p.value)}
              </div>
              <div>
                <small>Equity</small>
                {usd(p.equity)}
              </div>
              <div>
                <small>Last candle · UTC</small>
                {p.lastCandle ? utc(p.lastCandle) : 'Awaiting first candle'}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="finePrint">
        Positions use each bot’s last observed close. Marks can be stale while stopped or paused. Historical
        backtests never change these balances. Paper copies have separate budgets under Copies.
      </p>
    </>
  );
}

const commands = {
  publish: { title: 'Publish strategy', action: 'Publish', icon: Globe2 },
  unpublish: { title: 'Unpublish strategy', action: 'Make private', icon: EyeOff },
  remove: { title: 'Delete strategy', action: 'Delete permanently', icon: Trash2 },
};

function Manage({ entry, action, close, refresh }) {
  const { account, api } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { title, action: label, icon: Icon } = commands[action];
  async function confirm() {
    setBusy(true);
    try {
      await api(
        '/v1/library/' + entry.id + (action === 'remove' ? '' : '/publish'),
        action === 'publish' ? 'POST' : 'DELETE',
      );
      refresh();
      close();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal title={title} busy={busy} close={close}>
      <h3>{entry.strategy.name}</h3>
      <MarketLabel entry={entry} />
      {action === 'publish' ? (
        <>
          <p>
            Anyone can view and copy your rules, market and interval, and see your profile as @
            {account.handle}. Your bots, credentials and saved backtests stay private.
          </p>
          <p>
            Bonsai will test your rules on {historyLabel(demoHistory)} UTC. Complete data and at least one
            fill are required to rank.
          </p>
          <RuleSummary strategy={entry.strategy} />
        </>
      ) : action === 'remove' ? (
        <p>
          This permanently removes this strategy and its saved runs, including any public listing. Existing
          bots, agent keys and private clones remain independent.
        </p>
      ) : (
        <p>
          Your strategy leaves public discovery and rankings. Existing clones remain in other traders’ private
          libraries.
        </p>
      )}
      {action !== 'publish' && <p>Any live tracking stops. All paper copies freeze at their last mark.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <ActionButton
          className={action === 'remove' ? 'danger' : 'primary'}
          pending={busy && (action === 'publish' ? 'Running benchmark' : 'Updating')}
          onClick={confirm}
        >
          <Icon />
          {label}
        </ActionButton>
        <button disabled={busy} onClick={close}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}

function LibraryView({ entries, navigate, openStrategy, refresh }) {
  const [manage, setManage] = useState(null);
  if (!entries.length)
    return (
      <Empty
        icon={Library}
        title="Your strategy library is empty"
        body="Save rules in Studio or clone a strategy from another trader."
        action={() => navigate('Studio')}
      >
        Open Studio
      </Empty>
    );
  return (
    <>
      {manage && <Manage {...manage} close={() => setManage(null)} refresh={refresh} />}
      <div className="strategyGrid">
        {entries.map((entry) => (
          <article className="strategyCard panel" key={entry.id}>
            <div className="row">
              <Visibility published={entry.published_at} />
              <button
                aria-label={'Delete ' + entry.strategy.name}
                title="Delete strategy"
                onClick={() => setManage({ entry, action: 'remove' })}
              >
                <Trash2 />
              </button>
            </div>
            <h2>{entry.strategy.name}</h2>
            <MarketLabel entry={entry} />
            <div className="savedSizing">
              <span>
                <small>Order size</small>
                {usd(entry.strategy.orderUsd)}
              </span>
              <span>
                <small>Max exposure</small>
                {usd(entry.strategy.maxExposureUsd)}
              </span>
            </div>
            <RuleSummary strategy={entry.strategy} />
            {entry.published_at && (
              <div className="actions trackActions">
                <a className="textLink" href={'#strategy/' + entry.id}>
                  View public strategy <ArrowRight />
                </a>
                <TrackButton entry={entry} refresh={refresh} />
              </div>
            )}
            <div className="cardActions">
              <button className="outline" onClick={() => openStrategy(entry)}>
                <Play /> Open in Studio
              </button>
              <button
                onClick={() => setManage({ entry, action: entry.published_at ? 'unpublish' : 'publish' })}
              >
                {entry.published_at ? (
                  <>
                    <EyeOff /> Unpublish
                  </>
                ) : (
                  <>
                    <Globe2 /> Publish
                  </>
                )}
              </button>
            </div>
          </article>
        ))}
      </div>
      <p className="finePrint">
        Saving a change to the rules, market or interval creates a separate version. Your published rules stay
        as you shared them.
      </p>
    </>
  );
}

function History({ entries, runs, navigate, openStrategy }) {
  if (!runs.length)
    return (
      <Empty
        icon={ChartCandlestick}
        title="No saved runs yet"
        body="Use Save run in Studio to keep a backtest with its candle hash and costs."
        action={() => navigate('Studio')}
      >
        Backtest a strategy
      </Empty>
    );
  const byId = new Map(entries.map((s) => [s.id, s]));
  return (
    <>
      <p className="finePrint">
        Latest 100 saved runs, UTC. Reopening a rolling range loads updated candles. The recorded result stays
        unchanged.
      </p>
      <div className="panel runHistory">
        {runs.map((run) => {
          const { summary, context, assumptions, fillCount, totalFeesUsd } = run.report;
          const entry = byId.get(run.strategy_id);
          if (!entry) return null;
          return (
            <article key={run.id}>
              <div className="historyRow">
                <div>
                  <h3>{entry.strategy.name}</h3>
                  <MarketLabel entry={entry} />
                </div>
                <div>
                  <small>Net P&amp;L</small>
                  <span className={tone(summary.netPnl)}>{usd(summary.netPnl)}</span>
                </div>
                <div>
                  <small>Drawdown</small>
                  {percent(summary.maxDrawdown)}
                </div>
                <div>
                  <small>Fills</small>
                  {fillCount}
                </div>
                <button
                  className="outline"
                  onClick={() =>
                    openStrategy({ ...entry, history: context.history, recordedHash: context.inputSha256 })
                  }
                >
                  <Play /> Reopen
                </button>
              </div>
              <details>
                <summary>
                  {utc(context.from)} – {utc(context.to)} · {context.candleCount} candles
                  {context.partial && ' · Partial'}
                </summary>
                <p>
                  Saved {utc(Date.parse(run.saved_at) / 1000)} · {historyLabel(context.history)} ·{' '}
                  {usd(assumptions.capital)} starting balance · {usd(totalFeesUsd)} fees ·{' '}
                  {assumptions.slippageBps} bps slippage.
                </p>
                <small>CoinGecko candle SHA-256</small>
                <code>{context.inputSha256}</code>
              </details>
            </article>
          );
        })}
      </div>
    </>
  );
}

function Dashboard({ route, navigate, openStrategy }) {
  const { account, open } = useSession();
  const overview = route === '#portfolio';
  const copies = route === '#copies';
  const { data, error, loading, refresh } = useResource(
    overview ? '/v1/bots' : copies ? '/v1/copies' : '/v1/library',
    copies || overview ? 30000 : 0,
  );
  return (
    <div className="portfolioPage">
      <section className="workspaceHeading">
        <div>
          <span className="eyebrow">
            <LockKeyhole /> @{account.handle}
          </span>
          <h1>My portfolio</h1>
        </div>
        <div className="actions">
          <button onClick={() => open()}>
            <Pencil /> Edit profile
          </button>
          <button className="outline" onClick={() => navigate('Studio')}>
            Open Studio <ArrowRight />
          </button>
        </div>
      </section>
      <div className="sectionTitle">
        <div className="switch" role="group" aria-label="Portfolio view">
          {Object.entries({
            '#portfolio': 'Overview',
            '#library': 'Strategies',
            '#history': 'Backtests',
            '#copies': 'Copies',
          }).map(([hash, label]) => (
            <button
              key={hash}
              aria-pressed={route === hash}
              onClick={() => navigate('Portfolio', false, hash)}
            >
              {label}
            </button>
          ))}
        </div>
        <button disabled={loading} aria-label="Refresh portfolio" title="Refresh portfolio" onClick={refresh}>
          <RefreshCw />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading && !data && <Loading>Loading portfolio</Loading>}
      {data &&
        (overview ? (
          <Overview bots={data} navigate={navigate} />
        ) : copies ? (
          <PaperCopies copies={data} refresh={refresh} />
        ) : route === '#history' ? (
          <History
            entries={data.strategies}
            runs={data.runs}
            openStrategy={openStrategy}
            navigate={navigate}
          />
        ) : (
          <LibraryView
            entries={data.strategies}
            navigate={navigate}
            openStrategy={openStrategy}
            refresh={refresh}
          />
        ))}
    </div>
  );
}

export default function Portfolio(props) {
  const { account, ready } = useSession();
  if (!ready) return <Loading>Checking account</Loading>;
  return account ? <Dashboard {...props} /> : <Welcome navigate={props.navigate} />;
}
