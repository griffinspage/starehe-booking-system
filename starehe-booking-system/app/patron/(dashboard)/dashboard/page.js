import Link from 'next/link';
import clsx from 'clsx';
import {
  LuPlus,
  LuArrowRight,
  LuProjector,
  LuBus,
  LuMonitor,
  LuCircleAlert,
  LuFileCheck,
  LuCalendarDays,
  LuUserRoundPen,
} from 'react-icons/lu';

import { createClient } from '@/lib/supabase/server';
import StatCard from '@/components/ui/StatCard';
import StatusBadge from '@/components/ui/StatusBadge';
import DownloadApprovedPdf from '@/components/dashboard/DownloadApprovedPdf';
import ClubSuspendedNotice from '@/components/dashboard/ClubSuspendedNotice';
import { ownClubSuspension } from '@/lib/suspensions';
import { realPatronName } from '@/utils/patronName';
import { APPROVAL_CHAIN, ROLE_LABELS } from '@/utils/approvalStages';
import { formatDate } from '@/utils/time';

export const dynamic = 'force-dynamic';

const TZ = 'Africa/Nairobi';

const RESOURCE_TYPES = [
  { type: 'projector', label: 'Projectors', icon: LuProjector },
  { type: 'bus', label: 'School buses', icon: LuBus },
  { type: 'computer_lab', label: 'Computer labs', icon: LuMonitor },
];

function todayInNairobi() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); // YYYY-MM-DD
}

function greeting() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', hour12: false }).format(new Date()));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function dayTile(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { day: '–', month: '' };
  return { day: d.getDate(), month: d.toLocaleDateString('en-GB', { month: 'short' }) };
}

function isSubmitted(req) {
  return Boolean(req && (req.submitted_at || ['submitted', 'locked', 'approved'].includes(req.status)));
}

function Panel({ title, action, children, className }) {
  return (
    <section className={clsx('rounded-card border border-border bg-white', className)}>
      <header className="flex items-center justify-between gap-3 px-5 pb-1 pt-5">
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

/** Five-segment bar: blue = signed, clay = with this approver now, grey = still to come. */
function ChainBar({ chain }) {
  const currentIndex = chain.findIndex((c) => c.decision !== 'approved');
  return (
    <div className="flex gap-1" aria-hidden="true">
      {chain.map((c, i) => (
        <span
          key={c.role}
          className={clsx(
            'h-1.5 flex-1 rounded-full',
            c.decision === 'approved' && 'bg-brand',
            c.decision === 'rejected' && 'bg-ember',
            c.decision !== 'approved' && c.decision !== 'rejected' && (i === currentIndex ? 'bg-clay' : 'bg-border')
          )}
        />
      ))}
    </div>
  );
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: bookingRows }, { data: resources }, { data: patronRow }] = await Promise.all([
    supabase.from('users').select('full_name, club_name').eq('id', user.id).single(),
    supabase
      .from('bookings')
      .select('id, booking_number, function_name, booking_date, venue, status, pdf_path, created_at')
      .eq('club_patron_id', user.id)
      .order('created_at', { ascending: false }),
    supabase.from('resources').select('resource_type, status'),
    supabase.from('club_patrons').select('patron_name').eq('id', user.id).maybeSingle(),
  ]);

  const bookings = bookingRows || [];
  const ids = bookings.map((b) => b.id);

  let approvals = [];
  let masterLists = [];
  let requisitions = [];
  let bookingSuspensions = [];
  if (ids.length > 0) {
    const [a, m, r, s] = await Promise.all([
      supabase.from('approvals').select('booking_id, approver_role, decision, decided_at').in('booking_id', ids),
      supabase.from('master_lists').select('booking_id, status').in('booking_id', ids),
      supabase.from('requisitions').select('booking_id, status, submitted_at').in('booking_id', ids),
      supabase.from('booking_suspensions').select('booking_id, reason').in('booking_id', ids).is('lifted_at', null),
    ]);
    approvals = a.data || [];
    masterLists = m.data || [];
    requisitions = r.data || [];
    bookingSuspensions = s.data || [];
  }
  const clubSuspension = await ownClubSuspension(supabase, user.id);
  const suspendedReason = new Map(bookingSuspensions.map((s) => [s.booking_id, s.reason]));

  const today = todayInNairobi();
  const byBooking = (rows) => Object.fromEntries(rows.map((row) => [row.booking_id, row]));
  const mlByBooking = byBooking(masterLists);
  const reqByBooking = byBooking(requisitions);

  function chainFor(bookingId) {
    return APPROVAL_CHAIN.map((role) => {
      const row = approvals.find((a) => a.booking_id === bookingId && a.approver_role === role);
      return { role, decision: row?.decision || 'pending' };
    });
  }

  const pending = bookings.filter((b) => b.status === 'pending');
  const inApproval = pending
    .filter((b) => isSubmitted(reqByBooking[b.id]))
    .map((b) => {
      const chain = chainFor(b.id);
      const signed = chain.filter((c) => c.decision === 'approved').length;
      const current = chain.find((c) => c.decision !== 'approved');
      return { ...b, chain, signed, current, suspendedReason: suspendedReason.get(b.id) || null };
    });

  // Drafts: booked, but the master list / requisition hasn't been sent yet.
  const drafts = pending
    .filter((b) => !isSubmitted(reqByBooking[b.id]))
    .map((b) => {
      const mlDone = ['submitted', 'locked', 'approved'].includes(mlByBooking[b.id]?.status);
      return {
        ...b,
        nextLabel: mlDone ? 'Finish the requisition' : 'Complete the master list',
        nextHref: mlDone
          ? `/patron/requisition?bookingId=${encodeURIComponent(b.id)}`
          : `/patron/master-list?bookingId=${encodeURIComponent(b.id)}`,
      };
    });

  const approved = bookings.filter((b) => b.status === 'approved' || b.status === 'completed');
  const rejected = bookings.filter((b) => b.status === 'rejected');
  const upcoming = bookings
    .filter((b) => b.status === 'approved' && b.booking_date && b.booking_date >= today)
    .sort((a, b) => a.booking_date.localeCompare(b.booking_date));
  const latestPdf = bookings.find((b) => b.status === 'approved' && b.pdf_path);

  const fleet = RESOURCE_TYPES.map((r) => {
    const all = (resources || []).filter((x) => x.resource_type === r.type);
    return { ...r, total: all.length, available: all.filter((x) => x.status === 'available').length };
  });

  const clubName = profile?.club_name;
  const patronName = realPatronName({ patronName: patronRow?.patron_name, fullName: profile?.full_name, clubName });
  const firstName = patronName?.split(' ')[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {clubName && <p className="eyebrow text-clay">{clubName}</p>}
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-night">Dashboard</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {greeting()}
            {firstName ? `, ${firstName}` : ''}.{' '}
            {inApproval.length > 0
              ? `${inApproval.length} request${inApproval.length === 1 ? ' is' : 's are'} moving through approval.`
              : 'Here is where your club stands.'}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/patron/my-bookings" className="btn-secondary">
            My bookings
          </Link>
          {!clubSuspension && (
            <Link href="/patron/book-resource" className="btn-primary">
              <LuPlus className="h-4 w-4" /> Book a function
            </Link>
          )}
        </div>
      </div>

      <ClubSuspendedNotice suspension={clubSuspension} />

      {!patronName && (
        <Link
          href="/patron/profile"
          className="group flex items-center gap-3 rounded-card border border-gold-200 bg-white px-5 py-4 transition-colors hover:border-clay/50"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-butter text-clay">
            <LuUserRoundPen className="h-4 w-4" />
          </span>
          <span className="flex-1 text-sm text-ink-muted">
            <span className="font-semibold text-night">Add your name as the patron in charge.</span> Approvers and the Director
            see it on every booking, and it fills in &ldquo;Teacher in Charge&rdquo; on new master lists.
          </span>
          <LuArrowRight className="h-4 w-4 text-ink-faint group-hover:text-clay" />
        </Link>
      )}

      {/* Needs attention */}
      {drafts.length > 0 && !clubSuspension && (
        <section className="rounded-card border border-ember-200 bg-white">
          <div className="flex items-center gap-2 border-b border-border-subtle px-5 py-3">
            <LuCircleAlert className="h-4 w-4 text-ember" />
            <p className="text-sm font-semibold text-night">
              {drafts.length === 1 ? '1 booking hasn’t been sent for approval' : `${drafts.length} bookings haven’t been sent for approval`}
            </p>
          </div>
          <ul className="divide-y divide-border-subtle">
            {drafts.slice(0, 3).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-night">{d.function_name || d.booking_number}</p>
                  <p className="text-xs text-ink-faint">Function on {formatDate(d.booking_date)}</p>
                </div>
                <Link href={d.nextHref} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ember hover:text-ember-dark">
                  {d.nextLabel} <LuArrowRight className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Numbers at a glance */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          featured
          label="In approval"
          value={inApproval.length}
          hint={inApproval.length ? 'Waiting on approvers' : 'Nothing waiting'}
          href="/patron/my-bookings"
        />
        <StatCard label="Approved" value={approved.length} tone="approved" hint={`${upcoming.length} coming up`} />
        <StatCard label="Rejected" value={rejected.length} tone="rejected" hint="All time" />
        <StatCard label="Total bookings" value={bookings.length} hint={drafts.length ? `${drafts.length} not yet sent` : 'All time'} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Approval progress */}
        <Panel title="Approval progress" className="lg:col-span-2" action={inApproval.length > 0 && <PanelLink href="/patron/my-bookings">All bookings</PanelLink>}>
          {inApproval.length === 0 ? (
            <div className="px-5 pb-8 pt-6 text-center">
              <p className="text-sm text-ink-muted">No requests are going through approval right now.</p>
              <Link href="/patron/book-resource" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-dark">
                Book a function <LuArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-border-subtle px-5 pb-2">
              {inApproval.slice(0, 4).map((b) => (
                <li key={b.id} className="py-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-sm font-semibold text-night">{b.function_name || b.booking_number}</p>
                    <p className="shrink-0 text-xs text-ink-faint">{formatDate(b.booking_date)}</p>
                  </div>
                  <div className="mt-3">
                    <ChainBar chain={b.chain} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-ink-muted">
                      {b.suspendedReason ? (
                        <span className="font-semibold text-ember">Suspended by Director — {b.suspendedReason}</span>
                      ) : b.current ? (
                        <>
                          With <span className="font-semibold text-night">{ROLE_LABELS[b.current.role]}</span>
                        </>
                      ) : (
                        'All signatures in'
                      )}
                    </span>
                    <span className="font-medium text-ink-faint">{b.signed} of {APPROVAL_CHAIN.length} signed</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Coming up */}
        <Panel title="Coming up" action={<LuCalendarDays className="h-4 w-4 text-ink-faint" />}>
          {upcoming.length === 0 ? (
            <p className="px-5 pb-8 pt-6 text-center text-sm text-ink-muted">No approved functions scheduled.</p>
          ) : (
            <ul className="space-y-1 px-3 pb-3 pt-2">
              {upcoming.slice(0, 4).map((b) => {
                const t = dayTile(b.booking_date);
                return (
                  <li key={b.id} className="flex items-center gap-3 rounded-xl px-2 py-2">
                    <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-butter text-night">
                      <span className="text-[15px] font-bold leading-none">{t.day}</span>
                      <span className="mt-0.5 text-[10px] font-semibold uppercase text-clay">{t.month}</span>
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-night">{b.function_name || 'Function'}</p>
                      <p className="truncate text-xs text-ink-faint">{b.venue || b.booking_number}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {/* Recent bookings */}
        <Panel title="Recent bookings" className="lg:col-span-2" action={bookings.length > 0 && <PanelLink href="/patron/my-bookings">View all</PanelLink>}>
          {bookings.length === 0 ? (
            <p className="px-5 pb-8 pt-6 text-center text-sm text-ink-muted">You haven&apos;t made any bookings yet.</p>
          ) : (
            <ul className="divide-y divide-border-subtle px-5 pb-2">
              {bookings.slice(0, 5).map((b) => (
                <li key={b.id} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-night">{b.function_name || 'Booking'}</p>
                    <p className="truncate font-mono text-[11px] text-ink-faint">{b.booking_number}</p>
                  </div>
                  <p className="hidden shrink-0 text-xs text-ink-muted sm:block">{formatDate(b.booking_date)}</p>
                  {suspendedReason.has(b.id) ? (
                    <span className="badge-rejected">Suspended by Director</span>
                  ) : (
                    <StatusBadge status={b.status} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Right column: resources + latest PDF */}
        <div className="space-y-6">
          <Panel title="Available now">
            <ul className="space-y-4 px-5 pb-5 pt-3">
              {fleet.map(({ type, label, icon: Icon, total, available }) => (
                <li key={type}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2.5 font-medium text-night">
                      <Icon className="h-4 w-4 text-clay" /> {label}
                    </span>
                    <span className="text-xs text-ink-muted">
                      <span className="font-semibold text-night">{available}</span> of {total}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div className="h-full rounded-full bg-brand" style={{ width: total ? `${(available / total) * 100}%` : '0%' }} />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          {latestPdf && (
            <section className="rounded-card bg-night p-5 text-white">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07]">
                  <LuFileCheck className="h-5 w-5 text-gold-400" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">Latest approval</p>
                  <p className="mt-1 truncate text-sm font-semibold">{latestPdf.function_name || latestPdf.booking_number}</p>
                </div>
              </div>
              <DownloadApprovedPdf
                bookingId={latestPdf.id}
                variant="light"
                className="mt-4 w-full justify-center"
              />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
