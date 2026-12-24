'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import notify from '@/lib/notify';
import { LuCircleCheck, LuCircleX, LuArrowRight, LuSignature, LuTimer, LuChartColumn, LuOctagonPause } from 'react-icons/lu';
import Card from '@/components/ui/Card';
import StatCard from '@/components/ui/StatCard';
import StatusBadge from '@/components/ui/StatusBadge';
import BrandLoader from '@/components/brand/BrandLoader';
import { ROLE_LABELS, STAGE_TO_ROLE, APPROVAL_MODE, prerequisitesFor } from '@/utils/approvalStages';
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

function Panel({ title, action, children, className }) {
  return (
    <section className={clsx('rounded-card border border-border bg-white', className)}>
      <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
        <h2 className="font-display text-[15px] font-semibold text-night">{title}</h2>
        {action}
      </header>
      <div>{children}</div>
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

export default function ApproverDashboard({ params }) {
  const { stage } = params;
  const role = STAGE_TO_ROLE[stage];
  // Only stages that wait for others have an "on its way to you" count
  const hasUpstream = prerequisitesFor(role).length > 0;
  const base = `/approvals/${stage}`;
  const [data, setData] = useState(null);
  const [hasSignature, setHasSignature] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const cachedDash = peekCached('/api/approvals/dashboard');
      const cachedSig = peekCached('/api/approvals/signature');
      if (cachedDash) {
        setData(cachedDash);
        if (cachedSig) setHasSignature(cachedSig.hasSignature);
        setLoading(false);
      }
      try {
        const [{ res: dashRes, data: dash }, { res: sigRes, data: sig }] = await Promise.all([
          fetchCached('/api/approvals/dashboard'),
          fetchCached('/api/approvals/signature'),
        ]);
        if (!dashRes.ok) throw new Error(dash.error);
        setData(dash);
        if (sigRes.ok) setHasSignature(sig.hasSignature);
      } catch (err) {
        console.error(err);
        notify.error("Couldn't load your dashboard", 'Please refresh the page to try again.');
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
      {/* Header */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-clay">{ROLE_LABELS[role]}</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-night">Dashboard</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {greeting()}.{' '}
            {data.pendingCount === 0
              ? 'Nothing is waiting for you right now.'
              : `${data.pendingCount} club function${data.pendingCount === 1 ? ' is' : 's are'} waiting for your decision.`}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`${base}/history`} className="btn-secondary">
            History
          </Link>
          <Link href={`${base}/queue`} className="btn-primary">
            Open queue <LuArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {!hasSignature && (
        <Link
          href={`${base}/signature`}
          className="group flex items-center gap-3 rounded-card border border-border bg-white px-5 py-4 transition-colors hover:border-clay/40"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-butter text-clay">
            <LuSignature className="h-4 w-4" />
          </span>
          <span className="flex-1 text-sm text-ink-muted">
            <span className="font-semibold text-night">Save your signature</span> to approve requests with a single click.
          </span>
          <LuArrowRight className="h-4 w-4 text-ink-faint group-hover:text-clay" />
        </Link>
      )}

      {data.suspendedCount > 0 && (
        <Link
          href={`${base}/queue`}
          className="group flex items-center gap-3 rounded-card border border-ember-200 bg-white px-5 py-4 transition-colors hover:border-ember-300"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ember-50 text-ember">
            <LuOctagonPause className="h-4 w-4" />
          </span>
          <span className="flex-1 text-sm text-ink-muted">
            <span className="font-semibold text-night">
              {data.suspendedCount} booking{data.suspendedCount === 1 ? '' : 's'} suspended by the Director.
            </span>{' '}
            No approvals can be recorded on {data.suspendedCount === 1 ? 'it' : 'them'} until lifted.
          </span>
          <LuArrowRight className="h-4 w-4 text-ink-faint group-hover:text-ember" />
        </Link>
      )}

      {/* Numbers at a glance */}
      <div className={clsx('grid grid-cols-2 gap-4', hasUpstream ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        <StatCard
          featured
          label="Awaiting you"
          value={data.pendingCount}
          hint={data.pendingCount ? 'Ready for your signature' : 'All caught up'}
          href={`${base}/queue`}
        />
        {hasUpstream && (
          <StatCard
            label={APPROVAL_MODE === 'parallel' ? 'Waiting for Senior Masters' : 'With earlier approvers'}
            value={data.upstreamCount}
            tone="pending"
            hint="Will reach you next"
          />
        )}
        <StatCard label="Approved by you" value={data.approvedCount} tone="approved" hint="All time" href={`${base}/history`} />
        <StatCard label="Rejected by you" value={data.rejectedCount} tone="rejected" hint="All time" href={`${base}/history`} />
      </div>

      <div className="flex flex-wrap gap-x-8 gap-y-2 rounded-card border border-border bg-white px-5 py-3.5 text-sm text-ink-muted">
        <span className="flex items-center gap-2">
          <LuChartColumn className="h-4 w-4 text-ink-faint" />
          <span className="font-semibold text-night">{data.decidedThisMonth}</span> decisions this month
        </span>
        <span className="flex items-center gap-2">
          <LuTimer className="h-4 w-4 text-ink-faint" />
          <span className="font-semibold text-night">{formatHours(data.avgResponseHours)}</span> average time to decide
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Awaiting you */}
        <Panel title="Awaiting your decision" action={data.pendingCount > 0 && <PanelLink href={`${base}/queue`}>Open queue</PanelLink>}>
          {data.pending.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-ink-faint">You&apos;re all caught up.</p>
          ) : (
            <ul className="divide-y divide-border-subtle pb-2">
              {data.pending.map((p) => {
                const days = daysUntil(p.functionDate);
                return (
                  <li key={p.approvalId}>
                    <Link href={`${base}/queue`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-panel">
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
        <Panel title="Your recent decisions" action={<PanelLink href={`${base}/history`}>Full history</PanelLink>}>
          {data.recent.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-ink-faint">No decisions yet.</p>
          ) : (
            <ul className="divide-y divide-border-subtle pb-2">
              {data.recent.map((r) => (
                <li key={r.approvalId}>
                  <Link
                    href={`/approvals/review/${r.bookingId}`}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-surface-panel"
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
      <Panel title="Upcoming functions you approved">
        {data.upcoming.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-ink-faint">No upcoming fully-approved functions.</p>
        ) : (
          <ul className="divide-y divide-border-subtle pb-2">
            {data.upcoming.map((u) => (
              <li key={u.bookingId}>
                <Link
                  href={`/approvals/review/${u.bookingId}`}
                  className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-surface-panel"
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
