'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import Link from 'next/link';
import { LuArrowRight } from 'react-icons/lu';
import StatCard from '@/components/ui/StatCard';
import BrandLoader from '@/components/brand/BrandLoader';

export default function AdminOverviewPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    // Show the last-loaded data at once; fresh data replaces it below.
    const url = '/api/admin/stats';
    const cached = peekCached(url);
    if (cached) {
      setStats(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const { res, data } = await fetchCached(url);
      if (!res.ok) {
        toast.error(data.error || 'Could not load stats.');
        return;
      }
      setStats(data);
    } catch (err) {
      console.error(err);
      toast.error('Network error loading the dashboard.');
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <BrandLoader label="Loading overview" />;
  if (!stats) return <p className="text-sm text-ink-muted p-8">No statistical data available.</p>;

  const b = stats.bookingCounts;
  const r = stats.resourceCounts;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-clay">Admin Console</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-night">Overview</h1>
          <p className="mt-1 text-sm text-ink-muted">Bookings, resources and accounts across the school.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/users" className="btn-secondary">
            Users
          </Link>
          <Link href="/admin/resources" className="btn-primary">
            Resources <LuArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Numbers at a glance */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard featured label="In approval" value={b.pending} hint="Club functions being signed" href="/admin/reports" />
        <StatCard label="Total bookings" value={b.total} hint={`${b.approved + b.completed} approved`} />
        <StatCard label="Users" value={stats.totalUsers} href="/admin/users" hint="Patrons, approvers, admin" />
        <StatCard label="Clubs" value={stats.totalClubs} href="/admin/clubs" hint="Registered" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Breakdown
          title="Bookings by status"
          total={b.total}
          segments={[
            { label: 'In approval', value: b.pending, className: 'bg-clay' },
            { label: 'Approved', value: b.approved, className: 'bg-brand' },
            { label: 'Completed', value: b.completed, className: 'bg-night' },
            { label: 'Rejected', value: b.rejected, className: 'bg-ember' },
          ]}
          action={<PanelLink href="/admin/reports">Reports</PanelLink>}
        />
        <Breakdown
          title="Resource fleet"
          total={r.total}
          segments={[
            { label: 'Available', value: r.available, className: 'bg-brand' },
            { label: 'Booked / in use', value: r.booked, className: 'bg-clay' },
            { label: 'Maintenance', value: r.maintenance, className: 'bg-ember' },
          ]}
          action={
            r.maintenance > 0 ? (
              <PanelLink href="/admin/returns">Review returns</PanelLink>
            ) : (
              <PanelLink href="/admin/resources">Manage</PanelLink>
            )
          }
        />
      </div>
    </div>
  );
}

function PanelLink({ href, children }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-dark">
      {children} <LuArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

/** One solid stacked bar plus a legend — the whole picture in one line. */
function Breakdown({ title, total, segments, action }) {
  return (
    <section className="rounded-card border border-border bg-white p-5">
      <header className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[15px] font-semibold text-night">{title}</h2>
        {action}
      </header>
      <p className="mt-4 font-display text-[34px] font-semibold leading-none tracking-tight text-night">
        {total}
        <span className="ml-2 text-sm font-medium text-ink-faint">total</span>
      </p>
      <div className="mt-5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-muted">
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((s) => <span key={s.label} className={s.className} style={{ width: `${(s.value / total) * 100}%` }} title={`${s.label}: ${s.value}`} />)}
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-ink-muted">
              <span className={`h-2 w-2 rounded-full ${s.className}`} /> {s.label}
            </span>
            <span className="font-semibold text-night">{s.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
