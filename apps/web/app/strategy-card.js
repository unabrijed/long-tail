import { ArrowUpRight, LockKeyhole, Globe2 } from 'lucide-react';
import { TokenIcon } from './pool-picker';
import { fields, operators } from './strategy';

const format = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const usd = (value) => (value == null ? '—' : format.format(value));
export const tone = (amount) => (amount > 0 ? 'up' : amount < 0 ? 'down' : '');
export const percent = (amount) => (amount == null ? '—' : amount.toFixed(2) + '%');
export const utc = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ');
export const short = (address) => address.slice(0, 5) + '…' + address.slice(-5);

export function MarketLabel({ entry }) {
  return (
    <div className="labelMarket" title={entry.market.address}>
      <TokenIcon name={entry.market.name} />
      <span>
        {entry.market.name} · {entry.market.dex} · {entry.timeframe}
      </span>
    </div>
  );
}

export function Visibility({ published }) {
  return (
    <span className={'visibility' + (published ? ' public' : '')}>
      {published ? (
        <>
          <Globe2 /> Public
        </>
      ) : (
        <>
          <LockKeyhole /> Private
        </>
      )}
    </span>
  );
}

function Curve({ values }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const y = (value) => (max === min ? 24 : 45 - (42 * (value - min)) / (max - min));
  const points = values.map((v, i) => [(i * 240) / (values.length - 1), y(v)].join(',')).join(' ');
  return (
    <svg
      className={'equityMini ' + tone(values.at(-1))}
      aria-hidden="true"
      viewBox="0 0 240 48"
      preserveAspectRatio="none"
    >
      <path d={'M0 ' + y(0) + 'H240'} stroke="var(--muted)" strokeOpacity=".45" strokeDasharray="3 3" />
      <polygon points={'0,48 ' + points + ' 240,48'} fill="currentColor" opacity=".08" />
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        fill="none"
      />
    </svg>
  );
}

export function Score({ value }) {
  if (!value) return <p className="noScore">Unranked · Incomplete history for the comparison week.</p>;
  return (
    <div className="scoreBlock">
      <Curve values={value.curve} />
      <div className="scoreValues">
        <span>
          <small>Net P&amp;L</small>
          <strong className={tone(value.netPnl)}>{usd(value.netPnl)}</strong>
        </span>
        <span>
          <small>Drawdown</small>
          {percent(value.maxDrawdown)}
        </span>
        <span>
          <small>Fills</small>
          {value.fillCount}
        </span>
      </div>
    </div>
  );
}

export function Trader({ trader }) {
  return (
    <a className="profileTag" href={'#trader/' + trader.handle}>
      <span className="avatar">{trader.handle[0]}</span>
      <span>
        {trader.displayName}
        <small>@{trader.handle}</small>
      </span>
    </a>
  );
}

function Conditions({ rule }) {
  const children = rule.all || rule.any;
  if (!children)
    return (
      <span>
        {fields[rule.field]} {operators[rule.op]} {rule.value}
      </span>
    );
  return (
    <div>
      <span>{rule.all ? 'Match all' : 'Match any'}</span>
      <ul>
        {children.map((child, i) => (
          <li key={i}>
            <Conditions rule={child} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RuleSummary({ strategy }) {
  return (
    <details className="ruleSummary">
      <summary>View strategy rules</summary>
      <div className="ruleList">
        <strong className="up">Entry</strong>
        <Conditions rule={strategy.entry} />
        <strong className="down">Exit</strong>
        <Conditions rule={strategy.exit} />
      </div>
      <details>
        <summary>Strategy JSON</summary>
        <pre>{JSON.stringify(strategy, null, 2)}</pre>
      </details>
    </details>
  );
}

export function PoolLink({ address }) {
  return (
    <a
      className="poolLink"
      target="_blank"
      rel="noreferrer"
      href={'https://www.geckoterminal.com/solana/pools/' + address}
      title={address}
    >
      {short(address)} <ArrowUpRight />
    </a>
  );
}
