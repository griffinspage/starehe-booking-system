'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import notify from '@/lib/notify';
import { LuArrowLeft } from 'react-icons/lu';
import Card from '@/components/ui/Card';
import StatusBadge from '@/components/ui/StatusBadge';
import BrandLoader from '@/components/brand/BrandLoader';
import BookingDetails from '@/components/approvals/BookingDetails';

export default function ApprovalReviewPage() {
  const { bookingId } = useParams();
  const router = useRouter();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [flaggingId, setFlaggingId] = useState(null);

  const load = useCallback(async () => {
    const url = `/api/approvals/review?bookingId=${encodeURIComponent(bookingId)}`;
    const cached = peekCached(url);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const { res, data: json } = await fetchCached(url);
      if (!res.ok) {
        notify.fromResponse(json, "Couldn't load this booking");
        return;
      }
      setData(json);
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    load();
  }, [load]);

  async function setFlag(studentId, flagType) {
    setFlaggingId(studentId);
    try {
      const res = await fetch('/api/master-list/students/flag', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, flagType }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify.fromResponse(json, "Couldn't update the flag");
        return;
      }
      setData((prev) => ({
        ...prev,
        students: prev.students.map((s) => (s.id === studentId ? json.student : s)),
      }));
      flagType ? notify.success('Student flagged', 'Other approvers will see the flag.') : notify.success('Flag cleared');
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setFlaggingId(null);
    }
  }

  if (loading) return <BrandLoader label="Loading booking" />;
  if (!data) return <Card className="p-8 text-center text-sm text-ink-muted">Could not load this booking.</Card>;

  const { booking, masterList } = data;
  // Flags can only change while the booking is still going through approval.
  const canFlag = booking.status === 'pending' && !data.suspension && data.viewerRole !== 'director';

  return (
    <div className="mx-auto max-w-5xl">
      <button
        onClick={() => router.back()}
        className="mb-6 flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <LuArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">
            {masterList?.function_name || booking.function_name || 'Function Review'}
          </h1>
          <p className="mt-1 font-mono text-sm text-ink-muted">{booking.booking_number}</p>
        </div>
        {data.suspension ? <span className="badge-rejected">Suspended by Director</span> : <StatusBadge status={booking.status} />}
      </div>

      <BookingDetails data={data} onFlag={canFlag ? setFlag : undefined} flaggingId={flaggingId} />
    </div>
  );
}
