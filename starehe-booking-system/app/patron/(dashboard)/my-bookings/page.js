'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import notify from '@/lib/notify';
import { LuListChecks, LuSearch, LuDownload, LuLoaderCircle, LuChefHat } from 'react-icons/lu';
import Card from '@/components/ui/Card';
import StatusBadge from '@/components/ui/StatusBadge';
import Select from '@/components/ui/Select';
import WhatsAppShareButton from '@/components/dashboard/WhatsAppShareButton';
import BrandLoader from '@/components/brand/BrandLoader';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'date_asc', label: 'Function date ↑' },
  { value: 'date_desc', label: 'Function date ↓' },
];

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('newest');

  useEffect(() => {
    const timeout = setTimeout(load, 250); // debounce search
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, q]);

  async function load() {
    const params = new URLSearchParams();
    if (status !== 'all') params.set('status', status);
    if (q) params.set('q', q);
    const url = `/api/bookings/mine?${params.toString()}`;
    const cached = peekCached(url);
    if (cached) {
      setBookings(cached.bookings || []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const { res, data } = await fetchCached(url);
      if (!res.ok) throw new Error(data.error);
      setBookings(data.bookings || []);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load your bookings", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  }

  const sorted = useMemo(() => {
    const list = [...bookings];
    switch (sort) {
      case 'oldest':
        return list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      case 'date_asc':
        return list.sort((a, b) => new Date(a.booking_date) - new Date(b.booking_date));
      case 'date_desc':
        return list.sort((a, b) => new Date(b.booking_date) - new Date(a.booking_date));
      default:
        return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
  }, [bookings, sort]);

  async function downloadPdf(booking, doc) {
    const path = doc === 'kitchen' ? booking.kitchen_pdf_path : booking.pdf_path;
    if (!path) {
      notify.info(
        'Not ready yet',
        doc === 'kitchen'
          ? 'It arrives as soon as the Kitchen Department clears your requisition.'
          : 'It is created as soon as the Head of Student Welfare gives final approval.'
      );
      return;
    }
    const url = await fetchPdfUrl(booking.id, { doc });
    if (!url) {
      notify.error("Couldn't open the PDF", 'Please try again in a moment.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function getPdfUrl(booking) {
    return fetchPdfUrl(booking.id, { share: true });
  }

  return (
    <div>
      <div className="mb-6 flex items-center gap-2.5">
        <LuListChecks className="h-5 w-5 text-navy-600" />
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">My Bookings</h1>
          <p className="text-sm text-ink-muted">Every function you&apos;ve booked, and where it stands.</p>
        </div>
      </div>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by club, booking number, or resource"
            className="input-field pl-9"
          />
        </div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-44">
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value)} className="sm:w-44">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </Select>
      </div>

      {loading ? (
        <BrandLoader variant="inline" />
      ) : sorted.length === 0 ? (
        <Card>
          <p className="py-8 text-center text-sm text-ink-faint">No bookings match your filters yet.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {sorted.map((b) => (
            <Card key={b.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link
                    href={`/patron/master-list?bookingId=${b.id}`}
                    className="text-sm font-semibold text-ink hover:text-navy-600"
                  >
                    {b.function_name || 'Booking'}
                  </Link>
                  <p className="mt-0.5 font-mono text-xs text-ink-faint">{b.booking_number}</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {b.booking_date} · {b.venue || '—'}
                  </p>
                  {b.suspension && (
                    <p className="mt-2 max-w-xl text-xs text-ember-800">
                      <span className="font-semibold">Suspended by Director:</span> {b.suspension.reason}
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  {b.suspension ? <span className="badge-rejected">Suspended by Director</span> : <StatusBadge status={b.status} />}
                  {['approved', 'completed'].includes(b.status) && !b.pdf_path && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      {b.documents_status === 'failed' ? (
                        'Signed master list delayed — the Student Welfare Office has been alerted'
                      ) : (
                        <>
                          <LuLoaderCircle className="h-3.5 w-3.5 animate-spin" /> Preparing the signed master list…
                        </>
                      )}
                    </span>
                  )}
                  {['approved', 'completed'].includes(b.status) && b.pdf_path && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        onClick={() => downloadPdf(b)}
                        className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-muted"
                      >
                        <LuDownload className="h-3.5 w-3.5" /> Signed master list
                      </button>
                      {b.kitchen_pdf_path && (
                        <button
                          onClick={() => downloadPdf(b, 'kitchen')}
                          className="flex items-center gap-1.5 rounded-lg border border-brand-100 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand hover:bg-brand-100"
                        >
                          <LuChefHat className="h-3.5 w-3.5" /> Signed requisition
                        </button>
                      )}
                      <ShareButtonAsync booking={b} getPdfUrl={getPdfUrl} />
                    </div>
                  )}
                  {/* Welfare has signed; the master list waits for the Principal and/or
                      the Director. Without the Director the requisition goes ahead
                      to the Kitchen Department; with the Director it waits too. */}
                  {b.status === 'pending' && b.awaitingRoles?.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <LuLoaderCircle className="h-3.5 w-3.5" /> Signed master list comes once the{' '}
                      {b.awaitingRoles.join(' and the ')} {b.awaitingRoles.length > 1 ? 'sign' : 'signs'}
                    </span>
                  )}
                  {b.status === 'pending' && b.kitchen_pdf_path && (
                    <button
                      onClick={() => downloadPdf(b, 'kitchen')}
                      className="flex items-center gap-1.5 rounded-lg border border-brand-100 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand hover:bg-brand-100"
                    >
                      <LuChefHat className="h-3.5 w-3.5" /> Signed requisition
                    </button>
                  )}
                  {/* The requisition comes once, from the Kitchen Department, after they sign it */}
                  {(b.status === 'approved' || (b.status === 'pending' && b.requisitionWithKitchen)) && !b.kitchen_pdf_path && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-50 px-2.5 py-1 text-[11px] font-medium text-clay">
                      <LuChefHat className="h-3.5 w-3.5" /> Waiting for the requisition form from the Kitchen Dept
                    </span>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// The documents bucket is private: signed links come from the server route,
// which checks the booking belongs to the logged-in patron.
async function fetchPdfUrl(bookingId, { share = false, doc } = {}) {
  try {
    const params = new URLSearchParams({ bookingId });
    if (share) params.set('share', '1');
    if (doc === 'kitchen') params.set('doc', 'kitchen');
    const res = await fetch(`/api/pdf/download?${params}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.url || null;
  } catch {
    return null;
  }
}

function ShareButtonAsync({ booking, getPdfUrl }) {
  const [url, setUrl] = useState(null);

  useEffect(() => {
    let active = true;
    getPdfUrl(booking).then((u) => {
      if (active) setUrl(u);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id]);

  if (!url) return null;
  return <WhatsAppShareButton functionName={booking.function_name} pdfUrl={url} />;
}