'use client';

import { useState } from 'react';
import { Activity, ArrowRight, CopyPlus, Pause, Trash2, UserMinus, UserPlus, Users } from 'lucide-react';
import { Modal, useResource, useSession } from './session';
import { Loading, ActionButton } from './loaders';
import { MarketLabel, Score, Trader, tone, usd, utc } from './strategy-card';

const stamp = (iso) => utc(Date.parse(iso) / 1000);
const units = (value) => value.toLocaleString('en-US', { maximumSignificantDigits: 7 });

function FollowButton({ handle, following, refresh }) {
  const { account, api, open } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function toggle(user) {
    if (handle === user) return;
    setBusy(true);
    setError('');
    try {
      await api('/v1/following/' + handle, following ? 'DELETE' : 'POST', undefined, { handle: user });
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="followAction">
      <ActionButton
        className="outline"
        pending={busy && 'Saving'}
        title={
          following
            ? 'Remove from Following. Paper copies continue independently.'
            : 'Save this profile to Following'
        }
        onClick={() =>
          account
            ? toggle(account.handle)
            : open('login', 'Sign in to follow this trader. Following saves their profile only.', toggle)
        }
      >
        {following ? (
          <>
            <UserMinus /> Unfollow
          </>
        ) : (
          <>
            <UserPlus /> Follow
          </>
        )}
      </ActionButton>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function Follow({ handle }) {
  const { account, ready } = useSession();
  const own = account?.handle === handle;
  const { data, error, refresh } = useResource(account && !own && '/v1/following');
  if (own || !ready) return null;
  if (error) return <button onClick={refresh}>Retry following list</button>;
  if (account && !data) return null;
  return (
    <FollowButton
      handle={handle}
      following={data && data.some((f) => f.handle === handle)}
      refresh={refresh}
    />
  );
}

export function Following() {
  const { account, ready, open } = useSession();
  const { data, error, refresh } = useResource(account && '/v1/following');
  if (!ready) return <Loading>Checking account</Loading>;
  if (!account || data?.length === 0)
    return (
      <div className="empty panel">
        <Users />
        <strong>{account ? 'Follow your first trader' : 'Your saved traders'}</strong>
        <p>
          Following keeps a trader’s public profile here. You choose separately whether to copy paper fills.
        </p>
        {account ? (
          <a className="textLink" href="#traders">
            Browse traders <ArrowRight />
          </a>
        ) : (
          <button className="outline" onClick={() => open('login')}>
            Sign in to follow traders
          </button>
        )}
      </div>
    );
  if (error)
    return (
      <p role="alert">
        {error} <button onClick={refresh}>Retry</button>
      </p>
    );
  if (!data) return <Loading>Loading traders</Loading>;
  return (
    <div className="strategyGrid">
      {data.map((trader) => (
        <article className="panel strategyCard followCard" key={trader.handle}>
          {trader.strategies ? <Trader trader={trader} /> : <strong>@{trader.handle}</strong>}
          <p>
            {trader.strategies
              ? trader.strategies +
                ' public ' +
                (trader.strategies === 1 ? 'strategy' : 'strategies') +
                ' · Updated ' +
                stamp(trader.latest) +
                ' UTC'
              : 'No public strategies right now.'}
          </p>
          <div className="actions">
            {trader.strategies > 0 && (
              <a href={'#trader/' + trader.handle}>
                View profile <ArrowRight />
              </a>
            )}
            <FollowButton handle={trader.handle} following refresh={refresh} />
          </div>
        </article>
      ))}
    </div>
  );
}

export function LiveNote() {
  return (
    <details className="benchmarkNote">
      <summary>How live rankings work</summary>
      <p>
        Each public run starts with $10,000 of paper cash when its owner opts in. Signals use completed
        CoinGecko candles. Orders fill at the next eligible close with a 0.30% fee and 0.50% slippage. Missed
        intervals cancel pending orders.
      </p>
      <p>
        We show each trader’s best fresh run on this pool, ranked by total net P&amp;L, then lower maximum
        drawdown. Start times can differ. A run needs a fill and a current price to qualify. Stopping clears
        its public record. All results are simulated.
      </p>
    </details>
  );
}

export function LiveScore({ live }) {
  return (
    <div className="liveScore">
      <div className={'liveStatus' + (live.fresh ? ' up' : '')}>
        <Activity />
        {live.waiting ? 'Waiting for the next close' : live.fresh ? 'Live paper' : 'Waiting for fresh data'}
      </div>
      {live.curve && <Score value={live} />}
      <p className="finePrint">
        Started {stamp(live.startedAt)} UTC
        {live.asOf && (
          <>
            <br />
            Last mark {utc(live.asOf)} UTC
          </>
        )}
      </p>
    </div>
  );
}

function Fills({ state }) {
  if (!state.fillCount) return <p className="finePrint">No paper fills yet.</p>;
  return (
    <details className="paperFills">
      <summary>Recent paper fills ({state.fills.length})</summary>
      {state.fills.map((fill) => (
        <div className="paperFill" key={fill.time}>
          <div>
            <strong className={fill.side === 'buy' ? 'up' : 'down'}>
              {fill.side === 'buy' ? 'Buy' : 'Sell'} {units(fill.quantity)}
            </strong>
            <small>{utc(fill.time)} UTC</small>
          </div>
          <div>
            <span>{'$' + units(fill.price)} per token</span>
            <small>
              {usd(fill.fee)} fee{fill.pnl != null && ' · ' + usd(fill.pnl) + ' realized'}
            </small>
          </div>
        </div>
      ))}
    </details>
  );
}

const changes = {
  start: [
    'Start live tracking',
    'Start tracking',
    'Run this strategy publicly on new CoinGecko candles with $10,000 in simulated cash. Your fills and performance will be public and others can copy future paper trades. Private bots stay separate.',
  ],
  end: [
    'Stop live tracking',
    'Stop and clear',
    'This removes the live score and fills, ends the ranking and freezes every paper copy at its last mark. The strategy stays public. Starting again creates a new run.',
  ],
  copy: [
    'Copy paper trades',
    'Start paper copy',
    'Mirror future buys in proportion to your paper budget. A sell closes only the position you hold. Earlier trades are skipped. This uses simulated funds only and never connects to a wallet.',
  ],
  stop: [
    'Stop paper copy',
    'Stop copying',
    'Freeze this simulation at its last mark. You can still view its history. Starting a new copy begins with a new balance.',
  ],
  remove: [
    'Remove paper copy',
    'Delete permanently',
    'Permanently delete this stopped simulation and its fills.',
  ],
};

function Change({ action, entry, onClose, onDone }) {
  const { api } = useSession();
  const [budget, setBudget] = useState('1000');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [title, label, detail] = changes[action];
  async function confirm(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const id = entry.id;
      if (action === 'copy')
        await api('/v1/community/' + id + '/copy', 'POST', {
          budgetUsd: Number(budget),
          runId: entry.live.runId,
        });
      else if (action === 'start' || action === 'end')
        await api(
          '/v1/library/' + id + '/live',
          action === 'start' ? 'POST' : 'DELETE',
          action === 'start' ? {} : { runId: entry.live.runId },
        );
      else if (action === 'stop') await api('/v1/copies/' + id + '/stop', 'POST', {});
      else await api('/v1/copies/' + id, 'DELETE');
      onClose();
      onDone();
    } catch (e) {
      setBusy(false);
      setError(e.message);
    }
  }
  return (
    <Modal title={title} close={onClose} busy={busy}>
      <h3>{entry.source?.name || entry.strategy.name}</h3>
      <MarketLabel entry={entry.source || entry} />
      <p>{detail}</p>
      <form onSubmit={confirm}>
        {action === 'copy' && (
          <>
            <label>
              Paper budget (USD)
              <input
                type="number"
                min="1"
                max="10000"
                step="1"
                inputMode="numeric"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                required
              />
            </label>
            <small>
              $1 to $10,000 · {usd((Number(budget) * entry.strategy.orderUsd) / 10000)} per full simulated buy
            </small>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <ActionButton
            type="submit"
            className={['start', 'copy'].includes(action) ? 'primary' : 'danger'}
            pending={busy && 'Updating'}
          >
            {label}
          </ActionButton>
          <button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function TrackButton({ entry, refresh }) {
  const [action, choose] = useState(null);
  return (
    <>
      {action && <Change {...action} onClose={() => choose(null)} onDone={refresh} />}
      <button className="outline" onClick={() => choose({ entry, action: entry.live ? 'end' : 'start' })}>
        {entry.live ? (
          <>
            <Pause /> Stop tracking
          </>
        ) : (
          <>
            <Activity /> Start live tracking
          </>
        )}
      </button>
    </>
  );
}

function CopyButton({ entry, navigate }) {
  const { account, open, ready } = useSession();
  const { data, error, refresh } = useResource(account && '/v1/copies');
  const [selected, select] = useState(null);
  if (!ready) return null;
  if (!account)
    return (
      <button
        className="outline"
        onClick={() =>
          open('login', 'Sign in to choose a paper budget. You’ll review the copy before it starts.')
        }
      >
        Sign in to copy trades
      </button>
    );
  if (error) return <button onClick={refresh}>Retry copies</button>;
  if (!data) return <Loading>Checking copies</Loading>;
  if (data.some((c) => c.runId === entry.live.runId))
    return (
      <a className="textLink" href="#copies">
        View my paper copy <ArrowRight />
      </a>
    );
  return (
    <>
      {selected && (
        <Change
          action="copy"
          entry={selected}
          onClose={() => select(null)}
          onDone={() => navigate('Portfolio', false, '#copies')}
        />
      )}
      <button className="outline" onClick={() => select(entry)}>
        <CopyPlus /> Copy paper trades
      </button>
    </>
  );
}

export function LivePanel({ entry, navigate, refresh, own }) {
  if (!entry.live && !own) return null;
  return (
    <section className="panel livePanel">
      <div>
        <h2>
          <Activity /> Live simulation
        </h2>
        <p>
          {entry.live
            ? 'A separate $10,000 paper balance tracks new signals. Copying mirrors future simulated fills only.'
            : 'Track your published rules on new candles. Start a public simulation to join live rankings and let others copy future paper fills.'}
        </p>
        <div className="actions">
          {own ? (
            <TrackButton entry={entry} refresh={refresh} />
          ) : (
            <CopyButton entry={entry} navigate={navigate} />
          )}
          <a href="#live">
            Live rankings <ArrowRight />
          </a>
        </div>
        <LiveNote />
      </div>
      {entry.live && (
        <div>
          <LiveScore live={entry.live} />
          <Fills state={entry.live} />
        </div>
      )}
    </section>
  );
}

export function PaperCopies({ copies, refresh }) {
  const [selected, select] = useState(null);
  if (!copies.length)
    return (
      <div className="empty panel">
        <CopyPlus />
        <strong>No paper copies yet</strong>
        <p>Open a tracked strategy and choose your paper budget. Only future fills are copied.</p>
        <a className="textLink" href="#live">
          Find live strategies <ArrowRight />
        </a>
      </div>
    );
  return (
    <>
      {selected && <Change {...selected} onClose={() => select(null)} onDone={refresh} />}
      <div className="weekLabel">
        <span>Each copy has a separate simulated balance. Stopped copies keep their last mark.</span>
        <a href="#live">
          Live rankings <ArrowRight />
        </a>
      </div>
      <div className="strategyGrid">
        {copies.map((entry) => {
          const { state, source, fresh, asOf } = entry;
          const active = entry.status === 'running';
          const equity = state.cash + state.quantity * (state.markPrice || 0);
          const pnl = equity - state.capital;
          return (
            <article className="strategyCard panel copyCard" key={entry.id}>
              <div className="row">
                <span className={'liveStatus' + (active && fresh ? ' up' : '')}>
                  <Activity />
                  {active ? (fresh ? 'Copying' : 'Waiting for data') : 'Stopped'}
                </span>
                <small>@{source.handle}</small>
              </div>
              <h2>{active ? <a href={'#strategy/' + source.strategyId}>{source.name}</a> : source.name}</h2>
              <MarketLabel entry={source} />
              <div className="scoreValues">
                <span>
                  <small>Paper equity</small>
                  <strong>{usd(equity)}</strong>
                </span>
                <span>
                  <small>Net P&amp;L</small>
                  <strong className={tone(pnl)}>{usd(pnl)}</strong>
                </span>
                <span>
                  <small>Fills</small>
                  {state.fillCount || 0}
                </span>
              </div>
              <p className="finePrint">
                {usd(state.capital)} budget · {usd(state.cash)} cash
                <br />
                {units(state.quantity)} tokens · {usd(state.realizedPnl)} realized
                <br />
                Started {stamp(entry.started_at)} UTC
                <br />
                {entry.stopped_at
                  ? 'Stopped ' + stamp(entry.stopped_at) + ' UTC'
                  : asOf && 'Last mark ' + utc(Number(asOf)) + ' UTC'}
              </p>
              <Fills state={state} />
              <button onClick={() => select({ entry, action: active ? 'stop' : 'remove' })}>
                {active ? (
                  <>
                    <Pause /> Stop copying
                  </>
                ) : (
                  <>
                    <Trash2 /> Remove copy
                  </>
                )}
              </button>
            </article>
          );
        })}
      </div>
    </>
  );
}
