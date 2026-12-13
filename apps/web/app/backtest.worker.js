import { backtest } from '@tailsmith/core';

self.onmessage = ({ data: { strategy, bars } }) => {
  try {
    const result = backtest(strategy, bars);
    // Studio's inspector only displays the latest 50 decision trees.
    result.decisions = result.decisions.slice(-50);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
