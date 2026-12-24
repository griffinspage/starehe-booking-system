'use client';

// The Kitchen Department's requisitions.
//   status="pending" — approved functions waiting for the kitchen to clear
//                      and sign (soonest first)
//   status="cleared" — signed off, with whether the signed copy reached the patron
//
// The kitchen sees what it needs to prepare food: students going, departure
// and return times, venue, resources, special notes and the patron's
// contact. Never the student list.

import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  LuChefHat,
  LuClipboardCheck,
  LuUsers,
  LuClock,
  LuMapPin,
  LuPhone,
  LuPrinter,
  LuPenLine,
  LuRefreshCw,
  LuStickyNote,
  LuOctagonPause,
  LuSearch,
  LuChevronDown,
  LuCheck,
  LuUtensils,
  LuDroplets,
  LuBus,
  LuInfo,
} from 'react-icons/lu';
import { peekCached, fetchCached, clearClientCache } from '@/lib/clientCache';
import notify from '@/lib/notify';
import { watchDocuments, retryDocuments } from '@/lib/documentsWatcher';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Textarea from '@/components/ui/Textarea';
import BrandLoader from '@/components/brand/BrandLoader';
import SignatureChooser from '@/components/approvals/SignatureChooser';
import StampButton from '@/components/approvals/StampButton';
import { formatDate, formatDateTime, formatTime12h, daysUntil, relativeDays } from '@/utils/time';

const PDF_STATES = {
  processing: { label: 'Sending to patron', tone: 'border-brand-100 bg-brand-50 text-brand' },
  ready: { label: 'Sent to patron', tone: 'border-brand-100 bg-brand-50 text-brand' },
  email_failed: { label: 'Email not delivered', tone: 'border-gold-200 bg-gold-50 text-clay', retry: 'Retry email' },
  failed: { label: 'Signed copy not sent', tone: 'border-ember-100 bg-ember-50 text-ember', retry: 'Retry' },
};

function DateTile({ date }) {
  const d = date ? new Date(`${date}T00:00:00`) : null;
  const valid = d && !Number.isNaN(d.getTime());
  return (
    <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-border bg-white">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-ember">
        {valid ? d.toLocaleDateString('en-GB', { month: 'short' }) : '—'}
      </span>
      <span className="font-display text-xl font-bold leading-none text-night">{valid ? d.getDate() : '?'}</span>
    </div>
  );
}

function Fact({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted">
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">{label}</p>
        <div className="text-sm text-ink">{children}</div>
      </div>
    </div>
  );
}

function NeedsChips({ needs }) {
  const chips = [
    needs.food && { label: 'Food', icon: LuUtensils, strong: true },
    needs.water && { label: 'Water', icon: LuDroplets, strong: true },
    needs.bus && { label: 'Bus', icon: LuBus },
    needs.projector && { label: 'Projector' },
    needs.computerLab && { label: 'Computer lab' },
    needs.soundSystem && { label: 'Sound system' },
    needs.microphone && { label: 'Microphone' },
    needs.other && { label: needs.other },
  ].filter(Boolean);

  if (chips.length === 0) return <span className="text-sm text-ink-faint">No resources requested</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <span
          key={c.label}
          className={clsx(
            'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
            c.strong ? 'border-gold-200 bg-gold-50 text-clay' : 'border-border bg-white text-ink-muted'
          )}
        >
          {c.icon && <c.icon className="h-3.5 w-3.5" />} {c.label}
        </span>
      ))}
    </div>
  );
}

function openRequisitionPdf(bookingId) {
  window.open(`/api/kitchen/requisition-pdf?bookingId=${encodeURIComponent(bookingId)}`, '_blank', 'noopener');
}

/** One pending requisition: details + the clear-and-sign panel. */
function PendingCard({ item, expanded, onToggle, saved, onCleared }) {
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [stamped, setStamped] = useState(false);
  const chooserRef = useRef(null);
  const days = daysUntil(item.functionDate);
  const urgent = days !== null && days <= 2;
  const panelId = `kitchen-panel-${item.orderId}`;

  async function clear() {
    const signature = await chooserRef.current?.getSignature();
    if (!signature) {
      notify.warning('Signature needed', 'Choose your saved signature or sign in the box to clear this requisition.');
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('orderId', item.orderId);
      formData.append('note', note.trim());
      formData.append('signatureSource', signature.source);
      if (signature.source === 'drawn') formData.append('signature', signature.blob, 'signature.png');
      if (stamped) formData.append('signatureStamp', '1');

      const res = await fetch('/api/kitchen/clear', { method: 'POST', body: formData });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't clear the requisition");
        if (res.status === 409) onCleared(item.orderId, { stale: true });
        return;
      }
      notify.success('Requisition cleared', `“${item.functionName}” is signed off by the kitchen.`);
      watchDocuments({ bookingId: item.bookingId, kind: 'kitchen', functionName: item.functionName });
      onCleared(item.orderId);
    } catch {
      notify.network();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className={clsx('overflow-hidden p-0 transition-shadow', expanded && 'shadow-card-hover')}>
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-4">
          <DateTile date={item.functionDate} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-display text-base font-semibold text-night">{item.functionName}</p>
              {item.suspension ? (
                <span className="badge-rejected">Suspended by Director</span>
              ) : (
                days !== null && (
                  <span
                    className={clsx(
                      'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                      urgent ? 'bg-ember-50 text-ember' : 'bg-surface-muted text-ink-muted'
                    )}
                  >
                    {relativeDays(item.functionDate)}
                  </span>
                )
              )}
            </div>
            <p className="mt-0.5 text-sm text-ink-muted">
              {item.clubName || 'Club'} · <span className="font-mono text-xs">{item.bookingNumber}</span>
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-3xl font-bold leading-none text-night">{item.studentsGoing}</p>
            <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">students going</p>
          </div>
        </div>

        {item.suspension && (
          <p className="mt-4 rounded-lg border border-ember-100 bg-ember-50 px-3 py-2 text-xs text-ember-800">
            <span className="font-semibold">On hold:</span> {item.suspension.reason}. Don&apos;t prepare anything until the
            Director lifts the suspension.
          </p>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Fact icon={LuClock} label="Departure → Return">
            {formatTime12h(item.departureTime)} → {formatTime12h(item.returnTime)}
          </Fact>
          <Fact icon={LuMapPin} label="Venue">
            {item.venue || '—'}
          </Fact>
          <Fact icon={LuUsers} label="Numbers">
            {item.studentsGoing} going
            {item.studentsListed !== item.studentsGoing && (
              <span className="text-ink-muted"> ({item.studentsListed - item.studentsGoing} not permitted)</span>
            )}
            {item.studentsEstimated != null && item.studentsEstimated !== item.studentsGoing && (
              <span className="block text-xs text-ink-muted">Patron estimated {item.studentsEstimated}</span>
            )}
          </Fact>
          <Fact icon={LuPhone} label="Patron in charge">
            {item.patronName || '—'}
            {item.patronPhone && (
              <a href={`tel:${item.patronPhone}`} className="block text-xs font-semibold text-navy-600 hover:underline">
                {item.patronPhone}
              </a>
            )}
          </Fact>
        </div>

        <div className="mt-5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Requested</p>
          <NeedsChips needs={item.needs} />
        </div>

        {(item.requirements || item.specialNotes || item.welfareNote) && (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {item.requirements && (
              <div className="rounded-lg border border-border bg-surface-panel px-3 py-2.5">
                <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                  <LuInfo className="h-3.5 w-3.5" /> Requirements
                </p>
                <p className="whitespace-pre-line text-sm text-ink">{item.requirements}</p>
              </div>
            )}
            {item.specialNotes && (
              <div className="rounded-lg border border-gold-200 bg-gold-50 px-3 py-2.5">
                <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-clay">
                  <LuStickyNote className="h-3.5 w-3.5" /> Special notes from the patron
                </p>
                <p className="whitespace-pre-line text-sm text-ink">{item.specialNotes}</p>
              </div>
            )}
            {item.welfareNote && (
              <div className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2.5">
                <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand">
                  <LuStickyNote className="h-3.5 w-3.5" /> Note from the Head of Student Welfare
                </p>
                <p className="whitespace-pre-line text-sm text-ink">{item.welfareNote}</p>
              </div>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-ink-faint">
            Approved by the Head of Student Welfare {item.welfareApprovedAt ? formatDateTime(item.welfareApprovedAt) : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={LuPrinter} className="sm:w-auto" onClick={() => openRequisitionPdf(item.bookingId)}>
              Requisition PDF
            </Button>
            <Button
              variant="gold"
              icon={expanded ? LuChevronDown : LuPenLine}
              className="sm:w-auto"
              disabled={Boolean(item.suspension)}
              onClick={onToggle}
              aria-expanded={expanded}
              aria-controls={panelId}
            >
              {expanded ? 'Hide' : 'Clear & sign'}
            </Button>
          </div>
        </div>
      </div>

      {expanded && !item.suspension && (
        <div id={panelId} className="animate-expand-in border-t border-border bg-surface-panel p-4 sm:p-5">
          <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-night">
            <LuClipboardCheck className="h-4 w-4 text-navy-600" /> Clear and sign the requisition
          </h3>
          <p className="mb-4 text-xs text-ink-muted">
            Your signature is added to the requisition form and the signed copy is sent to the patron.
          </p>
          <Textarea
            label="Note to the patron (optional)"
            placeholder="e.g. Packed lunches ready for collection at 7:30 AM from the main kitchen."
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
          />
          <div className="mt-4">
            <p className="label">Signature</p>
            <SignatureChooser ref={chooserRef} saved={saved} signatureHref="/kitchen/signature" />
            <div className="mt-3">
              <StampButton stamp={saved?.stamp} stamped={stamped} onChange={setStamped} stampHref="/kitchen/signature" />
            </div>
          </div>
          <div className="mt-5 flex justify-end">
            <Button variant="gold" icon={LuCheck} className="sm:w-auto" loading={submitting} onClick={clear}>
              Clear &amp; sign requisition
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function ClearedCard({ item, onChanged }) {
  const [busy, setBusy] = useState(false);
  const state = PDF_STATES[item.pdfStatus];

  async function retry() {
    setBusy(true);
    await retryDocuments({ bookingId: item.bookingId, kind: 'kitchen', functionName: item.functionName, onSettled: onChanged });
    setBusy(false);
    onChanged();
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <DateTile date={item.functionDate} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-night">{item.functionName}</p>
            <p className="text-xs text-ink-muted">
              {item.clubName || 'Club'} · {item.studentsGoing} students · {formatTime12h(item.departureTime)} →{' '}
              {formatTime12h(item.returnTime)}
            </p>
            <p className="mt-1 text-xs text-ink-faint">
              Cleared {formatDateTime(item.clearedAt)}
              {item.clearedBy ? ` by ${item.clearedBy}` : ''}
            </p>
            {item.kitchenNote && <p className="mt-1 text-xs italic text-ink-muted">&ldquo;{item.kitchenNote}&rdquo;</p>}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          {state && (
            <span
              title={item.pdfError || undefined}
              className={clsx('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold', state.tone)}
            >
              {state.label}
            </span>
          )}
          {state?.retry && (
            <button
              type="button"
              onClick={retry}
              disabled={busy}
              className="inline-flex items-center gap-1 text-xs font-semibold text-navy-600 hover:underline disabled:opacity-50"
            >
              <LuRefreshCw className={clsx('h-3.5 w-3.5', busy && 'animate-spin')} /> {state.retry}
            </button>
          )}
          <button
            type="button"
            onClick={() => openRequisitionPdf(item.bookingId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-night"
          >
            <LuPrinter className="h-3.5 w-3.5" /> Signed requisition
          </button>
        </div>
      </div>
      {item.pdfError && item.pdfStatus !== 'ready' && <p className="mt-3 text-xs text-ink-muted">{item.pdfError}</p>}
    </Card>
  );
}

export default function KitchenOrders({ status }) {
  const url = `/api/kitchen/orders?status=${status}`;
  const initial = peekCached(url);
  const [items, setItems] = useState(initial?.items || []);
  const [setupNeeded, setSetupNeeded] = useState(initial?.setupNeeded || null);
  const [loading, setLoading] = useState(!initial);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState(null);

  const load = useCallback(
    async ({ fresh = false } = {}) => {
      if (fresh) clearClientCache(url);
      try {
        const { res, data } = await fetchCached(url);
        if (!res.ok) {
          notify.fromResponse(data, "Couldn't load the requisitions");
          return;
        }
        setItems(data.items || []);
        setSetupNeeded(data.setupNeeded || null);
      } catch {
        notify.network();
      } finally {
        setLoading(false);
      }
    },
    [url]
  );

  useEffect(() => {
    load();
  }, [load]);

  // Saved signature for one-click signing (pending page only).
  useEffect(() => {
    if (status !== 'pending') return;
    Promise.all([
      fetch('/api/approvals/signature', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/approvals/stamp', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([signature, stamp]) => signature && setSaved({ ...signature, stamp }))
      .catch(() => {});
  }, [status]);

  // Cleared page: refresh quietly while any signed copy is still being sent.
  const sending = status === 'cleared' && items.some((i) => i.pdfStatus === 'processing');
  useEffect(() => {
    if (!sending) return undefined;
    let rounds = 0;
    const timer = setInterval(() => {
      rounds += 1;
      if (rounds > 30) clearInterval(timer);
      load({ fresh: true });
    }, 4000);
    return () => clearInterval(timer);
  }, [sending, load]);

  async function refresh() {
    setRefreshing(true);
    await load({ fresh: true });
    setRefreshing(false);
  }

  function handleCleared(orderId, { stale = false } = {}) {
    setItems((prev) => prev.filter((i) => i.orderId !== orderId));
    setExpandedId(null);
    clearClientCache('/api/kitchen');
    window.dispatchEvent(new Event('kitchen:changed'));
    if (stale) load({ fresh: true });
  }

  const q = query.trim().toLowerCase();
  const shown = q
    ? items.filter((i) =>
        [i.functionName, i.clubName, i.bookingNumber, i.venue, i.patronName].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
      )
    : items;

  const isPending = status === 'pending';
  const thisWeek = isPending ? items.filter((i) => {
    const d = daysUntil(i.functionDate);
    return d !== null && d >= 0 && d <= 7;
  }).length : 0;
  const studentsThisWeek = isPending
    ? items.reduce((sum, i) => {
        const d = daysUntil(i.functionDate);
        return d !== null && d >= 0 && d <= 7 ? sum + (i.studentsGoing || 0) : sum;
      }, 0)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Kitchen Department</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-night">{isPending ? 'Requisitions to clear' : 'Cleared requisitions'}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {isPending
              ? 'Approved by the Head of Student Welfare. Prepare what each function needs, then clear and sign.'
              : 'Requisitions you have signed off, and whether the signed copy reached the patron.'}
          </p>
        </div>
        <Button variant="secondary" icon={LuRefreshCw} className="sm:w-auto" loading={refreshing} onClick={refresh}>
          Refresh
        </Button>
      </div>

      {setupNeeded && (
        <Card className="border-gold-200 bg-gold-50 p-4 text-sm text-clay">{setupNeeded}</Card>
      )}

      {isPending && !loading && !setupNeeded && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['Waiting to clear', items.length, LuChefHat],
            ['Functions in the next 7 days', thisWeek, LuClock],
            ['Students to feed this week', studentsThisWeek, LuUsers],
          ].map(([label, value, Icon]) => (
            <Card key={label} className="flex items-center gap-3 p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted text-night">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <p className="font-display text-2xl font-bold leading-none text-night">{value}</p>
                <p className="mt-1 text-xs text-ink-muted">{label}</p>
              </div>
            </Card>
          ))}
        </div>
      )}

      {items.length > 3 && (
        <div className="relative">
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search function, club, booking number or venue"
            className="input-field pl-9"
          />
        </div>
      )}

      {loading ? (
        <BrandLoader variant="inline" label="Loading requisitions" />
      ) : shown.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-10 text-center">
          <LuClipboardCheck className="h-8 w-8 text-ink-faint" />
          <p className="text-sm font-semibold text-night">
            {q ? 'Nothing matches your search' : isPending ? 'All clear' : 'Nothing cleared yet'}
          </p>
          <p className="text-xs text-ink-muted">
            {q
              ? 'Try another name or booking number.'
              : isPending
                ? 'New requisitions appear here as soon as the Head of Student Welfare approves a function.'
                : 'Requisitions you clear and sign will be listed here.'}
          </p>
        </Card>
      ) : isPending ? (
        <div className="space-y-4">
          {shown.map((item) => (
            <PendingCard
              key={item.orderId}
              item={item}
              saved={saved}
              expanded={expandedId === item.orderId}
              onToggle={() => setExpandedId((id) => (id === item.orderId ? null : item.orderId))}
              onCleared={handleCleared}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((item) => (
            <ClearedCard key={item.orderId} item={item} onChanged={() => load({ fresh: true })} />
          ))}
        </div>
      )}

      {isPending && !loading && items.length > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-ink-faint">
          <LuOctagonPause className="h-3.5 w-3.5" /> Functions suspended by the Director stay on hold here until the suspension is lifted.
        </p>
      )}
    </div>
  );
}
