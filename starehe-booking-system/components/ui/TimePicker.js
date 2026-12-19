'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import clsx from 'clsx';
import { parseTime, toTime24, formatTime12h, describeNoonMidnight } from '@/utils/time';

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);

/**
 * 12-hour time picker with an explicit AM/PM choice.
 * value / onChange use 24-hour "HH:MM" strings (what Postgres stores);
 * '' means "no time selected". A value is only emitted once both an hour
 * and AM/PM have been chosen, so a half-filled time is never saved.
 */
export default function TimePicker({
  label,
  value,
  onChange,
  error,
  hint,
  id,
  disabled = false,
  minuteStep = 5,
}) {
  const autoId = useId();
  const baseId = id || autoId;

  const [draft, setDraft] = useState(() => fromValue(value));

  // Follow external changes (e.g. data loaded from the server).
  useEffect(() => {
    const parsed = parseTime(value);
    if (parsed) {
      setDraft({ hour: parsed.hour, minute: parsed.minute, period: parsed.period });
    } else if (!value) {
      // Keep an in-progress selection (hour picked, AM/PM not yet) intact.
      setDraft((d) => (d.hour && d.period ? { hour: '', minute: '', period: '' } : d));
    }
  }, [value]);

  const minutes = useMemo(() => {
    const list = [];
    for (let m = 0; m < 60; m += minuteStep) list.push(m);
    if (draft.minute !== '' && !list.includes(Number(draft.minute))) {
      list.push(Number(draft.minute));
      list.sort((a, b) => a - b);
    }
    return list;
  }, [minuteStep, draft.minute]);

  function update(patch) {
    const next = { ...draft, ...patch };
    if (patch.hour === '') {
      next.minute = '';
      next.period = '';
    } else if (patch.hour !== undefined && next.minute === '') {
      next.minute = 0;
    }
    setDraft(next);

    if (next.hour && next.period) {
      onChange?.(toTime24({ hour: next.hour, minute: next.minute || 0, period: next.period }));
    } else {
      onChange?.('');
    }
  }

  const complete = Boolean(draft.hour && draft.period);
  const needsPeriod = Boolean(draft.hour && !draft.period);
  const selected = complete ? toTime24({ hour: draft.hour, minute: draft.minute || 0, period: draft.period }) : '';
  const noonMidnight = describeNoonMidnight(selected);

  return (
    <div>
      {label && (
        <label htmlFor={`${baseId}-hour`} className="label">
          {label}
        </label>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          id={`${baseId}-hour`}
          aria-label={`${label || 'Time'} — hour`}
          className="input-field w-[4.75rem] pr-2"
          value={draft.hour}
          disabled={disabled}
          onChange={(e) => update({ hour: e.target.value === '' ? '' : Number(e.target.value) })}
        >
          <option value="">--</option>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>

        <span className="text-lg font-semibold text-ink-muted" aria-hidden="true">
          :
        </span>

        <select
          aria-label={`${label || 'Time'} — minutes`}
          className="input-field w-[4.75rem] pr-2"
          value={draft.minute === '' ? '' : draft.minute}
          disabled={disabled || !draft.hour}
          onChange={(e) => update({ minute: Number(e.target.value) })}
        >
          {draft.minute === '' && <option value="">--</option>}
          {minutes.map((m) => (
            <option key={m} value={m}>
              {String(m).padStart(2, '0')}
            </option>
          ))}
        </select>

        <div
          role="radiogroup"
          aria-label={`${label || 'Time'} — AM or PM`}
          className={clsx(
            'inline-flex rounded-lg border bg-white p-0.5',
            needsPeriod ? 'border-amber-400 ring-2 ring-amber-100' : 'border-border'
          )}
        >
          {['AM', 'PM'].map((p) => {
            const active = draft.period === p;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled || !draft.hour}
                onClick={() => update({ period: p })}
                className={clsx(
                  'rounded-md px-3 py-1.5 text-xs font-bold tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                  active ? 'bg-navy-600 text-white shadow-sm' : 'text-ink-muted hover:bg-surface-muted'
                )}
              >
                {p}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <p className="field-error">{error}</p>
      ) : needsPeriod ? (
        <p className="mt-1 text-xs font-medium text-amber-700">Choose AM or PM to set the time.</p>
      ) : complete ? (
        <p className="mt-1 text-xs text-ink-faint">
          Selected: <span className="font-semibold text-ink">{formatTime12h(selected)}</span>
          {noonMidnight && <span> ({noonMidnight})</span>}
        </p>
      ) : (
        hint && <p className="mt-1 text-xs text-ink-faint">{hint}</p>
      )}
    </div>
  );
}

function fromValue(value) {
  const parsed = parseTime(value);
  return parsed
    ? { hour: parsed.hour, minute: parsed.minute, period: parsed.period }
    : { hour: '', minute: '', period: '' };
}
