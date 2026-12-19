'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { shortDate } from '@/utils/periods';

function niceMax(n) {
  if (n <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(n));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s * 4 >= n) || pow * 10;
  return step * 4;
}

function rangeLabel(b) {
  return b.from === b.to ? shortDate(b.from, true) : `${shortDate(b.from)} – ${shortDate(b.to, true)}`;
}

/**
 * Single-series bar chart (bookings per day / week / month).
 * Recessive grid, rounded bar tops anchored to the baseline, hover tooltip,
 * and a screen-reader table. series: [{ key, label, from, to, count }]
 */
export default function BarChart({ series, height = 220, unit = 'booking' }) {
  const [hover, setHover] = useState(null);
  const max = niceMax(Math.max(0, ...series.map((s) => s.count)));
  const ticks = [max, max / 2, 0];
  // Thin out x labels so they never collide (≤ ~12 visible)
  const every = Math.max(1, Math.ceil(series.length / 12));
  const plural = (n) => `${n} ${unit}${n === 1 ? '' : 's'}`;

  return (
    <div>
      <div className="relative flex gap-3" style={{ height }}>
        {/* y axis */}
        <div className="flex w-7 shrink-0 flex-col justify-between text-right text-[11px] tabular-nums text-ink-faint">
          {ticks.map((t) => (
            <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </span>
          ))}
        </div>

        <div className="relative flex-1">
          {/* grid */}
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            <span className="border-t border-dashed border-border" />
            <span className="border-t border-dashed border-border" />
            <span className="border-t border-border" />
          </div>

          {/* bars */}
          <div className="absolute inset-0 flex items-end gap-[2px]" role="img" aria-label={`Bookings per period, highest ${Math.max(0, ...series.map((s) => s.count))}`}>
            {series.map((b, i) => {
              const pct = max ? (b.count / max) * 100 : 0;
              return (
                <div
                  key={b.key}
                  className="group relative flex h-full flex-1 items-end justify-center"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  tabIndex={0}
                  aria-label={`${rangeLabel(b)}: ${plural(b.count)}`}
                >
                  <div
                    className={clsx(
                      'w-full max-w-[28px] rounded-t-[4px] transition-colors',
                      b.count === 0 ? 'bg-transparent' : hover === i ? 'bg-brand-dark' : 'bg-brand'
                    )}
                    style={{ height: b.count === 0 ? 0 : `max(${pct}%, 3px)` }}
                  />
                  {hover === i && (
                    <div className="pointer-events-none absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-lg bg-night px-2.5 py-1.5 text-xs text-white shadow-card-hover">
                      <p className="font-semibold">{plural(b.count)}</p>
                      <p className="text-white/60">{rangeLabel(b)}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* x labels */}
      <div className="ml-10 mt-2 flex gap-[2px]">
        {series.map((b, i) => (
          <span key={b.key} className="flex-1 truncate text-center text-[11px] text-ink-faint">
            {i % every === 0 ? b.label : ''}
          </span>
        ))}
      </div>

      <table className="sr-only">
        <caption>Bookings per period</caption>
        <tbody>
          {series.map((b) => (
            <tr key={b.key}>
              <th scope="row">{rangeLabel(b)}</th>
              <td>{b.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
