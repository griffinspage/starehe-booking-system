'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import toast from 'react-hot-toast';
import {
  LuClipboardCheck,
  LuHourglass,
  LuCircleCheck,
  LuCircleX,
  LuArrowRight,
  LuCalendarDays,
  LuTimer,
  LuSignature,
  LuSparkles,
  LuChartColumn,
} from 'react-icons/lu';
import Card from '@/components/ui/Card';
import StatCard from '@/components/ui/StatCard';
import StatusBadge from '@/components/ui/StatusBadge';
import BrandLoader from '@/components/brand/BrandLoader';
import { ROLE_LABELS, STAGE_TO_ROLE } from '@/utils/approvalStages';
import { daysUntil, formatDate, formatDateTime, relativeDays, timeSince } from '@/utils/time';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatHours(hours) {
  if (hours === null || hours === undefined) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)} hrs`;
  return `${(hours / 24).toFixed(1)} days`;
}

function DecisionBadge({ decision }) {
  return decision === 'approved' ? (
    <span className="badge-approved">
      <LuCircleCheck className="mr-1 h-3.5 w-3.5" /> Approved
    </span>
  ) : (
    <span className="badge-rejected">
      <LuCircleX className="mr-1 h-3.5 w-3.5" /> Rejected
    </span>
  );
}

function Panel({ title, icon: Icon, action, children }) {
  return (
    <Card className="p-0">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <h2 className="flex items-center gap-2 font-body text-sm font-semibold text-ink">
          <Icon className="h-4 w-4 text-navy-600" /> {title}
        </h2>
        {action}
      </div>
      <div>{children}</div>
    </Card>
  );
}

export default function ApproverDashboard({ params }) {
  const { stage } = params;
  const role = STAGE_TO_ROLE[stage];
  const base = `/approvals/${stage}`;
  const [data, setData] = useState(null);
  const [hasSignature, setHasSignature] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const [dashRes, sigRes] = await Promise.all([
          fetch('/api/approvals/dashboard', { cache: 'no-store' }),
          fetch('/api/approvals/signature', { cache: 'no-store' }),
        ]);
        const dash = await dashRes.json();
        if (!dashRes.ok) throw new Error(dash.error);
        setData(dash);
        if (sigRes.ok) setHasSignature((await sigRes.json()).hasSignature);
      } catch (err) {
        console.error(err);
        toast.error('Could not load your dashboard.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) return <BrandLoader label="Loading your dashboard" />;
  if (!data) return <Card className="p-8 text-center text-sm text-ink-muted">Your dashboard could not be loaded.</Card>;

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-navy-900 via-navy-800 to-navy-700 p-6 text-white shadow-md">
        <div className="absolute right-0 top-0 -mr-10 -mt-10 h-64 w-64 rounded-full bg-gold-500/10 blur-2xl" />
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gold-400">
              <LuSparkles className="h-4 w-4" /> {ROLE_LABELS[role]}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">{greeting()}</h1>
            <p className="mt-1 text-xs text-slate-300">
              {data.pendingCount === 0
                ? 'Nothing is waiting for you right now.'
                : `${data.pendingCount} club function${data.pendingCount === 1 ? ' is' : 's are'} waiting for your decision.`}
            </p>
          </div>
          {data.pendingCount > 0 && (
            <Link
              href={`${base}/queue`}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gold-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-gold-600"
            >
              Review queue <LuArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      {!hasSignature && (
        <Link
          href={`${base}/signature`}
          className="flex items-center gap-3 rounded-card border border-gold-200 bg-gold-50 px-5 py-4 transition-colors hover:bg-gold-100/70"
        >
          <LuSignature className="h-5 w-5 shrink-0 text-gold-700" />
          <span className="flex-1 text-sm text-gold-900">
            <span className="font-semibold">Save your signature</span> to approve requests with a single click.
          </span>
          <LuArrowRight className="h-4 w-4 text-gold-700" />
        </Link>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href={`${base}/queue`} className="block rounded-card focus-visible:outline-offset-4">
          <StatCard label="Awaiting your decision" value={data.pendingCount} icon={LuClipboardCheck} tone="pending" />
        </Link>
        <StatCard label="With earlier approvers" value={data.upstreamCount} icon={LuHourglass} />
        <Link href={`${base}/history`} className="block rounded-card focus-visible:outline-offset-4">
          <StatCard label="Approved by you" value={data.approvedCount} icon={LuCircleCheck} tone="approved" />
        </Link>
        <Link href={`${base}/history`} className="block rounded-card focus-visible:outline-offset-4">
          <StatCard label="Rejected by you" value={data.rejectedCount} icon={LuCircleX} tone="rejected" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card className="flex items-center gap-4 p-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-50 text-navy-700">
            <LuChartColumn className="h-5 w-5" />
          </span>
          <div>
            <p className="text-2xl font-bold leading-none text-ink">{data.decidedThisMonth}</p>
            <p className="mt-1.5 text-xs font-medium text-ink-muted">Decisions this month</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-50 text-navy-700">
            <LuTimer className="h-5 w-5" />
          </span>
          <div>
            <p className="text-2xl font-bold leading-none text-ink">{formatHours(data.avgResponseHours)}</p>
            <p className="mt-1.5 text-xs font-medium text-ink-muted">Average time to decide (recent)</p>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Awaiting you */}
        <Panel
          title="Awaiting your decision"
          icon={LuClipboardCheck}
          action={
            data.pendingCount > 0 && (
              <Link href={`${base}/queue`} className="text-xs font-semibold text-navy-600 hover:underline">
                Open queue
              </Link>
            )
          }
        >
          {data.pending.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-ink-faint">You&apos;re all caught up.</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.pending.map((p) => {
                const days = daysUntil(p.functionDate);
                return (
                  <li key={p.approvalId}>
                    <Link href={`${base}/queue`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{p.clubName}</p>
                        <p className="truncate text-xs text-ink-muted">{p.functionName}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className={clsx('text-xs font-medium', days !== null && days <= 3 ? 'text-status-rejected' : 'text-ink')}>
                          {formatDate(p.functionDate)}
                        </p>
                        <p className="text-[11px] text-ink-faint">Waiting {timeSince(p.waitingSince)}</p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {/* Recent decisions */}
        <Panel
          title="Your recent decisions"
          icon={LuCircleCheck}
          action={
            <Link href={`${base}/history`} className="text-xs font-semibold text-navy-600 hover:underline">
              Full history
            </Link>
          }
        >
          {data.recent.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-ink-faint">No decisions yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.recent.map((r) => (
                <li key={r.approvalId}>
                  <Link
                    href={`/approvals/review/${r.bookingId}`}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{r.clubName || r.functionName}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {r.clubName ? r.functionName : r.bookingNumber} · {formatDateTime(r.decidedAt)}
                      </p>
                    </div>
                    <DecisionBadge decision={r.decision} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Upcoming */}
      <Panel title="Upcoming functions you approved" icon={LuCalendarDays}>
        {data.upcoming.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-faint">No upcoming fully-approved functions.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.upcoming.map((u) => (
              <li key={u.bookingId}>
                <Link
                  href={`/approvals/review/${u.bookingId}`}
                  className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-surface-muted"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{u.functionName}</p>
                    <p className="truncate text-xs text-ink-muted">
                      {[u.clubName, u.venue].filter(Boolean).join(' · ') || u.bookingNumber}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-medium text-ink">{formatDate(u.functionDate)}</p>
                    <p className="text-[11px] text-ink-faint">{relativeDays(u.functionDate)}</p>
                  </div>
                  <StatusBadge status="approved" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
