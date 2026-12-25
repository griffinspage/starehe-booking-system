'use client';

// components/forms/templates/TemplatePreview.js
// An on-screen sketch of how a master list template prints (mirrors
// pdf/MasterListPage). Used for the picker thumbnails, the "Preview"
// window and the template builder.

import { CREST_DATA_URI } from '@/components/brand/crestDataUri';
import { fieldValue, genderCounts, isDateSource, isSimpleLayout } from '@/utils/masterListTemplates';
import { formatTime12h } from '@/utils/time';

function longDate(value) {
  if (!value) return '';
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

const LINE_CLASS = {
  title: 'text-[15px] font-bold',
  heading: 'text-[11px] font-bold',
  line: 'text-[10px]',
  small: 'text-[9px]',
};

function HeaderLines({ lines }) {
  return (lines || []).map((l, i) => (
    <p key={i} className={`${LINE_CLASS[l.style] || LINE_CLASS.line} ${l.underline ? 'underline' : ''} leading-snug`}>
      {l.text}
    </p>
  ));
}

/** CNS department logo: half-blue, half-red ring with "CNS" in blue and red. */
function CnsLogo({ size = 58 }) {
  const c = size / 2;
  const r = c - 3.5;
  const inner = r - 5;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" aria-label="CNS">
      <circle cx={c} cy={c} r={r} fill="#fff" />
      <path d={`M ${c} ${c - r} A ${r} ${r} 0 0 0 ${c} ${c + r}`} stroke="#0245A5" strokeWidth="5" fill="none" />
      <path d={`M ${c} ${c - r} A ${r} ${r} 0 0 1 ${c} ${c + r}`} stroke="#DB2E05" strokeWidth="5" fill="none" />
      <path d={`M ${c} ${c - inner} A ${inner} ${inner} 0 0 0 ${c} ${c + inner}`} stroke="#DB2E05" strokeWidth="1" fill="none" />
      <path d={`M ${c} ${c - inner} A ${inner} ${inner} 0 0 1 ${c} ${c + inner}`} stroke="#0245A5" strokeWidth="1" fill="none" />
      <text x={c} y={c} textAnchor="middle" dominantBaseline="central" fontFamily="Helvetica, Arial, sans-serif" fontWeight="700" fontSize={size * 0.3}>
        <tspan fill="#0245A5">C</tspan>
        <tspan fill="#DB2E05">N</tspan>
        <tspan fill="#0245A5">S</tspan>
      </text>
    </svg>
  );
}

function Header({ layout, imageUrl }) {
  const header = layout.header || {};
  if (header.kind === 'image' && imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="Form header" className="mx-auto mb-3 max-h-40 w-full object-contain" />;
  }
  if (header.kind === 'crest') {
    return (
      <div className="mb-3 flex items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={CREST_DATA_URI} alt="" className="h-[72px] w-auto shrink-0" />
        <div className="flex-1 text-center">
          <HeaderLines lines={header.lines} />
        </div>
        {header.rightLogo === 'cns' ? <CnsLogo /> : <div className="w-[58px] shrink-0" />}
      </div>
    );
  }
  if (!header.lines?.length) return null;
  return (
    <div className="mb-3 text-center">
      <HeaderLines lines={header.lines} />
    </div>
  );
}

function fieldRows(fields) {
  const rows = [];
  let pending = null;
  for (const f of fields) {
    if (f.wide) {
      if (pending) rows.push([pending]);
      pending = null;
      rows.push([f]);
    } else if (pending) {
      rows.push([pending, f]);
      pending = null;
    } else pending = f;
  }
  if (pending) rows.push([pending]);
  return rows;
}

function SmallTable({ section, rows }) {
  return (
    <table className="w-full border-collapse text-[9px]">
      <thead>
        <tr>
          <th className="w-6 border border-gray-700 px-1 py-0.5">{section.indexLabel || '#'}</th>
          {section.columns.map((c) => (
            <th key={c.key} className="border border-gray-700 px-1 py-0.5 text-left">{c.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td className="border border-gray-700 px-1 py-0.5 text-center">{i + 1}</td>
            {section.columns.map((c) => (
              <td key={c.key} className="h-4 border border-gray-700 px-1 py-0.5">{r?.[c.key] || ''}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * layout      the template layout
 * columns     column config to show (defaults to the layout's own)
 * values      { core, data, participants } to fill the form fields
 * rows        student rows keyed by column key (a few are enough)
 * imageUrl    header picture (custom templates)
 * blankRows   empty table rows to draw when there are no students
 */
export default function TemplatePreview({ layout, columns, values = {}, rows = [], imageUrl, blankRows = 4 }) {
  if (!layout) return null;
  const cols = columns || layout.columns || [];
  const simple = isSimpleLayout(layout);
  const core = values.core || {};
  const data = values.data || {};

  const shown = (f) => {
    const raw = fieldValue(f, { core, data, participants: values.participants || 0 });
    if (isDateSource(f.source)) return longDate(raw);
    if (f.source === 'departure_time') return formatTime12h(raw, '');
    return raw;
  };

  const bodyRows = rows.length ? rows : Array.from({ length: blankRows }, () => ({}));

  return (
    <div className="bg-white p-6 text-[10px] text-gray-900" style={{ fontFamily: "Helvetica, Arial, sans-serif" }}>
      {simple ? (
        <div className="mb-3">
          <p className="text-[8px] font-bold tracking-wider text-brand">MASTER LIST</p>
          <p className="border-b border-gray-200 pb-1 text-[14px] font-bold">{core.function_name || 'Function name'}</p>
          <p className="mt-1 text-gray-600">Club · Venue · Date / Departure · Teacher in charge · Purpose</p>
        </div>
      ) : (
        <>
          <Header layout={layout} imageUrl={imageUrl} />
          {layout.fields?.length ? <div className="mb-2 border-b border-gray-800" /> : null}
          {fieldRows(layout.fields || []).map((row, i) => (
            <div key={i} className="mb-1.5 flex gap-3">
              {row.map((f) => (
                <div key={f.key} className="flex min-w-0 flex-1 items-end gap-1">
                  <span className="shrink-0 text-[9px] font-bold">{f.label}:</span>
                  <span className="min-h-[13px] min-w-0 flex-1 truncate border-b border-gray-800">{shown(f)}</span>
                </div>
              ))}
              {row.length === 1 && !row[0].wide ? <div className="flex-1" /> : null}
            </div>
          ))}
          {layout.tableTitle ? <p className="mb-1 mt-2 text-[9px] font-bold">{layout.tableTitle}</p> : null}
        </>
      )}

      <table className="mt-2 w-full border-collapse text-[9px]">
        <thead>
          <tr>
            <th className="w-7 border border-gray-700 px-1 py-0.5">{simple ? '#' : layout.indexLabel || 'NO'}</th>
            {cols.map((c) => (
              <th key={c.key} className="border border-gray-700 px-1 py-0.5 text-left font-bold">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bodyRows.map((r, i) => (
            <tr key={i}>
              <td className="border border-gray-700 px-1 py-0.5 text-center">{i + 1}.</td>
              {cols.map((c) => (
                <td key={c.key} className="h-4 border border-gray-700 px-1 py-0.5">{r?.[c.key] || ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {layout.footerLines?.length ? (
        <div className="mt-3 text-center" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
          {layout.footerLines.map((line, i) => (
            <p key={i} className="text-[16px] font-bold italic leading-tight">{line}</p>
          ))}
        </div>
      ) : null}

      {(layout.sections || []).map((s, i) => {
        if (s.type === 'counts') {
          const c = genderCounts(rows, s.genderKey);
          return (
            <div key={i} className="mt-2 text-[9px]">
              <p>Number of Boys: {c.boys}</p>
              <p>Number of Girls: {c.girls}</p>
              <p className="font-bold">TOTAL: {c.total}</p>
            </div>
          );
        }
        if (s.type === 'table') {
          const stored = data.tables?.[s.id] || [];
          const count = Math.max(s.rows || 1, stored.length);
          return (
            <div key={i} className="mt-3">
              <p className="mb-1 text-[9px] font-bold">{s.title}</p>
              <SmallTable section={s} rows={Array.from({ length: count }, (_, k) => stored[k] || {})} />
            </div>
          );
        }
        if (s.type === 'certify') {
          return (
            <div key={i} className="mt-3 space-y-2 text-[9px]">
              {s.blocks.map((b, k) => (
                <div key={k}>
                  <p className="font-bold">{b.title}</p>
                  {b.text ? <p>{b.text}</p> : null}
                  {b.lines?.length ? (
                    <p className="text-gray-700">{b.lines.map((l) => `${l}: ____________`).join('   ')}</p>
                  ) : null}
                  {b.stamp ? <div className="mt-1 h-10 w-32 border border-dashed border-gray-500" /> : null}
                </div>
              ))}
            </div>
          );
        }
        return null;
      })}

      <p className="mt-4 text-[8px] font-bold tracking-wider text-brand">SCHOOL APPROVALS</p>
      <div className="mt-1 grid grid-cols-5 gap-2 text-[8px] text-gray-600">
        {['SM1', 'SM2', 'SM3', 'SM4', 'Welfare'].map((r) => (
          <div key={r} className="border-t border-gray-800 pt-0.5">{r}</div>
        ))}
      </div>
    </div>
  );
}
