'use client';

// components/forms/templates/TemplatePicker.js
// Choose how the master list looks when printed. Shows a small preview of
// each template, the patron's own templates, and "Add a template".

import clsx from 'clsx';
import { LuCheck, LuEye, LuImagePlus, LuTrash2 } from 'react-icons/lu';
import TemplatePreview from '@/components/forms/templates/TemplatePreview';

const SCALE = 0.34;

function Thumb({ layout, imageUrl }) {
  return (
    <div className="relative h-32 overflow-hidden rounded-md border border-border bg-white">
      <div
        className="pointer-events-none absolute left-0 top-0 origin-top-left"
        style={{ width: `${100 / SCALE}%`, transform: `scale(${SCALE})` }}
        aria-hidden="true"
      >
        <TemplatePreview layout={layout} imageUrl={imageUrl} blankRows={3} />
      </div>
    </div>
  );
}

export default function TemplatePicker({ options, selectedKey, onSelect, onAdd, onRemove, onPreview, canAdd = true }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {options.map((o) => {
        const selected = o.key === selectedKey;
        return (
          <div
            key={o.key}
            className={clsx(
              'group relative rounded-card border bg-white p-2.5 transition',
              selected ? 'border-brand ring-2 ring-brand/30' : 'border-border hover:border-brand/40'
            )}
          >
            <button type="button" onClick={() => onSelect(o.key)} className="block w-full text-left" aria-pressed={selected}>
              <Thumb layout={o.layout} imageUrl={o.imageUrl} />
              <div className="mt-2 flex items-start gap-2">
                <span
                  className={clsx(
                    'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                    selected ? 'border-brand bg-brand text-white' : 'border-border'
                  )}
                >
                  {selected && <LuCheck className="h-3 w-3" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">{o.name}</span>
                  <span className="line-clamp-2 block text-xs text-ink-faint">{o.description}</span>
                </span>
              </div>
            </button>
            <div className="mt-2 flex items-center gap-3 pl-6">
              {selected && (
                <button
                  type="button"
                  onClick={onPreview}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                >
                  <LuEye className="h-3.5 w-3.5" /> Preview
                </button>
              )}
              {o.custom && onRemove && (
                <button
                  type="button"
                  onClick={() => onRemove(o)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-faint hover:text-ember"
                >
                  <LuTrash2 className="h-3.5 w-3.5" /> Remove
                </button>
              )}
            </div>
          </div>
        );
      })}

      {canAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="flex min-h-[11rem] flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-border bg-surface-panel p-4 text-center transition hover:border-brand/50 hover:bg-brand-light"
        >
          <LuImagePlus className="h-6 w-6 text-brand" />
          <span className="text-sm font-semibold text-ink">Add a template</span>
          <span className="text-xs text-ink-faint">Take or upload a picture of a paper form</span>
        </button>
      )}
    </div>
  );
}
