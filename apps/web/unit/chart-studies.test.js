import test from 'node:test';
import assert from 'node:assert/strict';
import { series } from '../test/chart-fixtures.js';
import { chartData } from '../app/chart-data.js';
import { GET } from '../app/chart-studies.json/route.js';
import { loadStudy, calculateStudies } from '../app/chart-studies.js';

test('every chart study loads independently and follows the candle timeline', async () => {
  const catalog = await GET().json();
  const studies = await Promise.all(catalog.map(loadStudy));
  const { data } = chartData(series('recent'));
  for (const candles of [data.candles.slice(0, 1), data.candles]) {
    const results = calculateStudies(studies, candles, '5m');
    let nextPane = 3;
    for (const { study, plots, result, pane } of results) {
      const { id, overlay } = study.entry;
      assert.equal(pane, overlay ? 0 : nextPane++, id);
      if (candles.length > 1) assert.ok(plots.length, id);
      for (const plot of plots) {
        const points = result.plots[plot.id];
        assert.equal(points.length, candles.length, id);
        assert.ok(
          points.every((point, i) => point.time === candles[i].time),
          id,
        );
      }
    }
  }
});

test('moving averages warm up on completed bars and use the selected source and period', async () => {
  const entry = (await GET().json()).find(({ id }) => id === 'sma');
  const study = await loadStudy(entry);
  const custom = { ...study, inputs: { ...study.inputs, len: 2, src: 'open' } };
  const { data } = chartData(series('recent').slice(0, 10));
  const [base, edited] = calculateStudies([study, custom], data.candles, '5m');
  assert.ok(Number.isNaN(base.result.plots.plot0[7].value));
  assert.ok(Number.isFinite(base.result.plots.plot0[8].value));
  assert.equal(edited.result.plots.plot0[1].value, (data.candles[0].open + data.candles[1].open) / 2);
});

test('a rejected study leaves other studies usable', async () => {
  const entry = (await GET().json()).find(({ id }) => id === 'macd');
  const study = await loadStudy(entry);
  const broken = {
    ...study,
    calculate() {
      throw Error('Invalid input');
    },
  };
  const { data } = chartData(series('recent'));
  const [bad, good] = calculateStudies([broken, study], data.candles, '5m');
  assert.ok(bad.error);
  assert.equal(good.pane, 3);
  assert.equal(good.plots.length, 3);
});
