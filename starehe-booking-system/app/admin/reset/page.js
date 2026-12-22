'use client';

// Admin → Clear test data. Wipes every booking and the information attached
// to it so the system can start fresh, while keeping all accounts. Guarded by
// a typed confirmation phrase (checked again on the server).

import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { LuEraser, LuTrash2, LuShieldCheck, LuTriangleAlert, LuCircleCheck, LuRefreshCw } from 'react-icons/lu';
import notify from '@/lib/notify';
import { clearClientCache } from '@/lib/clientCache';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import BrandLoader from '@/components/brand/BrandLoader';

const CLEARS = [
  ['Every booking', 'club functions and teacher bookings'],
  ['Master lists and student rows', null],
  ['Requisitions, approvals and signed PDFs', 'including signature and stamp copies on documents'],
  ['Kitchen requisitions', null],
  ['Director suspensions', 'of bookings and of clubs'],
  ['Notifications, email log, returns and inventory logs', null],
  ['Teacher booking contacts', null],
];

const KEEPS = [
  ['Every account and its role', 'patrons, approvers, Director, kitchen, admins'],
  ['Club profiles and patron names', null],
  ['Saved signatures and stamps', null],
  ['Resources', 'all set back to available'],
  ['Academic term dates', null],
];

function Row({ title, detail, tone }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className={clsx('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', tone === 'clear' ? 'bg-ember' : 'bg-brand')} />
      <span className="text-sm text-ink">
        {title}
        {detail && <span className="block text-xs text-ink-muted">{detail}</span>}
      </span>
    </li>
  );
}

export default function ClearTestDataPage() {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [typed, setTyped] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/reset-test-data', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't load the current records");
        return;
      }
      setInfo(data);
    } catch {
      notify.network();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const phrase = info?.confirmPhrase || 'CLEAR TEST DATA';
  const matches = typed.trim().toUpperCase() === phrase;
  const nothingToClear = info && Object.values(info.clears).every((n) => !n);

  async function run() {
    if (!matches) return;
    setRunning(true);
    try {
      const res = await fetch('/api/admin/reset-test-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: typed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't clear the test data");
        return;
      }
      clearClientCache();
      setResult(data);
      setTyped('');
      if (data.storageWarning) {
        notify.warning('Records cleared — a few files remain', data.storageWarning);
      } else {
        notify.success('Test data cleared', 'The system is ready for real bookings. All accounts were kept.');
      }
      load();
    } catch {
      notify.network();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-ember-100 bg-ember-50 text-ember">
          <LuEraser className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold text-night">Clear test data</h1>
          <p className="text-sm text-ink-muted">Start fresh before going live: remove every test booking and its records, keep every account.</p>
        </div>
      </div>

      {result && (
        <Card className="border-brand-100 bg-brand-50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-brand">
            <LuCircleCheck className="h-4 w-4" /> Cleared
          </p>
          <p className="mt-1 text-sm text-ink">
            {result.summary?.bookings ?? 0} bookings ({result.summary?.teacherBookings ?? 0} teacher),{' '}
            {result.summary?.notifications ?? 0} notifications, {result.summary?.inventoryLogs ?? 0} inventory logs and{' '}
            {(result.files?.documents ?? 0) + (result.files?.signatures ?? 0)} stored files were removed.{' '}
            {result.summary?.resourcesReset ?? 0} resources were set back to available. New bookings start again at number 000001.
          </p>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-night">
            <LuTrash2 className="h-4 w-4 text-ember" /> Cleared
          </p>
          <ul className="space-y-2.5">
            {CLEARS.map(([title, detail]) => (
              <Row key={title} title={title} detail={detail} tone="clear" />
            ))}
          </ul>
          <p className="mt-4 text-xs text-ink-muted">Booking numbers restart at SBMS-{new Date().getFullYear()}-000001.</p>
        </Card>
        <Card className="p-5">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-night">
            <LuShieldCheck className="h-4 w-4 text-brand" /> Kept
          </p>
          <ul className="space-y-2.5">
            {KEEPS.map(([title, detail]) => (
              <Row key={title} title={title} detail={detail} tone="keep" />
            ))}
          </ul>
        </Card>
      </div>

      <Card className="border-ember-100 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-night">What is in the system now</p>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-night"
          >
            <LuRefreshCw className={clsx('h-3.5 w-3.5', loading && 'animate-spin')} /> Refresh
          </button>
        </div>

        {loading && !info ? (
          <BrandLoader variant="inline" label="Counting records" />
        ) : info ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Club functions', info.clears.clubBookings],
              ['Teacher bookings', info.clears.teacherBookings],
              ['Notifications', info.clears.notifications],
              ['Inventory logs', info.clears.inventoryLogs],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border bg-surface-panel px-3 py-2.5">
                <p className="font-display text-xl font-bold text-night">{value}</p>
                <p className="text-xs text-ink-muted">{label}</p>
              </div>
            ))}
          </div>
        ) : null}
        {info && (
          <p className="mt-3 text-xs text-ink-muted">
            {info.keeps.users} accounts and {info.keeps.resources} resources will be kept.
          </p>
        )}

        <div className="mt-5 rounded-lg border border-ember-100 bg-ember-50 p-4">
          <p className="flex items-start gap-2 text-sm text-ember-800">
            <LuTriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <span className="font-semibold">This cannot be undone.</span> Only do this while testing, before real bookings are
              made. Anyone signed in will see their lists empty.
            </span>
          </p>
          <label htmlFor="confirm-phrase" className="mt-4 block text-xs font-semibold text-ink">
            Type <span className="rounded bg-white px-1.5 py-0.5 font-mono text-ember">{phrase}</span> to confirm
          </label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              id="confirm-phrase"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck="false"
              placeholder={phrase}
              className="input-field flex-1 font-mono uppercase"
              disabled={running || nothingToClear}
            />
            <Button
              variant="danger"
              icon={LuEraser}
              className="sm:w-auto"
              loading={running}
              disabled={!matches || running || nothingToClear}
              onClick={run}
            >
              Clear test data
            </Button>
          </div>
          {nothingToClear && <p className="mt-2 text-xs text-ink-muted">There is nothing to clear right now.</p>}
        </div>
      </Card>
    </div>
  );
}
