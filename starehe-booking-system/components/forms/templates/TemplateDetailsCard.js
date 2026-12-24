'use client';

// components/forms/templates/TemplateDetailsCard.js
// The extra details a form template asks for (e.g. Region, County, the
// teachers in charge, buses). Core details (club, venue, date…) are typed
// once in the main details card and filled into the form automatically.

import { LuFileText, LuPlus } from 'react-icons/lu';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { MAX_FIELD_VALUE, MAX_TABLE_ROWS, inputFields, tableSections } from '@/utils/masterListTemplates';

export default function TemplateDetailsCard({ layout, data, onChange }) {
  const fields = inputFields(layout);
  const tables = tableSections(layout);
  if (!fields.length && !tables.length) return null;

  const setField = (key, value) => onChange({ ...data, fields: { ...data.fields, [key]: value } });

  const setCell = (tableId, rowIndex, colKey, value) => {
    const rows = (data.tables?.[tableId] || []).map((r, i) => (i === rowIndex ? { ...r, [colKey]: value } : r));
    onChange({ ...data, tables: { ...data.tables, [tableId]: rows } });
  };

  const addRow = (tableId) => {
    const rows = data.tables?.[tableId] || [];
    if (rows.length >= MAX_TABLE_ROWS) return;
    onChange({ ...data, tables: { ...data.tables, [tableId]: [...rows, {}] } });
  };

  return (
    <Card className="mb-5">
      <div className="mb-4 flex items-center gap-2">
        <LuFileText className="h-4 w-4 text-navy-600" />
        <div>
          <p className="text-sm font-semibold text-ink">{layout.name} details</p>
          <p className="text-xs text-ink-faint">Printed on the form. Club, venue, dates and the teacher in charge come from the details above.</p>
        </div>
      </div>

      {fields.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {fields.map((f) => (
            <Input
              key={f.key}
              label={f.label}
              type={f.source === 'end_date' ? 'date' : 'text'}
              maxLength={MAX_FIELD_VALUE}
              value={data.fields?.[f.key] || ''}
              onChange={(e) => setField(f.key, e.target.value)}
            />
          ))}
        </div>
      )}

      {tables.map((t) => {
        const rows = data.tables?.[t.id] || [];
        return (
          <div key={t.id} className="mt-6">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t.title}</p>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="bg-surface-muted text-left text-xs text-ink-muted">
                  <tr>
                    <th className="w-10 px-2 py-2 font-semibold">{t.indexLabel || '#'}</th>
                    {t.columns.map((c) => (
                      <th key={c.key} className="px-2 py-2 font-semibold">{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="px-2 py-1 text-xs text-ink-faint">{i + 1}</td>
                      {t.columns.map((c) => (
                        <td key={c.key} className="px-1 py-1">
                          <input
                            aria-label={`${c.label} ${i + 1}`}
                            className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm outline-none focus:border-brand/40 focus:bg-white"
                            maxLength={MAX_FIELD_VALUE}
                            value={r?.[c.key] || ''}
                            onChange={(e) => setCell(t.id, i, c.key, e.target.value)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length < MAX_TABLE_ROWS && (
              <button
                type="button"
                onClick={() => addRow(t.id)}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                <LuPlus className="h-3.5 w-3.5" /> Add row
              </button>
            )}
          </div>
        );
      })}
    </Card>
  );
}
