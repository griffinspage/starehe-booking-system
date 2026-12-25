'use client';

import { peekCached, fetchCached, clearClientCache } from '@/lib/clientCache';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import notify from '@/lib/notify';
import { watchDocuments } from '@/lib/documentsWatcher';
import {
  LuCheck,
  LuX,
  LuClipboardCheck,
  LuChevronDown,
  LuCalendar,
  LuUsers,
  LuMapPin,
  LuClock,
  LuSend,
  LuSearch,
  LuRefreshCw,
  LuMaximize2,
  LuPenLine,
  LuHourglass,
  LuOctagonPause,
  LuArrowRight,
  LuListChecks,
  LuClipboardList,
} from 'react-icons/lu';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Textarea from '@/components/ui/Textarea';
import Select from '@/components/ui/Select';
import BrandLoader from '@/components/brand/BrandLoader';
import BookingDetails from '@/components/approvals/BookingDetails';
import SignatureChooser from '@/components/approvals/SignatureChooser';
import StampButton from '@/components/approvals/StampButton';
import StageProgress from '@/components/approvals/StageProgress';
import { ROLE_LABELS, STAGE_TO_ROLE, APPROVAL_MODE, listRoles } from '@/utils/approvalStages';
import { daysUntil, formatDate, formatDateTime, relativeDays, timeSince } from '@/utils/time';

const SORTS = {
  soonest: { label: 'Soonest function', fn: (a, b) => String(a.functionDate).localeCompare(String(b.functionDate)) },
  waiting: { label: 'Waiting longest', fn: (a, b) => String(a.waitingSince).localeCompare(String(b.waitingSince)) },
  recent: { label: 'Recently submitted', fn: (a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)) },
};

const SIGNATURE_URL_TTL_MS = 8 * 60 * 1000; // server issues 10-minute links

function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

/** "Signed: SM2, SM4 · Still to sign: SM1, SM3" — who else has acted on this request. */
function SignedLine({ item }) {
  const signed = (item.chain || []).filter((c) => c.decision === 'approved').map((c) => c.role);
  const others = item.othersWaiting || [];
  if (!signed.length && !others.length) return null;
  return (
    <span className="mt-1.5 block text-[11px] text-ink-muted">
      {signed.length > 0 && (
        <>
          Signed: <span className="font-semibold text-brand">{listRoles(signed)}</span>
        </>
      )}
      {signed.length > 0 && others.length > 0 && <span className="mx-1.5 text-ink-faint">·</span>}
      {others.length > 0 && (
        <>
          Also still to sign: <span className="font-semibold text-night">{listRoles(others)}</span>
        </>
      )}
    </span>
  );
}

function Meta({ icon: Icon, children, tone }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5 text-xs', tone || 'text-ink-muted')}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {children}
    </span>
  );
}

/** Collapsed summary + expandable review/decision panel for one request. */
function QueueCard({ item, role, expanded, onToggle, details, onFlag, flaggingId, saved, signatureHref, onDecided, onStale }) {
  const [comment, setComment] = useState('');
  const [welfareNote, setWelfareNote] = useState(''); // Welfare's note to the patron on the requisition
  const [submitting, setSubmitting] = useState(null);
  const chooserRef = useRef(null);
  // The Head of Student Welfare and the Director sign the requisition form as well.
  const requisitionChooserRef = useRef(null);
  const isDirector = role === 'director';
  const signsRequisition = role === 'welfare_head' || isDirector;
  // Functions that also need the Director: nothing goes to the patron or the
  // kitchen until the Director (who signs last) has signed both forms.
  const directorSignsLast = !isDirector && (item.chain || []).some((c) => c.role === 'director');
  // The Principal only signs (approves); there is no rejection at that stage.
  const canReject = role !== 'principal';
  // On functions that also need the Principal, the master list goes to the
  // patron once both Welfare and the Principal have signed (in any order).
  const principalStillToSign = (item.chain || []).some((c) => c.role === 'principal' && c.decision === 'pending');
  // One-click stamps (one per document the approver signs)
  const [stampMaster, setStampMaster] = useState(false);
  const [stampRequisition, setStampRequisition] = useState(false);
  const days = daysUntil(item.functionDate);
  const urgent = days !== null && days <= 3;
  const panelId = `approval-panel-${item.approvalId}`;

  async function decide(decision) {
    if (decision === 'rejected' && !comment.trim()) {
      notify.warning('Reason needed', 'Add a short reason so the patron knows why the request was rejected.');
      return;
    }

    let signature = null;
    let requisitionSignature = null;
    if (decision === 'approved') {
      signature = await chooserRef.current?.getSignature();
      if (!signature) {
        notify.warning(
          'Signature needed',
          signsRequisition
            ? 'Sign the master list: choose your saved signature or sign in the box.'
            : 'Choose your saved signature or sign in the box before approving.'
        );
        return;
      }
      if (signsRequisition) {
        requisitionSignature = await requisitionChooserRef.current?.getSignature();
        if (!requisitionSignature) {
          notify.warning('Requisition signature needed', 'Sign the requisition form as well: choose your saved signature or sign in the box.');
          return;
        }
      }
    }

    setSubmitting(decision);
    try {
      const formData = new FormData();
      formData.append('approvalId', item.approvalId);
      formData.append('decision', decision);
      formData.append('comment', comment.trim());
      if (signature) {
        formData.append('signatureSource', signature.source);
        if (signature.source === 'drawn') formData.append('signature', signature.blob, 'signature.png');
        if (stampMaster) formData.append('signatureStamp', '1');
      }
      if (requisitionSignature) {
        formData.append('requisitionSignatureSource', requisitionSignature.source);
        if (requisitionSignature.source === 'drawn') {
          formData.append('requisitionSignature', requisitionSignature.blob, 'requisition-signature.png');
        }
        if (stampRequisition) formData.append('requisitionSignatureStamp', '1');
        if (welfareNote.trim()) formData.append('welfareNote', welfareNote.trim());
      }

      const res = await fetch('/api/approvals/decide', { method: 'POST', body: formData });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 409) {
          notify.warning('This request has changed', data.error || 'It was updated by someone else. Your queue has been refreshed.');
        } else {
          notify.fromResponse(data, "Couldn't record your decision");
        }
        // 409 = the booking changed underneath us (e.g. suspended by the Director)
        if (res.status === 409) onStale?.();
        return;
      }

      if (data.final) {
        // Approval is saved. The documents go out in the background; the
        // watcher reports the real outcome (and offers Retry if needed).
        notify.success('Final approval recorded', `“${item.functionName}” is fully approved and signed.`);
        watchDocuments({ bookingId: data.bookingId, kind: 'approved', functionName: item.functionName });
      } else if (decision === 'approved' && data.toDirector && role !== 'director') {
        notify.success('Approved and signed', 'Your signature is recorded. Once every approver has signed, it goes to the Director for the final signature.');
      } else if (data.requisitionSent) {
        notify.success(
          'Approved and signed',
          'The requisition has gone to the Kitchen Department. The signed master list goes to the patron once the Principal signs.'
        );
      } else if (decision === 'approved' && role === 'principal') {
        notify.success('Approved and signed', 'Your signature is recorded. The master list goes to the patron once the Head of Student Welfare signs.');
      } else if (decision === 'approved') {
        notify.success(
          'Approved and signed',
          APPROVAL_MODE === 'parallel'
            ? 'Your signature is recorded. The patron and the other approvers have been told.'
            : 'The request has moved to the next approver.'
        );
      } else {
        notify.success('Request rejected', 'The patron has been notified with your reason.');
      }
      onDecided(item.approvalId);
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <Card
      className={clsx(
        'overflow-hidden p-0 transition-shadow',
        expanded ? 'shadow-card-hover ring-1 ring-navy-200' : 'hover:shadow-card-hover'
      )}
    >
      {/* Collapsed summary */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="flex w-full items-start gap-4 p-4 text-left sm:p-5"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy-600 font-display text-sm font-bold text-white">
          {initials(item.clubName)}
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-sm font-bold text-navy-900">{item.clubName}</span>
            {urgent && (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-red-200">
                {days < 0 ? 'Date passed' : days === 0 ? 'Today' : `In ${days} day${days === 1 ? '' : 's'}`}
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-sm text-ink">{item.functionName}</span>
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            <Meta icon={LuCalendar} tone={urgent ? 'font-semibold text-red-700' : undefined}>
              {formatDate(item.functionDate)}
              {!urgent && days !== null && <span className="text-ink-faint">· {relativeDays(item.functionDate)}</span>}
            </Meta>
            <Meta icon={LuSend}>Submitted {formatDateTime(item.submittedAt)}</Meta>
            <Meta icon={LuUsers}>
              {item.studentCount} {item.studentCount === 1 ? 'student' : 'students'}
            </Meta>
            {item.venue && <Meta icon={LuMapPin}>{item.venue}</Meta>}
          </span>
          <SignedLine item={item} />
        </span>

        <span className="hidden shrink-0 flex-col items-end gap-2 md:flex">
          <StageProgress chain={item.chain} current={role} compact />
          <span className="inline-flex items-center gap-1 text-[11px] text-ink-faint">
            <LuHourglass className="h-3 w-3" /> With you for {timeSince(item.waitingSince)}
          </span>
        </span>

        <LuChevronDown
          className={clsx('mt-1 h-5 w-5 shrink-0 text-ink-faint transition-transform', expanded && 'rotate-180')}
        />
      </button>

      {/* Expanded review + decision */}
      {expanded && (
        <div id={panelId} className="animate-expand-in border-t border-border bg-surface-panel p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-xs text-ink-faint">Booking #{item.bookingNumber}</p>
            <Link
              href={`/approvals/review/${item.bookingId}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-navy-100 bg-white px-3 py-1 text-xs font-semibold text-navy-600 transition-colors hover:border-navy-200 hover:bg-navy-50"
            >
              <LuMaximize2 className="h-3.5 w-3.5" /> Open full page
            </Link>
          </div>

          {details?.status === 'loading' && <BrandLoader variant="inline" label="Loading booking details" />}
          {details?.status === 'error' && (
            <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              Could not load this booking&apos;s details. Collapse and reopen to try again.
            </p>
          )}

          {details?.status === 'ready' && (
            <>
              <BookingDetails data={details.data} onFlag={onFlag} flaggingId={flaggingId} />

              <section className="mt-4 rounded-xl border-2 border-navy-100 bg-white p-4 sm:p-5">
                <h3 className="mb-4 flex items-center gap-2 font-body text-sm font-semibold text-navy-900">
                  <LuPenLine className="h-4 w-4 text-gold-600" /> Your decision — {ROLE_LABELS[role]}
                </h3>

                <Textarea
                  label={canReject ? 'Comment (required if rejecting)' : 'Comment (optional)'}
                  placeholder={canReject ? 'Conditions, notes, or the reason for rejecting…' : 'Any notes for the patron…'}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={2}
                />

                {signsRequisition ? (
                  <div className="mt-4 grid gap-4 lg:grid-cols-2">
                    <div className="rounded-lg border border-border p-3 sm:p-4">
                      <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink">
                        <LuListChecks className="h-4 w-4 text-navy-600" /> Sign the master list
                      </p>
                      <p className="mb-3 text-xs text-ink-muted">
                        {isDirector ? 'The final signature, with every other approver’s.' : 'Appears with the four Senior Masters’ signatures.'}
                      </p>
                      <SignatureChooser ref={chooserRef} saved={saved} signatureHref={signatureHref} />
                      <div className="mt-3">
                        <StampButton stamp={saved?.stamp} stamped={stampMaster} onChange={setStampMaster} stampHref={signatureHref} />
                      </div>
                    </div>
                    <div className="rounded-lg border border-border p-3 sm:p-4">
                      <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink">
                        <LuClipboardList className="h-4 w-4 text-navy-600" /> Sign the requisition form
                      </p>
                      <p className="mb-3 text-xs text-ink-muted">
                        {isDirector
                          ? 'Signed with the Head of Student Welfare. It then goes to the Kitchen Department, who sign it and send it to the patron.'
                          : directorSignsLast
                            ? 'The Director signs it after you; then it goes to the Kitchen Department, who sign it and send it to the patron.'
                            : 'Only you sign it. It goes to the Kitchen Department, who sign it and send it to the patron.'}
                      </p>
                      <SignatureChooser ref={requisitionChooserRef} saved={saved} signatureHref={signatureHref} />
                      <div className="mt-3">
                        <StampButton stamp={saved?.stamp} stamped={stampRequisition} onChange={setStampRequisition} stampHref={signatureHref} />
                      </div>
                      {!isDirector && (
                      <div className="mt-4">
                        <Textarea
                          id={`welfare-note-${item.approvalId}`}
                          label="Note to the patron (optional)"
                          rows={2}
                          maxLength={500}
                          placeholder="e.g. The bus drivers have been told to be on standby from 8:00 am."
                          value={welfareNote}
                          onChange={(e) => setWelfareNote(e.target.value)}
                        />
                        <p className="mt-1 text-[11px] text-ink-faint">
                          Printed on the requisition form. The kitchen sees it too. {welfareNote.length}/500
                        </p>
                      </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-4">
                    <p className="label">Signature (required to approve)</p>
                    <SignatureChooser ref={chooserRef} saved={saved} signatureHref={signatureHref} />
                    <div className="mt-3">
                      <StampButton stamp={saved?.stamp} stamped={stampMaster} onChange={setStampMaster} stampHref={signatureHref} />
                    </div>
                  </div>
                )}

                {signsRequisition && (
                  <p className="mt-3 text-xs text-ink-muted">
                    {directorSignsLast
                      ? 'This function also needs the Director. Once every other approver has signed, the master list and the requisition go to the Director; the patron and the kitchen receive them after the Director signs.'
                      : principalStillToSign
                        ? 'Approving sends the requisition to the kitchen now. This function also needs the Principal: the signed master list goes to the patron once the Principal has signed too.'
                        : 'Approving sends the signed master list to the patron and the requisition to the kitchen at the same time.'}{' '}
                    {directorSignsLast ? '' : 'The patron receives the requisition from the kitchen once they sign it. '}You can carry on working meanwhile.
                  </p>
                )}

                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-end">
                  {canReject && (
                    <Button
                      variant="danger"
                      icon={LuX}
                      className="sm:w-auto"
                      loading={submitting === 'rejected'}
                      disabled={submitting !== null}
                      onClick={() => decide('rejected')}
                    >
                      Reject
                    </Button>
                  )}
                  <Button
                    variant="gold"
                    icon={LuCheck}
                    className="sm:w-auto"
                    loading={submitting === 'approved'}
                    disabled={submitting !== null}
                    onClick={() => decide('approved')}
                  >
                    {signsRequisition ? 'Approve & sign both' : 'Approve & sign'}
                  </Button>
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

/**
 * stage: approver portal segment (/approvals/<stage>), or pass role +
 * signatureHref directly (the Director signs from the Director portal).
 */
export default function ApprovalQueue({ stage, role: roleProp, signatureHref: signatureHrefProp }) {
  const role = roleProp || STAGE_TO_ROLE[stage];
  const signatureLink = signatureHrefProp || `/approvals/${stage}/signature`;
  const [items, setItems] = useState([]);
  const [upstreamCount, setUpstreamCount] = useState(0);
  const [suspended, setSuspended] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [details, setDetails] = useState({}); // bookingId → { status, data }
  const [flaggingId, setFlaggingId] = useState(null);
  const [saved, setSaved] = useState(null);
  const savedFetchedAt = useRef(0);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('soonest');

  const loadQueue = useCallback(async ({ quiet = false } = {}) => {
    const cached = quiet ? null : peekCached('/api/approvals/queue');
    if (cached) {
      // Show the last-loaded queue at once; fresh data replaces it below.
      setItems(cached.items || []);
      setUpstreamCount(cached.upstreamCount || 0);
      setSuspended(cached.suspended || []);
      setLoading(false);
      setRefreshing(true);
    } else if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const { res, data } = await fetchCached('/api/approvals/queue');
      if (!res.ok) throw new Error(data.error);
      setItems(data.items || []);
      setUpstreamCount(data.upstreamCount || 0);
      setSuspended(data.suspended || []);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load your approval queue", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadSaved = useCallback(async () => {
    try {
      // Saved signature and saved stamp, side by side (stamp is optional).
      const [res, stampRes] = await Promise.all([
        fetch('/api/approvals/signature', { cache: 'no-store' }),
        fetch('/api/approvals/stamp', { cache: 'no-store' }).catch(() => null),
      ]);
      if (!res.ok) return;
      const signature = await res.json();
      const stamp = stampRes?.ok ? await stampRes.json().catch(() => null) : null;
      setSaved({ ...signature, stamp });
      savedFetchedAt.current = Date.now();
    } catch {
      /* signing by hand still works */
    }
  }, []);

  useEffect(() => {
    loadQueue();
    loadSaved();
  }, [loadQueue, loadSaved]);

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

  function toggle(item) {
    if (expandedId === item.approvalId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item.approvalId);
    const current = details[item.bookingId];
    if (!current || current.status === 'error') loadDetails(item.bookingId);
    // Saved-signature preview links expire; refresh if stale.
    if (Date.now() - savedFetchedAt.current > SIGNATURE_URL_TTL_MS) loadSaved();
  }

  async function setFlag(bookingId, studentId, flagType) {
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
      setDetails((d) => {
        const entry = d[bookingId];
        if (!entry?.data) return d;
        return {
          ...d,
          [bookingId]: {
            ...entry,
            data: { ...entry.data, students: entry.data.students.map((s) => (s.id === studentId ? json.student : s)) },
          },
        };
      });
      flagType ? notify.success('Student flagged', 'Other approvers will see the flag.') : notify.success('Flag cleared');
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setFlaggingId(null);
    }
  }

  function handleDecided(approvalId) {
    setItems((prev) => prev.filter((a) => a.approvalId !== approvalId));
    clearClientCache('/api/approvals'); // never re-show a decided request
    setExpandedId(null);
    window.dispatchEvent(new Event('approvals:changed'));
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? items.filter((i) =>
          [i.clubName, i.functionName, i.bookingNumber, i.venue, i.patronName]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        )
      : items;
    return [...filtered].sort(SORTS[sort].fn);
  }, [items, query, sort]);

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-navy-100 bg-navy-50 text-navy-700">
            <LuClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-navy-900">Approval Queue</h1>
            <p className="text-xs text-ink-muted">
              {loading
                ? 'Checking for requests…'
                : `${items.length} awaiting your decision${upstreamCount ? ` · ${upstreamCount} still waiting for ${role === 'director' ? 'the other approvers' : APPROVAL_MODE === 'parallel' ? 'the Senior Masters' : 'earlier approvers'}` : ''}`}
            </p>
          </div>
        </div>
        <Button variant="secondary" icon={LuRefreshCw} loading={refreshing} onClick={() => loadQueue({ quiet: true })}>
          Refresh
        </Button>
      </div>

      {!loading && items.length > 1 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search club, function, booking number or venue"
              className="input-field pl-9"
            />
          </div>
          <div className="sm:w-52">
            <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort requests">
              {Object.entries(SORTS).map(([key, s]) => (
                <option key={key} value={key}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      )}

      {loading ? (
        <BrandLoader variant="inline" label="Loading your approval queue" />
      ) : items.length === 0 ? (
        <Card className="p-12 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-brand-100 bg-brand-50 text-brand">
            <LuCheck className="h-6 w-6" />
          </div>
          <h3 className="font-display text-base font-bold text-navy-900">All caught up</h3>
          <p className="mt-1 text-xs text-ink-muted">No requests are waiting for your approval right now.</p>
          {upstreamCount > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-ink-faint">
              <LuClock className="h-3.5 w-3.5" /> {upstreamCount} request{upstreamCount === 1 ? ' is' : 's are'} still
              waiting for {role === 'director' ? 'the other approvers to sign' : APPROVAL_MODE === 'parallel' ? 'the Senior Masters to sign' : 'earlier approvers'}.
            </p>
          )}
        </Card>
      ) : visible.length === 0 ? (
        <Card className="p-8 text-center text-sm text-ink-faint">No requests match &ldquo;{query}&rdquo;.</Card>
      ) : (
        <div className="space-y-3">
          {visible.map((item) => (
            <QueueCard
              key={item.approvalId}
              item={item}
              role={role}
              expanded={expandedId === item.approvalId}
              onToggle={() => toggle(item)}
              details={details[item.bookingId]}
              onFlag={(studentId, flagType) => setFlag(item.bookingId, studentId, flagType)}
              flaggingId={flaggingId}
              saved={saved}
              signatureHref={signatureLink}
              onDecided={handleDecided}
              onStale={() => {
                setExpandedId(null);
                loadQueue({ quiet: true });
              }}
            />
          ))}
        </div>
      )}

      {!loading && suspended.length > 0 && <SuspendedList items={suspended} />}
    </div>
  );
}

/**
 * Bookings the Director has suspended. Shown to every approver, whether or
 * not the booking has reached their stage, and read-only until lifted.
 */
function SuspendedList({ items }) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <LuOctagonPause className="h-4 w-4 text-ember" />
        <h2 className="font-display text-[15px] font-semibold text-night">Suspended by Director</h2>
        <span className="rounded-full bg-ember-50 px-2 py-0.5 text-[11px] font-semibold text-ember-700">{items.length}</span>
      </div>
      <div className="space-y-2">
        {items.map((s) => (
          <Link
            key={s.bookingId}
            href={`/approvals/review/${s.bookingId}`}
            className="group flex flex-col gap-3 rounded-card border border-ember-200 bg-white p-4 transition-colors hover:border-ember-300 sm:flex-row sm:items-center"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-semibold text-night">{s.clubName}</p>
                <span className="badge-rejected py-0.5 text-[11px]">Suspended by Director</span>
              </div>
              <p className="mt-0.5 truncate text-xs text-ink-muted">
                {s.functionName} · {formatDate(s.functionDate)} · <span className="font-mono">{s.bookingNumber}</span>
              </p>
              <p className="mt-1.5 line-clamp-2 text-xs text-ember-800/80">&ldquo;{s.reason}&rdquo;</p>
            </div>
            <div className="flex items-center gap-4 sm:shrink-0">
              <StageProgress chain={s.chain} compact />
              <LuArrowRight className="h-4 w-4 text-ink-faint group-hover:text-ember" />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
