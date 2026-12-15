'use client';

import { useEffect, useRef, useState } from 'react';
import { Settings2, X } from 'lucide-react';
import { studyLabel } from './chart-studies';

const sources = ['open', 'high', 'low', 'close', 'hl2', 'hlc3', 'ohlc4'];
const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 });

function Settings({ study, lines, close, apply }) {
  const dialog = useRef(null);
  const { entry, inputs } = study;
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = { ...inputs };
    for (const { id, type } of entry.inputConfig) {
      const value = form.get(id);
      next[id] = type === 'int' || type === 'float' ? Number(value) : value;
    }
    dialog.current.close();
    const colors = Object.fromEntries(lines.map(({ id }) => [id, { color: form.get(id) }]));
    apply({ ...study, inputs: next, colors });
  }
  return (
    <dialog className="rangeDialog studyDialog" ref={dialog} onClose={close} aria-label={entry.name}>
      <form onSubmit={save}>
        <div className="row">
          <h2>{entry.name}</h2>
          <button type="button" aria-label="Close settings" onClick={() => dialog.current.close()}>
            <X />
          </button>
        </div>
        {entry.inputConfig.map(({ id, title, type, options, min, max, tooltip }) => {
          const choices = type === 'source' ? sources : options;
          return (
            <label key={id} title={tooltip}>
              {title}
              {choices ? (
                <select name={id} defaultValue={inputs[id]}>
                  {choices.map((choice) => (
                    <option key={choice}>{choice}</option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  type="number"
                  name={id}
                  min={min ?? (type === 'int' ? 1 : 0.001)}
                  max={type === 'int' ? Math.min(max ?? 5000, 5000) : max}
                  step={type === 'int' ? 1 : 'any'}
                  defaultValue={inputs[id]}
                />
              )}
            </label>
          );
        })}
        {lines.map(({ id, title, color }) => (
          <label key={id}>
            {title} color
            <input type="color" name={id} defaultValue={study.colors?.[id]?.color ?? color} />
          </label>
        ))}
        <p>These settings affect the chart only.</p>
        <div className="row">
          <button
            type="button"
            onClick={() => {
              dialog.current.close();
              apply({ ...study, inputs: entry.defaultInputs, colors: undefined });
            }}
          >
            Reset defaults
          </button>
          <button className="primary" type="submit">
            Apply
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function StudyLegend({ item, change, at, top }) {
  const [editing, setEditing] = useState(false);
  const { study, plots, result, pane, error } = item;
  const label = studyLabel(study);
  const lines = plots.filter((plot) => !plot.palette && /^#[0-9a-f]{6}$/i.test(plot.color));
  return (
    <div className={pane ? 'studyLegend paneCaption' : 'studyLegend'} style={{ top }}>
      <strong title={study.entry.name}>{label}</strong>
      {plots.length ? (
        plots.map(({ id, title, color }) => {
          const point = result.plots[id][at];
          const value = point?.value;
          if (!Number.isFinite(value)) return null;
          return (
            <b key={id} title={title}>
              <i style={{ background: point.color || study.colors?.[id]?.color || color }} />
              {Math.abs(value) < 0.00001 && value !== 0 ? value.toExponential(3) : number.format(value)}
            </b>
          );
        })
      ) : (
        <small>{error || 'Insufficient data'}</small>
      )}
      {!!(study.entry.inputConfig.length || lines.length) && (
        <button aria-label={'Settings for ' + label} onClick={() => setEditing(true)}>
          <Settings2 />
        </button>
      )}
      <button aria-label={'Remove ' + label} onClick={() => change(study, null)}>
        <X />
      </button>
      {editing && (
        <Settings
          study={study}
          lines={lines}
          close={() => setEditing(false)}
          apply={(next) => change(study, next)}
        />
      )}
    </div>
  );
}
