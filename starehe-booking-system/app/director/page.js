'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import notify from '@/lib/notify';
import { LuArrowRight, LuChevronLeft, LuChevronRight, LuCalendarRange, LuOctagonPause, LuPenLine } from 'react-icons/lu';
import StatCard from '@/components/ui/StatCard';
import BrandLoader from '@/components/brand/BrandLoader';
import BarChart from '@/components/director/BarChart';
import { ROLE_SHORT, ROLE_LABELS } from '@/utils/approvalStages';
import { formatDate } from '@/utils/time';
import { calendarPeriod, pickDefaultTerm, shiftAnchor, shortDate, todayAtSchool } from '@/utils/periods';

const KINDS = [
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'term', label: 'Term' },
  { key: 'year', label: 'Year' },
];

const STATUS_SEGMENTS = [
  { key: 'pending', label: 'In progress', className: 'bg-clay' },
  { key: 'approved', label: 'Approved', className: 'bg-brand' },
  { key: 'completed', label: 'Completed', className: 'bg-night' },
  { key: 'rejected', label: 'Rejected', className: 'bg-ember' },
];

function greeting() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: 'numeric', hour12: false }).format(new Date()));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function Panel({ title, action, children, className }) {
  return (
    <section className={clsx('rounded-card border border-border bg-white', className)}>
      <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
        <h2 className="font-display text-[15px] font-semibold text-night">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function PanelLink({ href, children }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-dark">
      {children} <LuArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

/**
 * Functions waiting for the Director's signature (patrons asked for the
 * Director's approval and every other approver has signed). Shown at the top
 * of the overview with a button that opens the approval requests.
 */
function ApprovalRequests({ requests }) {
  if (!requests || requests.length === 0) return null;
  const shown = requests.slice(0, 3);
  const more = requests.length - shown.length;
  return (
    <section className="rounded-card border-2 border-clay/40 bg-butter-50 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-clay text-white">
            <LuPenLine className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-lg font-semibold text-night">
              {requests.length} function{requests.length === 1 ? ' needs' : 's need'} your approval
            </h2>
            <p className="text-sm text-ink-muted">
              Every other approver has signed. The patron and the kitchen receive the documents once you sign.
            </p>
          </div>
        </div>
        <Link href="/director/approvals" className="btn-primary shrink-0">
          Open approval requests <LuArrowRight className="h-4 w-4" />
        </Link>
      </div>
      <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-white">
        {shown.map((r) => (
          <li key={r.approvalId}>
            <Link
              href="/director/approvals"
              className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-surface-muted"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink">{r.functionName}</span>
                <span className="block truncate text-xs text-ink-muted">
                  {r.clubName} · {formatDate(r.functionDate)}
                  {r.venue ? ` · ${r.venue}` : ''}
                </span>
              </span>
              <LuArrowRight className="h-4 w-4 shrink-0 text-ink-faint" />
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="mt-2 text-xs text-ink-muted">and {more} more.</p>}
    </section>
  );
}

export default function DirectorOverview() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  // Requests waiting for the Director's own signature
  const [requests, setRequests] = useState(() => peekCached('/api/approvals/queue')?.items || []);

  useEffect(() => {
    fetchCached('/api/approvals/queue')
      .then(({ res, data }) => {
        if (res.ok) setRequests(data.items || []);
      })
      .catch(() => {
        /* the Approvals page still shows them */
      });
  }, []);

  const [kind, setKind] = useState('month');
  const [anchor, setAnchor] = useState(() => todayAtSchool());
  const [termId, setTermId] = useState(null);
  const [basis, setBasis] = useState('created');
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);

  useEffect(() => {
    (async () => {
      const cached = peekCached('/api/director/overview');
      if (cached) {
        setOverview(cached);
        setTermId(pickDefaultTerm(cached.terms)?.id || null);
        setLoading(false);
      }
      try {
        const { res, data } = await fetchCached('/api/director/overview');
        if (!res.ok) throw new Error(data.error);
        setOverview(data);
        setTermId((current) => (data.terms.some((t) => t.id === current) ? current : pickDefaultTerm(data.terms)?.id || null));
      } catch (err) {
        console.error(err);
        notify.error("Couldn't load the overview", 'Please refresh the page to try again.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const terms = useMemo(() => overview?.terms || [], [overview]);
  const term = terms.find((t) => t.id === termId) || null;

  const period = useMemo(() => {
    if (kind === 'term') {
      if (!term) return null;
      return {
        from: term.start_date,
        to: term.end_date,
        bucket: 'week',
        label: `${shortDate(term.start_date, true)} – ${shortDate(term.end_date, true)}`,
      };
    }
    return calendarPeriod(kind, anchor);
  }, [kind, anchor, term]);

  const loadStats = useCallback(async () => {
    if (!period) {
      setStats(null);
      return;
    }
    const params = new URLSearchParams({ from: period.from, to: period.to, bucket: period.bucket, basis });
    const url = `/api/director/stats?${params}`;
    const cached = peekCached(url);
    if (cached) setStats(cached);
    setStatsLoading(true);
    try {
      const { res, data } = await fetchCached(url);
      if (!res.ok) throw new Error(data.error);
      setStats(data);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load the report", err.message || 'Please try again.');
    } finally {
      setStatsLoading(false);
    }
  }, [period, basis]);

  useEffect(() => {
    if (overview) loadStats();
  }, [overview, loadStats]);

  function changeKind(next) {
    setKind(next);
    setAnchor(todayAtSchool());
  }

  if (loading) return <BrandLoader label="Loading the overview" />;
  if (!overview) return <p className="p-8 text-center text-sm text-ink-muted">The overview could not be loaded.</p>;

  const { counts, byStage, upcoming, suspended } = overview;
  const maxStage = Math.max(1, ...byStage.map((s) => s.count));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-clay">Director</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-night">Overview</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {greeting()}. {counts.inApproval} request{counts.inApproval === 1 ? ' is' : 's are'} moving through approval
            {counts.suspendedBookings > 0 ? ` · ${counts.suspendedBookings} suspended by you` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/director/approvals" className="btn-secondary relative">
            <LuPenLine className="h-4 w-4" /> Approval requests
            {requests.length > 0 && (
              <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-ember px-1.5 text-[11px] font-bold text-white">
                {requests.length}
              </span>
            )}
          </Link>
          <Link href="/director/clubs" className="btn-secondary">
            Clubs
          </Link>
          <Link href="/director/bookings" className="btn-primary">
            All bookings <LuArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <ApprovalRequests requests={requests} />

      {/* Right now */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard featured label="In approval" value={counts.inApproval} hint="Moving SM1 → Welfare" href="/director/bookings?view=in_approval" />
        <StatCard label="Upcoming functions" value={counts.upcoming} tone="approved" hint="Fully approved" href="/director/bookings?view=approved" />
        <StatCard label="Suspended bookings" value={counts.suspendedBookings} tone="rejected" hint="Paused by you" href="/director/bookings?view=suspended" />
        <StatCard
          label="Clubs"
          value={counts.clubs}
          tone={counts.suspendedClubs ? 'rejected' : 'default'}
          hint={counts.suspendedClubs ? `${counts.suspendedClubs} suspended` : 'All active'}
          href="/director/clubs"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Pipeline */}
        <Panel title="Waiting on each approver" className="lg:col-span-2" action={<PanelLink href="/director/bookings?view=in_approval">Follow the queue</PanelLink>}>
          <div className="grid grid-cols-5 gap-2 px-5 pb-5 pt-3">
            {byStage.map((s, i) => (
              <div key={s.role} className="flex flex-col" title={`${ROLE_LABELS[s.role]}: ${s.count}`}>
                <div className="flex h-24 items-end">
                  <div
                    className={clsx('w-full rounded-t-[4px]', s.count ? 'bg-brand' : 'bg-surface-muted')}
                    style={{ height: s.count ? `${Math.max(8, (s.count / maxStage) * 100)}%` : '4px' }}
                  />
                </div>
                <p className="mt-2 font-display text-lg font-semibold leading-none text-night">{s.count}</p>
                <p className="mt-1 text-[11px] font-medium text-ink-muted">
                  {i + 1}. {ROLE_SHORT[s.role]}
                </p>
              </div>
            ))}
          </div>
          {counts.drafts > 0 && (
            <p className="border-t border-border-subtle px-5 py-3 text-xs text-ink-faint">
              {counts.drafts} more booking{counts.drafts === 1 ? ' is' : 's are'} still being prepared by patrons (requisition not yet submitted).
            </p>
          )}
        </Panel>

        {/* Upcoming */}
        <Panel title="Coming up" action={upcoming.length > 0 && <PanelLink href="/director/bookings?view=approved">All</PanelLink>}>
          {upcoming.length === 0 ? (
            <p className="px-5 pb-8 pt-6 text-center text-sm text-ink-muted">No approved functions scheduled.</p>
          ) : (
            <ul className="divide-y divide-border-subtle px-5 pb-2">
              {upcoming.map((b) => (
                <li key={b.bookingId} className="py-3">
                  <p className="truncate text-sm font-semibold text-night">{b.functionName}</p>
                  <p className="truncate text-xs text-ink-faint">
                    {b.clubName} · {formatDate(b.functionDate)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {suspended.length > 0 && (
        <Panel title="Suspended by you" action={<PanelLink href="/director/bookings?view=suspended">Manage</PanelLink>}>
          <ul className="divide-y divide-border-subtle px-5 pb-2">
            {suspended.map((b) => (
              <li key={b.bookingId} className="flex items-start gap-3 py-3">
                <LuOctagonPause className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-night">
                    {b.clubName} · <span className="font-normal text-ink-muted">{b.functionName}</span>
                  </p>
                  <p className="truncate text-xs text-ink-faint">&ldquo;{b.suspension.reason}&rdquo;</p>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {/* Report */}
      <section className="rounded-card border border-border bg-white">
        <header className="flex flex-col gap-4 border-b border-border-subtle p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-[15px] font-semibold text-night">Bookings report</h2>
            <p className="mt-0.5 text-xs text-ink-faint">Club functions, counted by {basis === 'created' ? 'the date they were booked' : 'the date of the function'}.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-surface-muted p-0.5" role="tablist" aria-label="Report period">
              {KINDS.map((k) => (
                <button
                  key={k.key}
                  role="tab"
                  aria-selected={kind === k.key}
                  onClick={() => changeKind(k.key)}
                  className={clsx(
                    'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                    kind === k.key ? 'bg-white text-night shadow-card' : 'text-ink-muted hover:text-night'
                  )}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <select
              value={basis}
              onChange={(e) => setBasis(e.target.value)}
              className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-medium text-ink"
              aria-label="Count bookings by"
            >
              <option value="created">By date booked</option>
              <option value="function">By function date</option>
            </select>
          </div>
        </header>

        {/* Period navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
          {kind === 'term' ? (
            terms.length === 0 ? (
              <p className="text-sm text-ink-muted">
                No term dates saved yet.{' '}
                <Link href="/director/terms" className="font-semibold text-brand hover:underline">
                  Set your term dates
                </Link>{' '}
                once and they&apos;ll be used here.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={termId || ''}
                  onChange={(e) => setTermId(e.target.value)}
                  className="rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold text-night"
                  aria-label="Term"
                >
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                {period && <span className="text-sm text-ink-muted">{period.label}</span>}
              </div>
            )
          ) : (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setAnchor((a) => shiftAnchor(kind, a, -1))}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-night"
                aria-label="Previous period"
              >
                <LuChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[10rem] text-center text-sm font-semibold text-night">{period?.label}</span>
              <button
                onClick={() => setAnchor((a) => shiftAnchor(kind, a, 1))}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-night"
                aria-label="Next period"
              >
                <LuChevronRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => setAnchor(todayAtSchool())}
                className="ml-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand hover:bg-brand-50"
              >
                Today
              </button>
            </div>
          )}
          {kind === 'term' && terms.length > 0 && (
            <Link href="/director/terms" className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-night">
              <LuCalendarRange className="h-3.5 w-3.5" /> Edit term dates
            </Link>
          )}
        </div>

        {period && (
          <div className={clsx('grid grid-cols-1 gap-6 p-5 lg:grid-cols-3', statsLoading && 'opacity-60 transition-opacity')}>
            {!stats ? (
              <div className="lg:col-span-3">
                <BrandLoader variant="inline" label="Counting bookings" />
              </div>
            ) : (
              <>
                <div className="lg:col-span-2">
                  <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                    <p className="font-display text-[40px] font-semibold leading-none tracking-tight text-night">{stats.total}</p>
                    <p className="pb-1 text-sm text-ink-muted">
                      club function{stats.total === 1 ? '' : 's'} · {stats.activeClubs} club{stats.activeClubs === 1 ? '' : 's'}
                      {stats.teacherBookings > 0 && ` · plus ${stats.teacherBookings} teacher booking${stats.teacherBookings === 1 ? '' : 's'}`}
                    </p>
                  </div>

                  {/* Status split */}
                  <div className="mt-5 flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-surface-muted">
                    {stats.total > 0 &&
                      STATUS_SEGMENTS.filter((s) => stats.byStatus[s.key] > 0).map((s) => (
                        <span
                          key={s.key}
                          className={s.className}
                          style={{ width: `${(stats.byStatus[s.key] / stats.total) * 100}%` }}
                          title={`${s.label}: ${stats.byStatus[s.key]}`}
                        />
                      ))}
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
                    {STATUS_SEGMENTS.map((s) => (
                      <li key={s.key} className="flex items-center gap-1.5 text-ink-muted">
                        <span className={clsx('h-2 w-2 rounded-full', s.className)} /> {s.label}
                        <span className="font-semibold text-night">{stats.byStatus[s.key]}</span>
                      </li>
                    ))}
                    {stats.suspended > 0 && (
                      <li className="flex items-center gap-1.5 text-ink-muted">
                        <LuOctagonPause className="h-3 w-3 text-ember" /> Suspended now
                        <span className="font-semibold text-night">{stats.suspended}</span>
                      </li>
                    )}
                  </ul>

                  <div className="mt-6">
                    <BarChart series={stats.series} />
                  </div>
                </div>

                <div>
                  <p className="eyebrow">Busiest clubs</p>
                  {stats.topClubs.length === 0 ? (
                    <p className="mt-4 text-sm text-ink-muted">No bookings in this period.</p>
                  ) : (
                    <ol className="mt-3 space-y-3">
                      {stats.topClubs.map((c, i) => (
                        <li key={c.patronId}>
                          <div className="flex items-center justify-between gap-3 text-sm">
                            <span className="truncate text-night">
                              <span className="mr-2 text-xs text-ink-faint">{i + 1}</span>
                              {c.clubName}
                            </span>
                            <span className="font-semibold text-night">{c.count}</span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                            <div className="h-full rounded-full bg-clay" style={{ width: `${(c.count / stats.topClubs[0].count) * 100}%` }} />
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
