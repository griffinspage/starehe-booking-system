'use client';

import { peekCached, fetchCached, clearClientCache } from '@/lib/clientCache';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import notify from '@/lib/notify';
import { LuHistory, LuSearch, LuCircleCheck, LuCircleX, LuDownload, LuChevronRight } from 'react-icons/lu';
import Card from '@/components/ui/Card';
import Select from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import StatusBadge from '@/components/ui/StatusBadge';
import BrandLoader from '@/components/brand/BrandLoader';
import DocumentsStatus from '@/components/approvals/DocumentsStatus';
import { formatDate, formatDateTime } from '@/utils/time';

const PAGE_SIZE = 25;
const PERIODS = {
  all: { label: 'All time', days: null },
  30: { label: 'Last 30 days', days: 30 },
  90: { label: 'Last 90 days', days: 90 },
  365: { label: 'Last 12 months', days: 365 },
};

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

function toCsv(rows) {
  const header = ['Decided', 'Decision', 'Club', 'Function', 'Booking No.', 'Function date', 'Booking status', 'Decided by', 'Comment'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [header, ...rows.map((r) => [
    formatDateTime(r.decidedAt, ''),
    r.decision,
    r.clubName,
    r.functionName,
    r.bookingNumber,
    r.functionDate,
    r.bookingStatus,
    r.decidedBy,
    r.comment,
  ])]
    .map((line) => line.map(esc).join(','))
    .join('\r\n');
}

export default function ApprovalHistoryPage() {
  const [items, setItems] = useState([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [decision, setDecision] = useState('all');
  const [period, setPeriod] = useState('all');
  const [shown, setShown] = useState(PAGE_SIZE);

  const load = useCallback(async ({ fresh = false, quiet = false } = {}) => {
    const url = '/api/approvals/history';
    if (fresh) clearClientCache(url);
    const cached = peekCached(url);
    if (cached) {
      setItems(cached.items || []);
      setTruncated(!!cached.truncated);
      setLoading(false);
    }
    try {
      const { res, data } = await fetchCached(url);
      if (!res.ok) throw new Error(data.error);
      setItems(data.items || []);
      setTruncated(!!data.truncated);
    } catch (err) {
      console.error(err);
      if (!quiet) notify.error("Couldn't load your approval history", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // While any documents are still being sent, refresh quietly so the status
  // changes on its own (for up to two minutes).
  const sending = items.some((r) => r.documents?.status === 'processing');
  useEffect(() => {
    if (!sending) return undefined;
    let rounds = 0;
    const timer = setInterval(() => {
      rounds += 1;
      if (rounds > 30) clearInterval(timer);
      load({ fresh: true, quiet: true });
    }, 4000);
    return () => clearInterval(timer);
  }, [sending, load]);

  const refresh = useCallback(() => load({ fresh: true, quiet: true }), [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const days = PERIODS[period].days;
    const since = days ? Date.now() - days * 86400000 : null;
    return items.filter((r) => {
      if (decision !== 'all' && r.decision !== decision) return false;
      if (since && (!r.decidedAt || new Date(r.decidedAt).getTime() < since)) return false;
      if (!q) return true;
      return [r.clubName, r.functionName, r.bookingNumber, r.venue, r.comment]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [items, query, decision, period]);

  useEffect(() => setShown(PAGE_SIZE), [query, decision, period]);

  const approved = filtered.filter((r) => r.decision === 'approved').length;

  function exportCsv() {
    const blob = new Blob([`﻿${toCsv(filtered)}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `approval-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-navy-100 bg-navy-50 text-navy-700">
            <LuHistory className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-navy-900">Approval History</h1>
            <p className="text-xs text-ink-muted">
              {loading
                ? 'Loading…'
                : `${filtered.length} decision${filtered.length === 1 ? '' : 's'} · ${approved} approved · ${filtered.length - approved} rejected`}
            </p>
          </div>
        </div>
        {!loading && filtered.length > 0 && (
          <Button variant="secondary" icon={LuDownload} onClick={exportCsv}>
            Export CSV
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search club, function, booking number or comment"
            className="input-field pl-9"
          />
        </div>
        <div className="md:w-44">
          <Select value={decision} onChange={(e) => setDecision(e.target.value)} aria-label="Filter by decision">
            <option value="all">All decisions</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </Select>
        </div>
        <div className="md:w-44">
          <Select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Filter by period">
            {Object.entries(PERIODS).map(([key, p]) => (
              <option key={key} value={key}>
                {p.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {loading ? (
        <BrandLoader variant="inline" label="Loading your history" />
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center text-sm text-ink-faint">
          {items.length === 0 ? 'You have not made any decisions yet.' : 'No decisions match these filters.'}
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden p-0 md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted text-[11px] uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-4 py-3">Decided</th>
                  <th className="px-4 py-3">Club · Function</th>
                  <th className="px-4 py-3">Function date</th>
                  <th className="px-4 py-3">Your decision</th>
                  <th className="px-4 py-3">Booking now</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.slice(0, shown).map((r) => (
                  <tr key={r.approvalId} className="align-top hover:bg-surface-muted/60">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">{formatDateTime(r.decidedAt)}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{r.clubName || '—'}</p>
                      <p className="text-xs text-ink-muted">{r.functionName}</p>
                      <p className="font-mono text-[11px] text-ink-faint">{r.bookingNumber}</p>
                      {r.comment && (
                        <p className="mt-1 max-w-md truncate text-xs italic text-ink-muted" title={r.comment}>
                          &ldquo;{r.comment}&rdquo;
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink">{formatDate(r.functionDate)}</td>
                    <td className="px-4 py-3">
                      <DecisionBadge decision={r.decision} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-2">
                        <StatusBadge status={r.bookingStatus} />
                        <DocumentsStatus
                          bookingId={r.bookingId}
                          functionName={r.functionName}
                          documents={r.documents}
                          onChanged={refresh}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/approvals/review/${r.bookingId}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-navy-600 hover:underline"
                      >
                        View <LuChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {filtered.slice(0, shown).map((r) => (
              <div key={r.approvalId} className="card p-4">
                <Link href={`/approvals/review/${r.bookingId}`} className="block">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{r.clubName || r.functionName}</p>
                      <p className="truncate text-xs text-ink-muted">{r.functionName}</p>
                    </div>
                    <DecisionBadge decision={r.decision} />
                  </div>
                  <p className="mt-2 text-xs text-ink-faint">
                    Decided {formatDateTime(r.decidedAt)} · Function {formatDate(r.functionDate)}
                  </p>
                </Link>
                {r.documents && (
                  <div className="mt-3 border-t border-border pt-3">
                    <DocumentsStatus
                      bookingId={r.bookingId}
                      functionName={r.functionName}
                      documents={r.documents}
                      onChanged={refresh}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {shown < filtered.length && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => setShown((n) => n + PAGE_SIZE)}>
                Show more ({filtered.length - shown} remaining)
              </Button>
            </div>
          )}
          {truncated && (
            <p className="text-center text-xs text-ink-faint">Showing your 500 most recent decisions.</p>
          )}
        </>
      )}
    </div>
  );
}
