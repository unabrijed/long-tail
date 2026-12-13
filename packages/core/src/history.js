const day = 86400;
export const earliestDate = '2021-09-01';

// The date picker is inclusive in UTC. The provider cursor and the internal
// 'to' boundary are exclusive, so today's unfinished candle is never counted.
export function historyWindow(history = 'recent', now = Date.now() / 1000) {
  const end = Math.floor(now / 300) * 300;
  if (history === 'recent') return { from: null, to: end };
  if (typeof history === 'string') {
    if (/^([1-9]|[12]\d|30)d$/.test(history)) {
      return { from: end - Number(history.slice(0, -1)) * day, to: end };
    }
    const dates = history.match(/^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/);
    if (dates) {
      const [from, last] = dates.slice(1).map((date) => {
        const time = Date.parse(date + 'T00:00:00Z');
        if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date)
          throw Error('Choose valid UTC dates.');
        if (date < earliestDate) throw Error('Pool history starts in September 2021 or later.');
        return time / 1000;
      });
      if (last < from) throw Error('End date must be on or after the start date.');
      if (last - from >= 30 * day) throw Error('Select up to 30 days, including both dates.');
      if (last > now) throw Error('Choose dates through today in UTC.');
      return { from, to: Math.min(last + day, end) };
    }
  }
  throw Error('Choose recent history, 1d to 30d, or YYYY-MM-DD..YYYY-MM-DD.');
}
