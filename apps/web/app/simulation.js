import { useEffect, useMemo, useState } from 'react';
import { backtest, validate } from '@tailsmith/core';

export function useSimulation(bars, source, requested, runId) {
  const [completed, setCompleted] = useState(null);
  const job = useMemo(() => {
    try {
      const strategy = validate(JSON.parse(source));
      if (!requested || bars.length < 16) return { strategy };
      if (bars.length <= 1000 || typeof Worker === 'undefined') {
        return { strategy, result: backtest(strategy, bars) };
      }
      return { strategy, bars };
    } catch (error) {
      return requested ? { error: error.message } : {};
    }
  }, [bars, source, requested, runId]);

  useEffect(() => {
    if (!job.bars) return;
    let worker;
    const finish = (data) => {
      worker?.terminate();
      setCompleted({ job, ...data });
    };
    const fail = () => finish({ error: 'Could not run this backtest. Please retry.' });
    try {
      worker = new Worker(new URL('./backtest.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => finish(data);
      worker.onerror = fail;
      worker.postMessage(job);
    } catch {
      fail();
    }
    return () => worker?.terminate();
  }, [job]);

  if (!job.bars) return job;
  // A previous run can finish while a market, interval or rule is changing.
  return completed?.job === job
    ? { ...completed, strategy: job.strategy }
    : { strategy: job.strategy, pending: true };
}
