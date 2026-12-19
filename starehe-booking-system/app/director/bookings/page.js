'use client';

import { peekCached, fetchCached, clearClientCache } from '@/lib/clientCache';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import notify from '@/lib/notify';
import { LuChevronDown, LuSearch, LuRefreshCw, LuOctagonPause, LuPlay, LuBan } from 'react-icons/lu';
import Button from '@/components/ui/Button';
import StatusBadge from '@/components/ui/StatusBadge';
import BrandLoader from '@/components/brand/BrandLoader';
import BookingDetails from '@/components/approvals/BookingDetails';
import StageProgress from '@/components/approvals/StageProgress';
import NoteModal from '@/components/director/NoteModal';
import { formatDate, formatDateTime, relativeDays, daysUntil } from '@/utils/time';

const VIEWS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'in_approval', label: 'In approval', test: (b) => !b.suspension && b.stage.key === 'in_approval' },
  { key: 'draft', label: 'Being prepared', test: (b) => !b.suspension && b.stage.key === 'draft' },
  { key: 'approved', label: 'Approved', test: (b) => !b.suspension && ['approved', 'completed'].includes(b.status) },
  { key: 'suspended', label: 'Suspended', test: (b) => Boolean(b.suspension) },
  { key: 'rejected', label: 'Rejected', test: (b) => ['rejected', 'cancelled'].includes(b.status) },
];

const SORTS = {
  newest: { label: 'Newest booked', fn: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) },
  soonest: { label: 'Soonest function', fn: (a, b) => String(a.functionDate || '9999').localeCompare(String(b.functionDate || '9999')) },
};

function BookingRow({ booking, expanded, onToggle, details, onSuspend, onLift }) {
  const b = booking;
  const days = daysUntil(b.functionDate);
  const canSuspend = !b.suspension && ['pending', 'approved'].includes(b.status);

  return (
    <div className={clsx('rounded-card border bg-white transition-colors', b.suspension ? 'border-ember-200' : 'border-border', expanded && 'shadow-card-hover')}>
      <button onClick={onToggle} className="flex w-full flex-col gap-3 p-4 text-left sm:flex-row sm:items-center" aria-expanded={expanded}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold text-night">{b.clubName}</p>
            {b.clubSuspended && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gold-50 px-2 py-0.5 text-[10px] font-semibold text-gold-700">
                <LuBan className="h-3 w-3" /> Club suspended
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-ink-muted">
            {b.functionName} · <span className="font-mono">{b.bookingNumber}</span>
          </p>
          <p className="mt-1.5 text-xs text-ink-faint">
            Function{' '}
            <span className={clsx('font-medium', days !== null && days >= 0 && days <= 3 ? 'text-ember' : 'text-ink')}>
              {formatDate(b.functionDate)}
            </span>
            {days !== null && days >= 0 && ` (${relativeDays(b.functionDate)})`} · booked {formatDate(b.createdAt)}
          </p>
        </div>

        <div className="flex flex-col gap-1.5 sm:w-56 sm:items-end">
          <StageProgress chain={b.chain} compact />
          <p className={clsx('text-xs', b.suspension ? 'font-semibold text-ember' : 'text-ink-muted')}>
            {b.suspension ? 'Suspended by Director' : b.stage.label}
          </p>
        </div>

        <div className="flex items-center gap-3 sm:w-40 sm:justify-end">
          {b.suspension ? <span className="badge-rejected">Suspended</span> : <StatusBadge status={b.status} />}
          <LuChevronDown className={clsx('h-4 w-4 shrink-0 text-ink-faint transition-transform', expanded && 'rotate-180')} />
        </div>
      </button>

      {expanded && (
        <div className="animate-expand-in border-t border-border-subtle bg-surface-panel p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white px-4 py-3">
            <p className="text-xs text-ink-muted">
              {b.suspension
                ? `Suspended ${formatDateTime(b.suspension.suspendedAt)}. Approvers can see it but cannot sign until you lift it.`
                : canSuspend
                  ? 'Suspending pauses this booking for every approver immediately and notifies them and the patron.'
                  : `This booking is ${b.status}; it can no longer be suspended.`}
            </p>
            {b.suspension ? (
              <Button variant="secondary" icon={LuPlay} onClick={() => onLift(b)}>
                Lift suspension
              </Button>
            ) : (
              canSuspend && (
                <Button variant="danger" icon={LuOctagonPause} onClick={() => onSuspend(b)}>
                  Suspend booking
                </Button>
              )
            )}
          </div>

          {!details || details.status === 'loading' ? (
            <BrandLoader variant="inline" label="Loading booking details" />
          ) : details.status === 'error' ? (
            <p className="py-6 text-center text-sm text-ink-muted">Could not load the details. Collapse and try again.</p>
          ) : (
            <BookingDetails data={details.data} />
          )}
        </div>
      )}
    </div>
  );
}

function DirectorBookings() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = VIEWS.some((v) => v.key === searchParams.get('view')) ? searchParams.get('view') : 'all';

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('newest');
  const [expandedId, setExpandedId] = useState(null);
  const [details, setDetails] = useState({});
  const [modal, setModal] = useState(null); // { type: 'suspend'|'lift', booking }

  const load = useCallback(async ({ quiet = false } = {}) => {
    const cached = quiet ? null : peekCached('/api/director/bookings');
    if (cached) {
      setBookings(cached.bookings || []);
      setLoading(false);
    }
    if (quiet) setRefreshing(true);
    try {
      const { res, data } = await fetchCached('/api/director/bookings');
      if (!res.ok) throw new Error(data.error);
      setBookings(data.bookings || []);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load bookings", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function loadDetails(bookingId) {
    setDetails((d) => ({ ...d, [bookingId]: { status: 'loading' } }));
    try {
      const res = await fetch(`/api/approvals/review?bookingId=${encodeURIComponent(bookingId)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDetails((d) => ({ ...d, [bookingId]: { status: 'ready', data } }));
    } catch (err) {
      console.error(err);
      setDetails((d) => ({ ...d, [bookingId]: { status: 'error' } }));
    }
  }

  function toggle(b) {
    if (expandedId === b.bookingId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(b.bookingId);
    if (!details[b.bookingId] || details[b.bookingId].status === 'error') loadDetails(b.bookingId);
  }

  function setView(key) {
    const params = new URLSearchParams(searchParams.toString());
    if (key === 'all') params.delete('view');
    else params.set('view', key);
    router.replace(`${pathname}${params.toString() ? `?${params}` : ''}`, { scroll: false });
  }

  async function submitSuspension(action, booking, text) {
    try {
      const res = await fetch('/api/director/bookings/suspension', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: booking.bookingId, action, reason: text, note: text || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't update the booking");
        return false;
      }
      if (action === 'suspend') {
        notify.success('Booking suspended', 'Every approver and the patron have been notified. No one can sign it until you lift the suspension.');
      } else {
        notify.success('Suspension lifted', 'The booking continues from where it stopped, and everyone has been notified.');
      }
      clearClientCache('/api/director');
      await load({ quiet: true });
      loadDetails(booking.bookingId);
      return true;
    } catch (err) {
      console.error(err);
      notify.network();
      return false;
    }
  }

  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.key, bookings.filter(v.test).length])), [bookings]);

  const visible = useMemo(() => {
    const test = VIEWS.find((v) => v.key === view).test;
    const q = query.trim().toLowerCase();
    return bookings
      .filter(test)
      .filter(
        (b) =>
          !q ||
          [b.clubName, b.functionName, b.bookingNumber, b.venue, b.patronName].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
      )
      .sort(SORTS[sort].fn);
  }, [bookings, view, query, sort]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-clay">Director</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-night">All bookings</h1>
          <p className="mt-1 text-sm text-ink-muted">Every club function and where it stands. Open one to see everything, or suspend it.</p>
        </div>
        <Button variant="secondary" icon={LuRefreshCw} loading={refreshing} onClick={() => load({ quiet: true })}>
          Refresh
        </Button>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-white p-1" role="tablist">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            role="tab"
            aria-selected={view === v.key}
            onClick={() => setView(v.key)}
            className={clsx(
              'flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors',
              view === v.key ? 'bg-night text-white' : 'text-ink-muted hover:bg-surface-muted hover:text-night'
            )}
          >
            {v.label}
            <span className={clsx('rounded-full px-1.5 text-[10px]', view === v.key ? 'bg-white/15' : 'bg-surface-muted', v.key === 'suspended' && counts[v.key] > 0 && view !== v.key && 'bg-ember-50 text-ember-700')}>
              {counts[v.key]}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search club, function, patron, venue or booking number"
            className="input-field pl-9"
          />
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="input-field sm:w-52" aria-label="Sort bookings">
          {Object.entries(SORTS).map(([key, s]) => (
            <option key={key} value={key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <BrandLoader variant="inline" label="Loading bookings" />
      ) : visible.length === 0 ? (
        <div className="rounded-card border border-border bg-white p-10 text-center text-sm text-ink-muted">
          {query ? <>No bookings match &ldquo;{query}&rdquo;.</> : 'No bookings here.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.map((b) => (
            <BookingRow
              key={b.bookingId}
              booking={b}
              expanded={expandedId === b.bookingId}
              onToggle={() => toggle(b)}
              details={details[b.bookingId]}
              onSuspend={(booking) => setModal({ type: 'suspend', booking })}
              onLift={(booking) => setModal({ type: 'lift', booking })}
            />
          ))}
        </div>
      )}

      <NoteModal
        open={modal?.type === 'suspend'}
        onClose={() => setModal(null)}
        title="Suspend this booking?"
        description={modal?.booking ? `${modal.booking.clubName} · ${modal.booking.functionName}` : undefined}
        label="Reason (shown to every approver and the patron)"
        placeholder="e.g. The venue is unavailable that weekend — please hold until further notice."
        confirmLabel="Suspend booking"
        variant="danger"
        onConfirm={(text) => submitSuspension('suspend', modal.booking, text)}
      />
      <NoteModal
        open={modal?.type === 'lift'}
        onClose={() => setModal(null)}
        title="Lift the suspension?"
        description="The booking continues from where it stopped, and everyone is notified."
        label="Note (optional)"
        placeholder="e.g. Cleared after speaking with the patron."
        confirmLabel="Lift suspension"
        required={false}
        minLength={0}
        onConfirm={(text) => submitSuspension('lift', modal.booking, text)}
      />
    </div>
  );
}

export default function DirectorBookingsPage() {
  return (
    <Suspense fallback={<BrandLoader label="Loading bookings" />}>
      <DirectorBookings />
    </Suspense>
  );
}
