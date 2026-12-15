// TradingView Lightweight Charts™
// Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/
import {
  AreaSeries,
  CandlestickSeries,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TrackingModeExitMode,
  createChart,
  createSeriesMarkers,
} from 'lightweight-charts';

const quiet = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false };
const maxBarSpacing = 64;
const endGap = 40;
// Reserve room for the initial five-digit equity scale before the series loads.
const axisWidth = 76;
const date = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function priceScale(close) {
  const decimals = Math.min(18, Math.max(2, 5 - Math.floor(Math.log10(close))));
  const compact = close < 0.00001;
  const format = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return {
    type: 'custom',
    minMove: 10 ** -decimals,
    base: 10 ** decimals,
    formatter: (price) => (compact && price !== 0 ? price.toExponential(4) : format.format(price)),
    tickmarksFormatter: (prices) =>
      prices.map((price) =>
        compact && price !== 0 ? price.toExponential(3) : Number(price.toFixed(decimals)).toString(),
      ),
  };
}

// Own the canvas and its subscriptions for the lifetime of one mounted plot.
// Panning, zooming and moving the pointer never rebuild the data series.
export function createPlot(host, { inspect, select, layout }) {
  const styles = getComputedStyle(host);
  const color = (name) => styles.getPropertyValue('--' + name).trim();
  const up = color('candle-up'),
    down = color('candle-down'),
    volumeUp = color('volume-up'),
    volumeDown = color('volume-down'),
    accent = color('accent');
  const edge = color('edge');
  const grid = { color: color('grid-line'), style: LineStyle.Solid };
  const hair = {
    color: color('crosshair'),
    style: LineStyle.Dashed,
    labelBackgroundColor: color('secondary'),
  };
  const chart = createChart(host, {
    autoSize: true,
    layout: {
      background: { color: color('panel') },
      textColor: color('muted'),
      fontFamily: '"Inter Variable", sans-serif',
      fontSize: 11,
      attributionLogo: false,
      panes: { enableResize: true, separatorColor: edge, separatorHoverColor: color('outline') },
    },
    grid: { vertLines: grid, horzLines: grid },
    crosshair: { mode: CrosshairMode.Normal, vertLine: hair, horzLine: hair },
    localization: { locale: 'en-US', timeFormatter: (time) => date.format(time * 1000) },
    rightPriceScale: { borderColor: edge, minimumWidth: axisWidth, entireTextOnly: true },
    timeScale: {
      borderColor: edge,
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 5,
      barSpacing: 8,
      minBarSpacing: 0.01,
      maxBarSpacing,
      enableConflation: true,
      fixLeftEdge: true,
      lockVisibleTimeRangeOnResize: true,
    },
    handleScroll: { vertTouchDrag: false, horzTouchDrag: true, pressedMouseMove: true, mouseWheel: true },
    trackingMode: { exitMode: TrackingModeExitMode.OnTouchEnd },
    handleScale: { pinch: true, mouseWheel: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
    kineticScroll: { touch: !matchMedia('(prefers-reduced-motion: reduce)').matches },
  });
  // Lightweight Charts positions its canvases with a layout table. The keyboard
  // controls and text legend belong to the surrounding plot, not a data grid.
  host.querySelector('table')?.setAttribute('role', 'presentation');
  const scale = chart.timeScale();
  const candles = chart.addSeries(CandlestickSeries, {
    upColor: up,
    downColor: down,
    borderVisible: false,
    wickUpColor: up,
    wickDownColor: down,
    priceLineStyle: LineStyle.Dashed,
  });
  const line = chart.addSeries(LineSeries, {
    color: accent,
    lineWidth: 2,
    visible: false,
    priceLineStyle: LineStyle.Dashed,
  });
  const volume = chart.addSeries(HistogramSeries, {
    ...quiet,
    priceScaleId: 'volume',
    priceFormat: { type: 'volume' },
  });
  volume.priceScale().applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
  const emaFast = chart.addSeries(LineSeries, { ...quiet, color: color('ema-fast'), lineWidth: 1 });
  const emaSlow = chart.addSeries(LineSeries, { ...quiet, color: color('ema-slow'), lineWidth: 1 });
  const rsi = chart.addSeries(
    LineSeries,
    {
      ...quiet,
      color: color('rsi'),
      lineWidth: 2,
      priceFormat: { type: 'price', precision: 1, minMove: 0.1 },
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
    },
    1,
  );
  rsi.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0.08 } });
  const equity = chart.addSeries(
    AreaSeries,
    {
      ...quiet,
      lineColor: accent,
      topColor: color('equity-top'),
      bottomColor: color('equity-bottom'),
      lineWidth: 2,
      priceFormat: { type: 'custom', minMove: 0.01, formatter: (value) => dollars.format(value) },
      autoscaleInfoProvider: (original) => {
        const info = original();
        if (!info?.priceRange || info.priceRange.minValue !== info.priceRange.maxValue) return info;
        const flat = info.priceRange.minValue;
        return { ...info, priceRange: { minValue: flat - 1, maxValue: flat + 1 } };
      },
    },
    2,
  );
  equity.priceScale().applyOptions({ scaleMargins: { top: 0.24, bottom: 0.12 } });
  const panes = chart.panes();
  const renderers = [];
  [62, 18, 20].forEach((weight, i) => panes[i].setStretchFactor(weight));
  const markers = [candles, line].map((series) => createSeriesMarkers(series, [], { autoScale: false }));
  const guide = {
    color: color('guide-line'),
    lineStyle: LineStyle.Dashed,
    lineWidth: 1,
    axisLabelVisible: false,
    lineVisible: true,
  };
  const baseline = equity.createPriceLine({ ...guide, price: 10000 });
  let guides = [];
  let previous = {};
  let active = candles;
  let cursor = null;
  let pin;
  let frame, focusFrame;

  function measure() {
    const top = host.getBoundingClientRect().top;
    layout(
      panes.map((pane) => {
        const row = pane.getHTMLElement();
        return pane.visible() && row ? row.getBoundingClientRect().top - top : 0;
      }),
    );
  }
  const observer = new ResizeObserver(measure);
  function observeRows() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      observer.disconnect();
      for (const pane of panes) {
        const row = pane.getHTMLElement();
        if (row) observer.observe(row);
      }
      measure();
    });
  }

  function point(index) {
    if (index === cursor) return;
    cursor = index;
    const x = index == null ? null : scale.logicalToCoordinate(index);
    inspect(index, x != null && x < scale.width() / 2);
  }
  function move(event) {
    // Keep the trade card pinned, but always inspect the bar under the crosshair.
    point(previous.index?.get(event.time ?? pin) ?? null);
  }
  function release() {
    if (pin != null) clear();
  }
  function clear() {
    pin = null;
    cancelAnimationFrame(focusFrame);
    chart.clearCrosshairPosition();
    point(null);
    select(null);
  }
  function click(event) {
    if (event.time == null) return clear();
    const fill = previous.fills.get(event.time);
    if (!fill || !previous.visible.trades || pin === event.time) return clear();
    pinAt(previous.index.get(event.time));
  }
  function pinAt(index) {
    pin = previous.bars[index][0];
    point(index);
    const fill = previous.visible.trades && previous.fills.get(pin);
    const x = scale.logicalToCoordinate(index);
    select(fill ? { fill, right: x != null && x < scale.width() / 2 } : null);
  }
  function showAt(index, center) {
    const bars = previous.bars;
    if (!bars?.length) return;
    index = Math.max(0, Math.min(index, bars.length - 1));
    const [time, , , , close] = bars[index];
    const range = scale.getVisibleLogicalRange();
    if (range && (center || index < range.from || index > range.to)) {
      const width = center
        ? Math.max(16, Math.min(scale.width() / 8, range.to - range.from))
        : range.to - range.from;
      const from = Math.max(-0.5, Math.min(index - width / 2, bars.length + 4 - width));
      scale.setVisibleLogicalRange({ from, to: from + width });
    }
    pinAt(index);
    cancelAnimationFrame(focusFrame);
    focusFrame = requestAnimationFrame(() => chart.setCrosshairPosition(close, time, active));
  }
  function reset() {
    clear();
    for (const pane of panes) pane.priceScale('right').setAutoScale(true);
  }
  function latest() {
    reset();
    // Center very short histories once each candle reaches its maximum width.
    const width = scale.width() || host.clientWidth - axisWidth;
    const barSpacing = Math.min(maxBarSpacing, Math.max(8, (width - endGap) / previous.bars.length));
    const spare = width - barSpacing * previous.bars.length;
    const centered = spare > 2 * endGap;
    const rightOffset = (centered ? spare / 2 : endGap) / barSpacing;
    scale.applyOptions({ barSpacing, rightOffset, fixLeftEdge: !centered });
    scale.scrollToPosition(rightOffset, false);
  }
  function fit() {
    if (previous.bars.length * maxBarSpacing + 2 * endGap < scale.width()) return latest();
    reset();
    scale.fitContent();
  }
  function keyboard(event) {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const range = scale.getVisibleLogicalRange();
    if (!range) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const index = cursor ?? Math.min(previous.bars.length - 1, Math.floor(range.to));
      showAt(index + (event.key === 'ArrowLeft' ? -1 : 1), false);
    } else if (event.key === 'End') latest();
    else if (event.key === 'Home') fit();
    else if (event.key === 'Escape' && pin != null) {
      event.stopPropagation();
      clear();
    } else if (['+', '=', '-'].includes(event.key)) {
      clear();
      const center = (range.from + range.to) / 2;
      const half = Math.min(
        previous.bars.length / 2,
        (range.to - range.from) * (event.key === '-' ? 0.65 : 0.38),
      );
      scale.setVisibleLogicalRange({ from: center - half, to: center + half });
    } else return;
    event.preventDefault();
  }
  chart.subscribeCrosshairMove(move);
  chart.subscribeClick(click);
  chart.subscribeDblClick(latest);
  host.addEventListener('keydown', keyboard);
  host.addEventListener('wheel', release, { passive: true });
  host.addEventListener('pointermove', unpinOnDrag);
  function unpinOnDrag(event) {
    if (event.buttons && (event.movementX || event.movementY)) release();
  }
  function updateStudies(studies, candles) {
    // Keep pane sizes when changing inputs or refreshing history. A study owns all
    // its series and primitives, while the chart owns the resizable pane slots.
    const count = 3 + studies.filter(({ pane }) => pane).length;
    while (panes.length < count) {
      const pane = chart.addPane(true);
      pane.setStretchFactor(24);
      panes.push(pane);
    }
    while (renderers.length > studies.length) renderers.pop().clear();
    studies.forEach(({ study, result, pane, plots }, i) => {
      const { IndicatorRenderer, entry, inputs } = study;
      renderers[i] ??= new IndicatorRenderer(chart, { preserveEmptyPane: true });
      const renderer = renderers[i];
      if (!result) return renderer.clear();
      renderer.setPaneIndex(pane);
      renderer.render(entry, result, candles, { inputs, plots: study.colors });
      if (pane) {
        // Small pools can have sub-cent ATR or MACD values. The library's default
        // two decimal places would label every tick as zero.
        const sample = result.plots[plots[0]?.id]?.findLast(({ value }) => Number.isFinite(value) && value);
        if (sample && Math.abs(sample.value) < 1) {
          const priceFormat = priceScale(Math.abs(sample.value));
          for (const series of renderer.series()) series.applyOptions({ priceFormat });
        }
        panes[pane].priceScale('right').applyOptions({ scaleMargins: { top: 0.28, bottom: 0.1 } });
      }
    });
    while (panes.length > count) chart.removePane(panes.pop().paneIndex());
  }
  function update(next) {
    const { bars, data, result, visible, thresholds } = next;
    const barsChanged = bars !== previous.bars;
    const oldRange = scale.getVisibleLogicalRange();
    const oldBars = previous.bars;
    const fresh = previous.key !== next.key;
    if (barsChanged || result !== previous.result || !visible.trades) clear();
    if (barsChanged) {
      const priceFormat = priceScale(bars.at(-1)[4]);
      for (const series of [candles, line, emaFast, emaSlow]) series.applyOptions({ priceFormat });
      candles.setData(data.candles);
      line.setData(data.line);
      volume.setData(
        bars.map(([time, open, , , close, value]) => ({
          time,
          value,
          color: close >= open ? volumeUp : volumeDown,
        })),
      );
      emaFast.setData(data.emaFast);
      emaSlow.setData(data.emaSlow);
      rsi.setData(data.rsi);
    }
    if (next.studies !== previous.studies) {
      updateStudies(next.studies, data.candles);
      observeRows();
    }
    if (result !== previous.result) {
      equity.setData(result?.equity ?? []);
      baseline.applyOptions({ price: result?.assumptions.capital ?? 10000 });
    }
    if (thresholds !== previous.thresholds) {
      guides.forEach((item) => rsi.removePriceLine(item));
      guides = thresholds.map((price) => rsi.createPriceLine({ ...guide, price }));
    }
    if (visible !== previous.visible || result !== previous.result) {
      active = visible.line ? line : candles;
      candles.applyOptions({ visible: !visible.line });
      line.applyOptions({ visible: visible.line });
      volume.applyOptions({ visible: visible.volume });
      emaFast.applyOptions({ visible: visible.emaFast });
      emaSlow.applyOptions({ visible: visible.emaSlow });
      candles.priceScale().applyOptions({ scaleMargins: { top: 0.11, bottom: visible.volume ? 0.25 : 0.1 } });
      panes[1].setVisible(visible.rsi);
      panes[2].setVisible(visible.equity && !!result);
      const trades =
        visible.trades && result
          ? result.fills.map(({ time, side }) => ({
              time,
              position: side === 'buy' ? 'belowBar' : 'aboveBar',
              color: side === 'buy' ? up : down,
              shape: side === 'buy' ? 'arrowUp' : 'arrowDown',
              size: 1,
            }))
          : [];
      markers[0].setMarkers(visible.line ? [] : trades);
      markers[1].setMarkers(visible.line ? trades : []);
      observeRows();
    }
    previous = next;
    if (fresh) latest();
    else if (barsChanged && oldRange) {
      // Anchor a historical viewport by timestamp when a rolling refresh drops old bars.
      const anchor = Math.min(oldBars.length - 1, Math.max(0, Math.floor(oldRange.to)));
      const position = next.index.get(oldBars[anchor][0]);
      const delta =
        oldRange.to >= oldBars.length - 1 ? bars.length - oldBars.length : (position ?? anchor) - anchor;
      scale.setVisibleLogicalRange({ from: oldRange.from + delta, to: oldRange.to + delta });
    }
  }

  return {
    update,
    fit,
    latest,
    clear,
    jump(time) {
      const index = previous.index.get(time);
      if (index != null) {
        host.focus({ preventScroll: true });
        showAt(index, true);
      }
    },
    destroy() {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(focusFrame);
      observer.disconnect();
      host.removeEventListener('keydown', keyboard);
      host.removeEventListener('wheel', release);
      host.removeEventListener('pointermove', unpinOnDrag);
      chart.unsubscribeCrosshairMove(move);
      chart.unsubscribeClick(click);
      chart.unsubscribeDblClick(latest);
      renderers.forEach((renderer) => renderer.clear());
      chart.remove();
    },
  };
}
