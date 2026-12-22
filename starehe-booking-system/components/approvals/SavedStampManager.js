'use client';

// "My Stamp" — save an office stamp once, then stamp documents with one
// click while signing. Shown under My Signature for approvers and the
// Kitchen Department. Each signed document keeps its own copy of the stamp.

import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import notify from '@/lib/notify';
import { LuStamp, LuUpload, LuTrash2, LuImage, LuCircleCheck, LuInfo } from 'react-icons/lu';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import BrandLoader from '@/components/brand/BrandLoader';
import { confirmAction } from '@/lib/confirm';
import { prepareStampImage } from '@/utils/signatureImage';
import { formatDateTime } from '@/utils/time';

/** White paper with a faint signature line, so the stamp previews as it will print. */
function StampPaper({ src, alt }) {
  return (
    <div className="relative flex h-44 items-center justify-center rounded-lg border border-border bg-white">
      <span className="pointer-events-none absolute inset-x-10 bottom-10 border-b border-dashed border-ink-faint/40" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="relative max-h-36 w-auto object-contain" />
    </div>
  );
}

export default function SavedStampManager() {
  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [removeBg, setRemoveBg] = useState(true);
  const [sourceFile, setSourceFile] = useState(null);
  const [prepared, setPrepared] = useState(null); // { blob, previewUrl }
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/approvals/stamp', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setCurrent(data);
      setEditing(!data.hasStamp);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load your saved stamp", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => () => prepared?.previewUrl && URL.revokeObjectURL(prepared.previewUrl), [prepared]);

  async function process(file, bg = removeBg) {
    setProcessing(true);
    try {
      setPrepared(await prepareStampImage(file, { removeBackground: bg }));
    } catch (err) {
      setPrepared(null);
      notify.error("Couldn't use that image", err.message || 'Try a clearer photo of your stamp.');
    } finally {
      setProcessing(false);
    }
  }

  function onFileChosen(file) {
    if (!file) return;
    setSourceFile(file);
    process(file);
  }

  function resetDraft() {
    setPrepared(null);
    setSourceFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function save() {
    if (!prepared) return;
    setSaving(true);
    try {
      const formData = new FormData();
      formData.append('file', prepared.blob, 'stamp.png');
      const res = await fetch('/api/approvals/stamp', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't save your stamp");
        return;
      }
      setCurrent(data);
      setEditing(false);
      resetDraft();
      notify.success('Stamp saved', 'Use the Stamp button when signing to add it in one click.');
    } catch {
      notify.network();
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    const ok = await confirmAction({
      title: 'Remove saved stamp?',
      message: "You won't be able to stamp documents until you save a new one. Documents you already stamped are not affected.",
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const res = await fetch('/api/approvals/stamp', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't remove your stamp");
        return;
      }
      setCurrent(data);
      setEditing(true);
      notify.success('Stamp removed');
    } catch {
      notify.network();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-navy-100 bg-navy-50 text-navy-700">
          <LuStamp className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold text-navy-900">My Stamp</h2>
          <p className="text-xs text-ink-muted">Save your office stamp once, then stamp documents with one click while signing.</p>
        </div>
      </div>

      {loading ? (
        <BrandLoader variant="inline" label="Loading your stamp" />
      ) : current?.setupNeeded ? (
        <Card className="border-gold-200 bg-gold-50 p-4 text-sm text-clay">{current.setupNeeded}</Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            {current?.hasStamp && !editing && (
              <Card>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <LuCircleCheck className="h-4 w-4 text-status-approved" /> Saved stamp
                  </p>
                  {current.updatedAt && <p className="text-xs text-ink-faint">Last updated {formatDateTime(current.updatedAt)}</p>}
                </div>
                {current.url ? (
                  <StampPaper src={current.url} alt="Your saved stamp" />
                ) : (
                  <p className="text-sm text-ink-faint">Preview unavailable — refresh the page.</p>
                )}
                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <Button variant="secondary" icon={LuUpload} onClick={() => setEditing(true)}>
                    Replace stamp
                  </Button>
                  <Button variant="secondary" icon={LuTrash2} loading={saving} onClick={remove}>
                    Remove
                  </Button>
                </div>
              </Card>
            )}

            {editing && (
              <Card>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-ink">{current?.hasStamp ? 'Replace your stamp' : 'Set up your stamp'}</p>
                  {current?.hasStamp && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(false);
                        resetDraft();
                      }}
                      className="text-xs font-medium text-ink-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {!prepared ? (
                  <>
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                      }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(false);
                        onFileChosen(e.dataTransfer.files?.[0]);
                      }}
                      className={clsx(
                        'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
                        dragOver ? 'border-navy-400 bg-navy-50' : 'border-border hover:border-navy-300 hover:bg-surface-muted'
                      )}
                    >
                      {processing ? (
                        <BrandLoader variant="inline" label="Preparing your stamp" />
                      ) : (
                        <>
                          <LuImage className="h-8 w-8 text-ink-faint" />
                          <p className="mt-3 text-sm font-semibold text-ink">Click to choose, or drag a photo of your stamp here</p>
                          <p className="mt-1 text-xs text-ink-faint">PNG, JPG or WebP · up to 8 MB</p>
                        </>
                      )}
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => onFileChosen(e.target.files?.[0])}
                      />
                    </label>
                    <label className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
                      <input
                        type="checkbox"
                        checked={removeBg}
                        onChange={(e) => setRemoveBg(e.target.checked)}
                        className="h-4 w-4 rounded border-border text-navy-600"
                      />
                      Remove the paper background (recommended for photos)
                    </label>
                  </>
                ) : (
                  <div className="space-y-4">
                    <p className="label">Preview — this is how it will appear on documents</p>
                    <StampPaper src={prepared.previewUrl} alt="Stamp preview" />
                    {sourceFile && (
                      <label className="flex items-center gap-2 text-xs text-ink-muted">
                        <input
                          type="checkbox"
                          checked={removeBg}
                          onChange={(e) => {
                            setRemoveBg(e.target.checked);
                            process(sourceFile, e.target.checked);
                          }}
                          className="h-4 w-4 rounded border-border text-navy-600"
                        />
                        Remove the paper background
                      </label>
                    )}
                    <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                      <Button variant="secondary" onClick={resetDraft} disabled={saving}>
                        Start over
                      </Button>
                      <Button variant="gold" icon={LuCircleCheck} loading={saving} onClick={save}>
                        Save stamp
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            )}
          </div>

          <Card className="h-fit p-5">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
              <LuInfo className="h-4 w-4 text-navy-600" /> For a clean stamp
            </p>
            <ul className="space-y-2 text-xs text-ink-muted">
              <li>• Stamp firmly on plain white paper with fresh ink.</li>
              <li>• Photograph it straight on, in good light, without shadows.</li>
              <li>• Crop close to the stamp if you can.</li>
              <li>• A digital stamp (PNG with a transparent background) works too — untick background removal.</li>
            </ul>
          </Card>
        </div>
      )}
    </section>
  );
}
