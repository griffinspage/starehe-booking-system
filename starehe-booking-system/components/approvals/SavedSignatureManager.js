'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import notify from '@/lib/notify';
import {
  LuSignature,
  LuUpload,
  LuPenLine,
  LuTrash2,
  LuShieldCheck,
  LuImage,
  LuCircleCheck,
  LuInfo,
} from 'react-icons/lu';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import SignaturePad from '@/components/signature/SignaturePad';
import BrandLoader from '@/components/brand/BrandLoader';
import { prepareSignatureImage } from '@/utils/signatureImage';
import { formatDateTime } from '@/utils/time';

/** White "paper" with a baseline, so signatures preview as they'll print. */
function SignaturePaper({ src, alt, className }) {
  return (
    <div className={clsx('relative flex items-center justify-center rounded-lg border border-border bg-white px-6 py-6', className)}>
      <span className="pointer-events-none absolute inset-x-8 bottom-5 border-b border-dashed border-ink-faint/40" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="relative max-h-28 w-auto object-contain" />
    </div>
  );
}

export default function SavedSignatureManager() {
  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('upload');
  const [removeBg, setRemoveBg] = useState(true);
  const [sourceFile, setSourceFile] = useState(null);
  const [prepared, setPrepared] = useState(null); // { blob, previewUrl, coverage }
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);
  const padRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/approvals/signature', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setCurrent(data);
      setEditing(!data.hasSignature);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load your saved signature", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Free preview object URLs.
  useEffect(() => () => prepared?.previewUrl && URL.revokeObjectURL(prepared.previewUrl), [prepared]);

  async function process(file, bg = removeBg) {
    setProcessing(true);
    try {
      setPrepared(await prepareSignatureImage(file, { removeBackground: bg }));
    } catch (err) {
      setPrepared(null);
      notify.error("Couldn't use that image", err.message || 'Try a clearer photo of your signature.');
    } finally {
      setProcessing(false);
    }
  }

  function onFileChosen(file) {
    if (!file) return;
    setSourceFile(file);
    process(file);
  }

  async function applyDrawing() {
    if (padRef.current?.isEmpty() ?? true) {
      notify.warning('Nothing to save yet', 'Draw your signature in the box first.');
      return;
    }
    const blob = await padRef.current.getBlob();
    setSourceFile(null);
    await process(blob, false);
  }

  function resetDraft() {
    setPrepared(null);
    setSourceFile(null);
    padRef.current?.clear();
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function save() {
    if (!prepared) return;
    setSaving(true);
    try {
      const formData = new FormData();
      formData.append('file', prepared.blob, 'signature.png');
      const res = await fetch('/api/approvals/signature', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't save your signature");
        return;
      }
      setCurrent(data);
      setEditing(false);
      resetDraft();
      notify.success('Signature saved', 'You can now approve requests in one click.');
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    try {
      const res = await fetch('/api/approvals/signature', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't remove your signature");
        return;
      }
      setCurrent(data);
      setEditing(true);
      setConfirmRemove(false);
      notify.success('Signature removed', 'You will sign by hand until you save a new one.');
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <BrandLoader label="Loading your signature" />;

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-navy-100 bg-navy-50 text-navy-700">
            <LuSignature className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-navy-900">My Signature</h1>
            <p className="text-xs text-ink-muted">Save your signature once, then approve requests with a single click.</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {current?.hasSignature && !editing && (
            <Card>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <LuCircleCheck className="h-4 w-4 text-status-approved" /> Saved signature
                </p>
                {current.updatedAt && (
                  <p className="text-xs text-ink-faint">Last updated {formatDateTime(current.updatedAt)}</p>
                )}
              </div>
              {current.url ? (
                <SignaturePaper src={current.url} alt="Your saved signature" />
              ) : (
                <p className="text-sm text-ink-faint">Preview unavailable — refresh the page.</p>
              )}
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <Button variant="secondary" icon={LuUpload} onClick={() => setEditing(true)}>
                  Replace signature
                </Button>
                <Button variant="secondary" icon={LuTrash2} onClick={() => setConfirmRemove(true)}>
                  Remove
                </Button>
              </div>
            </Card>
          )}

          {editing && (
            <Card>
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-ink">
                  {current?.hasSignature ? 'Replace your signature' : 'Set up your signature'}
                </p>
                {current?.hasSignature && (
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

              <div role="tablist" className="mb-5 inline-flex rounded-lg border border-border bg-surface-muted p-1">
                {[
                  ['upload', LuUpload, 'Upload an image'],
                  ['draw', LuPenLine, 'Draw it'],
                ].map(([value, Icon, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={tab === value}
                    onClick={() => {
                      setTab(value);
                      resetDraft();
                    }}
                    className={clsx(
                      'inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors',
                      tab === value ? 'bg-white text-navy-700 shadow-sm' : 'text-ink-muted hover:text-ink'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </button>
                ))}
              </div>

              {!prepared && tab === 'upload' && (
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
                      <BrandLoader variant="inline" label="Preparing your signature" />
                    ) : (
                      <>
                        <LuImage className="h-8 w-8 text-ink-faint" />
                        <p className="mt-3 text-sm font-semibold text-ink">Click to choose, or drag a photo here</p>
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
              )}

              {!prepared && tab === 'draw' && (
                <div className="space-y-3">
                  <SignaturePad ref={padRef} />
                  <div className="flex justify-end">
                    <Button variant="secondary" loading={processing} onClick={applyDrawing}>
                      Use this drawing
                    </Button>
                  </div>
                </div>
              )}

              {prepared && (
                <div className="space-y-4">
                  <p className="label">Preview — this is how it will appear on documents</p>
                  <SignaturePaper src={prepared.previewUrl} alt="Signature preview" />

                  {tab === 'upload' && prepared.coverage > 0.85 && (
                    <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <LuInfo className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      The signature fills almost the whole photo — if you see smudges or shadows, retake the photo closer
                      to the signature on plain white paper.
                    </p>
                  )}

                  {tab === 'upload' && sourceFile && (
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
                      Save signature
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="mb-3 text-sm font-semibold text-ink">For the best result</p>
            <ul className="space-y-2 text-xs text-ink-muted">
              <li>• Sign on plain white paper with a dark (black or blue) pen.</li>
              <li>• Photograph it in good light, straight on, without shadows.</li>
              <li>• Crop close to the signature before uploading if you can.</li>
              <li>• Check the preview — the background should disappear.</li>
            </ul>
          </Card>
          <Card className="p-5">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
              <LuShieldCheck className="h-4 w-4 text-navy-600" /> Private and secure
            </p>
            <p className="text-xs leading-relaxed text-ink-muted">
              Your signature is stored privately and is only applied when you choose it while approving a request.
              Each approval keeps its own copy, so replacing or removing it later never changes documents you have already
              signed.
            </p>
          </Card>
        </div>
      </div>

      <Modal
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        size="sm"
        title="Remove saved signature?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmRemove(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={saving} onClick={remove}>
              Remove
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          You&apos;ll need to sign by hand until you save a new one. Documents you already signed are not affected.
        </p>
      </Modal>
    </div>
  );
}
