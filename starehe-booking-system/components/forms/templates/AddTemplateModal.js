'use client';

// components/forms/templates/AddTemplateModal.js
// "Add a template" from a picture of a paper form, in three steps:
//   1. Picture — take a photo or choose one
//   2. Header  — mark the printed header (drag a box or use the sliders),
//                straighten it; the system cleans it on this device
//                (shadows and paper tint removed, colours kept)
//   3. Details — name, form fields, table columns and sign-off lines,
//                with a live preview. "Read the form for me" can fill
//                these in when automatic reading is switched on.
// Only the cleaned header picture and the layout are uploaded.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { LuArrowDown, LuArrowUp, LuCamera, LuPlus, LuSparkles, LuTrash2, LuUpload } from 'react-icons/lu';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import notify from '@/lib/notify';
import TemplatePreview from '@/components/forms/templates/TemplatePreview';
import { headerPngBlob, loadImageFile, makeCleanHeader, photoJpegForReading } from '@/lib/cleanDocumentImage';
import { COLUMN_KINDS, SOURCE_LABELS, FIELD_SOURCES, normalizeCustomLayout } from '@/utils/masterListTemplates';

const STEPS = ['Picture', 'Header', 'Details'];
const FIELD_CHOICES = FIELD_SOURCES.filter((s) => s !== 'end_date').concat('end_date');

const START_CROP = { top: 0, bottom: 0.22, left: 0, right: 1, rotate: 0 };

const START_DETAILS = {
  name: '',
  headerLines: '',
  indexLabel: 'NO',
  tableTitle: '',
  fields: [
    { label: 'CLUB / SOCIETY', source: 'club_name' },
    { label: 'VENUE', source: 'venue' },
    { label: 'EVENT', source: 'function_name' },
    { label: 'NO. OF PARTICIPANTS', source: 'participants' },
    { label: 'FROM', source: 'function_date' },
    { label: 'TO', source: 'end_date' },
  ],
  columns: [
    { label: 'NAME', kind: 'student_name' },
    { label: 'ADM NO.', kind: 'admission_number' },
    { label: 'CLASS', kind: 'class' },
  ],
  signoff: '',
};

function Stepper({ step }) {
  return (
    <ol className="mb-4 flex items-center gap-2 text-xs">
      {STEPS.map((label, i) => (
        <li key={label} className="flex items-center gap-2">
          <span
            className={clsx(
              'flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold',
              i <= step ? 'bg-brand text-white' : 'bg-surface-muted text-ink-faint'
            )}
          >
            {i + 1}
          </span>
          <span className={i === step ? 'font-semibold text-ink' : 'text-ink-faint'}>{label}</span>
          {i < STEPS.length - 1 && <span className="h-px w-6 bg-border" />}
        </li>
      ))}
    </ol>
  );
}

function Slider({ label, value, min, max, step, onChange, format }) {
  return (
    <label className="block">
      <span className="flex justify-between text-xs text-ink-muted">
        <span>{label}</span>
        <span className="tabular-nums">{format ? format(value) : value}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-brand"
      />
    </label>
  );
}

const pct = (v) => `${Math.round(v * 100)}%`;

export default function AddTemplateModal({ open, onClose, onSaved, aiReader = false }) {
  const [step, setStep] = useState(0);
  const sourceRef = useRef(null); // full photo canvas
  const headerRef = useRef(null); // cleaned header canvas
  const [photoUrl, setPhotoUrl] = useState('');
  const [crop, setCrop] = useState(START_CROP);
  const [mode, setMode] = useState('colour');
  const [headerUrl, setHeaderUrl] = useState('');
  const [cleaning, setCleaning] = useState(false);
  const [useText, setUseText] = useState(false);
  const [details, setDetails] = useState(START_DETAILS);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const dragRef = useRef(null);
  const boxRef = useRef(null);

  // Fresh start each time the window opens
  useEffect(() => {
    if (!open) return;
    setStep(0);
    sourceRef.current = null;
    headerRef.current = null;
    setPhotoUrl('');
    setCrop(START_CROP);
    setMode('colour');
    setHeaderUrl('');
    setUseText(false);
    setDetails(START_DETAILS);
  }, [open]);

  async function choosePhoto(file) {
    if (!file) return;
    setLoadingPhoto(true);
    try {
      const canvas = await loadImageFile(file);
      sourceRef.current = canvas;
      setPhotoUrl(canvas.toDataURL('image/jpeg', 0.82));
      setCrop(START_CROP);
      setUseText(false);
      setStep(1);
    } catch {
      notify.warning("That picture couldn't be opened", 'Choose a JPG or PNG photo of the form.');
    } finally {
      setLoadingPhoto(false);
    }
  }

  // Re-clean the header shortly after the box or settings change
  useEffect(() => {
    if (step < 1 || !sourceRef.current || useText) return undefined;
    setCleaning(true);
    const timer = setTimeout(() => {
      try {
        const canvas = makeCleanHeader(sourceRef.current, crop, { mode });
        headerRef.current = canvas;
        setHeaderUrl(canvas.toDataURL('image/png'));
      } catch (err) {
        console.error(err);
      } finally {
        setCleaning(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [crop, mode, step, useText]);

  // Drag a box over the photo to mark the header
  const pointAt = useCallback((e) => {
    const r = boxRef.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  }, []);

  function onPointerDown(e) {
    if (!boxRef.current) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = pointAt(e);
  }
  function onPointerMove(e) {
    const start = dragRef.current;
    if (!start) return;
    const p = pointAt(e);
    if (Math.abs(p.x - start.x) < 0.02 && Math.abs(p.y - start.y) < 0.01) return;
    setCrop((c) => ({
      ...c,
      left: Math.min(start.x, p.x),
      right: Math.max(start.x, p.x),
      top: Math.min(start.y, p.y),
      bottom: Math.max(start.y, p.y),
    }));
  }
  function onPointerUp() {
    dragRef.current = null;
  }

  async function readForm() {
    if (!sourceRef.current) return;
    setReading(true);
    try {
      const jpeg = await photoJpegForReading(sourceRef.current, crop.rotate);
      const form = new FormData();
      form.append('image', jpeg, 'form.jpg');
      const res = await fetch('/api/master-list/templates/read', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't read the form");
        return;
      }
      const s = data.suggestion || {};
      setDetails((d) => ({
        ...d,
        name: s.name || d.name,
        headerLines: (s.headerLines || []).join('\n') || d.headerLines,
        indexLabel: s.indexLabel || d.indexLabel,
        tableTitle: s.tableTitle || '',
        fields: s.fields?.length ? s.fields : d.fields,
        columns: s.columns?.length ? s.columns : d.columns,
        signoff: (s.signoff || []).join('\n'),
      }));
      if (s.headerBottom) setCrop((c) => ({ ...c, top: 0, left: 0, right: 1, bottom: s.headerBottom }));
      notify.success('Form read', 'Check the header box and the details, then save.');
    } catch {
      notify.network();
    } finally {
      setReading(false);
    }
  }

  // ── Details editing ───────────────────────────────────────────────────
  const setList = (name, index, patch) =>
    setDetails((d) => ({ ...d, [name]: d[name].map((x, i) => (i === index ? { ...x, ...patch } : x)) }));
  const removeAt = (name, index) => setDetails((d) => ({ ...d, [name]: d[name].filter((_, i) => i !== index) }));
  const moveAt = (name, index, dir) =>
    setDetails((d) => {
      const list = [...d[name]];
      const j = index + dir;
      if (j < 0 || j >= list.length) return d;
      [list[index], list[j]] = [list[j], list[index]];
      return { ...d, [name]: list };
    });

  const payload = useMemo(
    () => ({
      name: details.name,
      headerLines: details.headerLines.split('\n'),
      indexLabel: details.indexLabel,
      tableTitle: details.tableTitle,
      fields: details.fields,
      columns: details.columns,
      signoff: details.signoff.split('\n'),
    }),
    [details]
  );

  const hasImage = !useText && !!headerUrl;
  const checked = useMemo(
    () => normalizeCustomLayout({ ...payload, name: payload.name || 'Preview' }, { hasImage }),
    [payload, hasImage]
  );

  async function save() {
    const result = normalizeCustomLayout(payload, { hasImage });
    if (result.error) {
      notify.warning('Almost there', result.error);
      return;
    }
    setSaving(true);
    try {
      const form = new FormData();
      form.append('layout', JSON.stringify(payload));
      if (hasImage && headerRef.current) form.append('image', await headerPngBlob(headerRef.current), 'header.png');
      const res = await fetch('/api/master-list/templates', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't save the template");
        return;
      }
      notify.success('Template added', `"${data.template.name}" is ready to use.`);
      onSaved?.(data.template);
    } catch (err) {
      if (err?.message === 'too-large') notify.warning('Header picture too large', 'Make the header box smaller and try again.');
      else notify.network();
    } finally {
      setSaving(false);
    }
  }

  // ── Footer buttons per step ──────────────────────────────────────────
  const footer = (
    <>
      {step > 0 && (
        <Button variant="secondary" onClick={() => setStep((s) => s - 1)} disabled={saving}>
          Back
        </Button>
      )}
      {step === 1 && (
        <Button onClick={() => setStep(2)} disabled={!useText && (!headerUrl || cleaning)}>
          Next: details
        </Button>
      )}
      {step === 2 && (
        <Button onClick={save} loading={saving}>
          Save template
        </Button>
      )}
      {step === 0 && (
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      )}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      size="xl"
      title="Add a template"
      description="Turn a picture of a paper form into a reusable master list template."
      footer={footer}
    >
      <Stepper step={step} />

      {step === 0 && (
        <div>
          <label
            className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed border-border bg-surface-panel px-6 py-10 text-center hover:border-brand/50"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              choosePhoto(e.dataTransfer.files?.[0]);
            }}
          >
            {loadingPhoto ? (
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-brand/30 border-t-brand" />
            ) : (
              <div className="flex gap-3 text-brand">
                <LuCamera className="h-7 w-7" />
                <LuUpload className="h-7 w-7" />
              </div>
            )}
            <span className="text-sm font-semibold text-ink">Take a photo or choose a picture of the form</span>
            <span className="max-w-md text-xs text-ink-faint">
              Lay the form flat in good light. A blank form works best — if it has students&apos; details on it, only
              the header you mark is kept; the rest of the picture never leaves this device.
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="sr-only"
              onChange={(e) => choosePhoto(e.target.files?.[0])}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setUseText(true);
              setStep(2);
            }}
            className="mt-3 text-xs font-semibold text-brand hover:underline"
          >
            No picture? Type the header text instead
          </button>
        </div>
      )}

      {step === 1 && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="mb-2 text-xs text-ink-muted">
              Drag a box around the printed header (school name, logos, address). Use the sliders to fine-tune.
            </p>
            <div className="overflow-hidden rounded-lg border border-border bg-surface-muted">
              <div
                ref={boxRef}
                className="relative cursor-crosshair touch-none select-none"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoUrl}
                  alt="Your form"
                  draggable={false}
                  className="block w-full"
                  style={{ transform: `rotate(${crop.rotate}deg)` }}
                />
                {/* shade outside the header box */}
                <div className="pointer-events-none absolute inset-x-0 top-0 bg-navy-950/45" style={{ height: pct(crop.top) }} />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-navy-950/45" style={{ height: pct(1 - crop.bottom) }} />
                <div
                  className="pointer-events-none absolute left-0 bg-navy-950/45"
                  style={{ top: pct(crop.top), height: pct(crop.bottom - crop.top), width: pct(crop.left) }}
                />
                <div
                  className="pointer-events-none absolute right-0 bg-navy-950/45"
                  style={{ top: pct(crop.top), height: pct(crop.bottom - crop.top), width: pct(1 - crop.right) }}
                />
                <div
                  className="pointer-events-none absolute border-2 border-ember"
                  style={{
                    top: pct(crop.top),
                    left: pct(crop.left),
                    width: pct(crop.right - crop.left),
                    height: pct(crop.bottom - crop.top),
                  }}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <Slider label="Top" value={crop.top} min={0} max={0.95} step={0.005} format={pct}
                onChange={(v) => setCrop((c) => ({ ...c, top: Math.min(v, c.bottom - 0.02) }))} />
              <Slider label="Bottom" value={crop.bottom} min={0.05} max={1} step={0.005} format={pct}
                onChange={(v) => setCrop((c) => ({ ...c, bottom: Math.max(v, c.top + 0.02) }))} />
              <Slider label="Left" value={crop.left} min={0} max={0.9} step={0.005} format={pct}
                onChange={(v) => setCrop((c) => ({ ...c, left: Math.min(v, c.right - 0.05) }))} />
              <Slider label="Right" value={crop.right} min={0.1} max={1} step={0.005} format={pct}
                onChange={(v) => setCrop((c) => ({ ...c, right: Math.max(v, c.left + 0.05) }))} />
            </div>
            <Slider label="Straighten" value={crop.rotate} min={-8} max={8} step={0.25}
              format={(v) => `${v > 0 ? '+' : ''}${v}°`} onChange={(v) => setCrop((c) => ({ ...c, rotate: v }))} />

            <div className="flex gap-2 text-xs">
              {[
                ['colour', 'Keep colours'],
                ['bw', 'Black & white'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={clsx(
                    'rounded-full border px-3 py-1 font-semibold',
                    mode === value ? 'border-brand bg-brand text-white' : 'border-border text-ink-muted hover:border-brand/40'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold text-ink-muted">Cleaned header</p>
              <div className="flex min-h-[90px] items-center justify-center rounded-lg border border-border bg-white p-2">
                {cleaning && !headerUrl ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand/30 border-t-brand" />
                ) : headerUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={headerUrl} alt="Cleaned header" className={clsx('max-h-44 w-full object-contain', cleaning && 'opacity-60')} />
                ) : null}
              </div>
            </div>

            {aiReader && (
              <Button variant="secondary" icon={LuSparkles} loading={reading} onClick={readForm} className="w-full">
                Read the form for me
              </Button>
            )}
            <button
              type="button"
              onClick={() => {
                setUseText(true);
                setStep(2);
              }}
              className="text-xs font-semibold text-brand hover:underline"
            >
              Picture not clear? Type the header text instead
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-5">
            <Input
              data-autofocus
              label="Template name"
              maxLength={60}
              placeholder="e.g. Drama festival entry form"
              value={details.name}
              onChange={(e) => setDetails((d) => ({ ...d, name: e.target.value }))}
            />

            {(useText || !headerUrl) && (
              <Textarea
                label="Header text (one line each)"
                rows={4}
                placeholder={"STAREHE BOYS' CENTRE AND SCHOOL\nP. O. BOX 30178-00100"}
                value={details.headerLines}
                onChange={(e) => setDetails((d) => ({ ...d, headerLines: e.target.value }))}
              />
            )}
            {!useText && headerUrl && (
              <button
                type="button"
                className="text-xs font-semibold text-brand hover:underline"
                onClick={() => setUseText(true)}
              >
                Use typed header text instead of the picture
              </button>
            )}
            {useText && sourceRef.current && (
              <button
                type="button"
                className="ml-3 text-xs font-semibold text-brand hover:underline"
                onClick={() => {
                  setUseText(false);
                  setStep(1);
                }}
              >
                Use the header picture
              </button>
            )}

            <div>
              <p className="label">Form fields (above the table)</p>
              <div className="space-y-2">
                {details.fields.map((f, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      aria-label="Field label"
                      className="input-field flex-1"
                      maxLength={40}
                      value={f.label}
                      onChange={(e) => setList('fields', i, { label: e.target.value })}
                    />
                    <select
                      aria-label="What it shows"
                      className="input-field w-44"
                      value={f.source}
                      onChange={(e) => setList('fields', i, { source: e.target.value })}
                    >
                      {FIELD_CHOICES.map((s) => (
                        <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                      ))}
                    </select>
                    <button type="button" aria-label="Remove field" onClick={() => removeAt('fields', i)}
                      className="rounded p-1.5 text-ink-faint hover:bg-surface-muted hover:text-ember">
                      <LuTrash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
              {details.fields.length < 14 && (
                <button
                  type="button"
                  onClick={() => setDetails((d) => ({ ...d, fields: [...d.fields, { label: '', source: 'input' }] }))}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                >
                  <LuPlus className="h-3.5 w-3.5" /> Add field
                </button>
              )}
            </div>

            <div>
              <p className="label">Table columns (left to right)</p>
              <div className="space-y-2">
                {details.columns.map((c, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      aria-label="Column heading"
                      className="input-field flex-1"
                      maxLength={40}
                      value={c.label}
                      onChange={(e) => setList('columns', i, { label: e.target.value })}
                    />
                    <select
                      aria-label="What it holds"
                      className="input-field w-40"
                      value={c.kind}
                      onChange={(e) => setList('columns', i, { kind: e.target.value })}
                    >
                      {Object.entries(COLUMN_KINDS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                    <div className="flex">
                      <button type="button" aria-label="Move left" onClick={() => moveAt('columns', i, -1)}
                        className="rounded p-1 text-ink-faint hover:bg-surface-muted hover:text-ink">
                        <LuArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" aria-label="Move right" onClick={() => moveAt('columns', i, 1)}
                        className="rounded p-1 text-ink-faint hover:bg-surface-muted hover:text-ink">
                        <LuArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button type="button" aria-label="Remove column" onClick={() => removeAt('columns', i)}
                      className="rounded p-1.5 text-ink-faint hover:bg-surface-muted hover:text-ember">
                      <LuTrash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
              {details.columns.length < 15 && (
                <button
                  type="button"
                  onClick={() => setDetails((d) => ({ ...d, columns: [...d.columns, { label: '', kind: 'other' }] }))}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                >
                  <LuPlus className="h-3.5 w-3.5" /> Add column
                </button>
              )}
              <p className="mt-1 text-xs text-ink-faint">You can still add, rename or remove columns on each master list.</p>
            </div>

            <div className="grid grid-cols-[6rem_1fr] gap-3">
              <Input label="Row number" maxLength={6} value={details.indexLabel}
                onChange={(e) => setDetails((d) => ({ ...d, indexLabel: e.target.value }))} />
              <Input label="Heading above the table (optional)" maxLength={120} value={details.tableTitle}
                onChange={(e) => setDetails((d) => ({ ...d, tableTitle: e.target.value }))} />
            </div>

            <Textarea
              label="Sign-off lines below the table (optional, one each)"
              rows={2}
              placeholder="Head of Department"
              value={details.signoff}
              onChange={(e) => setDetails((d) => ({ ...d, signoff: e.target.value }))}
            />

            {aiReader && sourceRef.current && (
              <Button variant="secondary" icon={LuSparkles} loading={reading} onClick={readForm}>
                Read the form for me
              </Button>
            )}
          </div>

          <div>
            <p className="label">Preview</p>
            <div className="overflow-hidden rounded-lg border border-border shadow-sm">
              {checked.layout ? (
                <TemplatePreview
                  layout={{ ...checked.layout, key: 'custom:preview' }}
                  imageUrl={hasImage ? headerUrl : null}
                  blankRows={5}
                />
              ) : (
                <p className="p-6 text-sm text-ink-muted">{checked.error}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
