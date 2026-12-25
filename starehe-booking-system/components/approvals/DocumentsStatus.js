'use client';

// Where a fully approved booking's signed documents stand, for the Head of
// Student Welfare: sending / sent / email failed / not sent (with Retry),
// plus the Kitchen Department's progress.

import { useState } from 'react';
import clsx from 'clsx';
import { LuLoaderCircle, LuMailCheck, LuMailX, LuTriangleAlert, LuRotateCw, LuChefHat } from 'react-icons/lu';
import { retryDocuments } from '@/lib/documentsWatcher';
import { formatDate } from '@/utils/time';

const STATES = {
  processing: { label: 'Sending documents', icon: LuLoaderCircle, tone: 'border-brand-100 bg-brand-50 text-brand', spin: true },
  ready: { label: 'Documents sent', icon: LuMailCheck, tone: 'border-brand-100 bg-brand-50 text-brand' },
  email_failed: { label: 'Email not delivered', icon: LuMailX, tone: 'border-gold-200 bg-gold-50 text-clay', retry: 'Retry email' },
  failed: { label: 'Documents not sent', icon: LuTriangleAlert, tone: 'border-ember-100 bg-ember-50 text-ember', retry: 'Retry' },
};

export default function DocumentsStatus({ bookingId, functionName, documents, onChanged, compact = false }) {
  const [busy, setBusy] = useState(false);
  if (!documents) return null;

  const state = STATES[documents.status];
  const Icon = state?.icon;

  async function retry() {
    setBusy(true);
    await retryDocuments({ bookingId, kind: 'approved', functionName, onSettled: onChanged });
    setBusy(false);
    onChanged?.();
  }

  return (
    <div className={clsx('flex flex-col gap-1.5', compact ? 'items-start' : 'items-start')}>
      {state && (
        <span
          title={documents.error || undefined}
          className={clsx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold', state.tone)}
        >
          <Icon className={clsx('h-3.5 w-3.5', state.spin && 'animate-spin')} /> {state.label}
        </span>
      )}
      {documents.error && documents.status !== 'ready' && !compact && (
        <p className="max-w-xs text-[11px] leading-snug text-ink-muted">{documents.error}</p>
      )}
      {state?.retry && (
        <button
          type="button"
          onClick={retry}
          disabled={busy}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-600 hover:underline disabled:opacity-50"
        >
          <LuRotateCw className={clsx('h-3 w-3', busy && 'animate-spin')} /> {state.retry}
        </button>
      )}
      {documents.awaitingRoles?.length > 0 && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-200 bg-gold-50 px-2.5 py-0.5 text-[11px] font-semibold text-clay">
          <LuLoaderCircle className="h-3.5 w-3.5" /> Waiting for the {documents.awaitingRoles.join(' and the ')}
        </span>
      )}
      {documents.kitchen && (
        <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
          <LuChefHat className="h-3.5 w-3.5" />
          {documents.kitchen === 'cleared'
            ? `Kitchen cleared${documents.kitchenClearedAt ? ` ${formatDate(documents.kitchenClearedAt)}` : ''}`
            : 'Awaiting kitchen'}
        </span>
      )}
    </div>
  );
}
