'use client';

import { peekCached, fetchCached, clearClientCache } from '@/lib/clientCache';
import { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import notify from '@/lib/notify';
import { LuSearch, LuBan, LuPlay, LuMail, LuPhone } from 'react-icons/lu';
import Button from '@/components/ui/Button';
import BrandLoader from '@/components/brand/BrandLoader';
import NoteModal from '@/components/director/NoteModal';
import { formatDate, formatDateTime } from '@/utils/time';

const FILTERS = [
  { key: 'all', label: 'All clubs' },
  { key: 'active', label: 'Active' },
  { key: 'suspended', label: 'Suspended' },
];

function ClubCard({ club, onSuspend, onReinstate }) {
  const c = club;
  const suspended = Boolean(c.suspension);

  return (
    <div className={clsx('flex flex-col rounded-card border bg-white', suspended ? 'border-ember-200' : 'border-border')}>
      <div className="flex items-start justify-between gap-3 p-5 pb-4">
        <div className="min-w-0">
          <p className="truncate font-display text-[15px] font-semibold text-night">{c.clubName}</p>
          <p className="mt-0.5 truncate text-xs text-ink-muted">{c.patronName || 'Patron'}</p>
        </div>
        {suspended ? (
          <span className="badge-rejected shrink-0">Suspended</span>
        ) : (
          <span className="badge-approved shrink-0">Active</span>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-2 border-y border-border-subtle px-5 py-3 text-center">
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Bookings</dt>
          <dd className="mt-0.5 font-display text-lg font-semibold text-night">{c.totalBookings}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Approved</dt>
          <dd className="mt-0.5 font-display text-lg font-semibold text-night">{c.approved}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">In progress</dt>
          <dd className="mt-0.5 font-display text-lg font-semibold text-night">{c.inProgress}</dd>
        </div>
      </dl>

      <div className="flex-1 space-y-1.5 px-5 py-3 text-xs text-ink-muted">
        <p className="flex items-center gap-2 truncate">
          <LuMail className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
          <a href={`mailto:${c.email}`} className="truncate hover:text-brand">
            {c.email}
          </a>
        </p>
        {c.phone && (
          <p className="flex items-center gap-2">
            <LuPhone className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
            <a href={`tel:${c.phone}`} className="hover:text-brand">
              {c.phone}
            </a>
          </p>
        )}
        <p className="text-ink-faint">
          Registered {formatDate(c.registeredAt)}
          {c.lastBookingAt ? ` · last booked ${formatDate(c.lastBookingAt)}` : ' · no bookings yet'}
        </p>
      </div>

      {suspended && (
        <div className="mx-5 mb-3 rounded-lg bg-ember-50 px-3 py-2.5 text-xs">
          <p className="font-semibold text-ember-800">Your note to the patron</p>
          <p className="mt-1 line-clamp-4 whitespace-pre-line text-ember-900/80">{c.suspension.note}</p>
          <p className="mt-1.5 text-ember-800/60">{formatDateTime(c.suspension.suspendedAt)}</p>
        </div>
      )}

      <div className="border-t border-border-subtle px-5 py-3">
        {suspended ? (
          <Button variant="secondary" icon={LuPlay} className="w-full py-2" onClick={() => onReinstate(c)}>
            Reinstate club
          </Button>
        ) : (
          <button
            onClick={() => onSuspend(c)}
            className="flex w-full items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold text-ember transition-colors hover:bg-ember-50"
          >
            <LuBan className="h-4 w-4" /> Suspend club
          </button>
        )}
      </div>
    </div>
  );
}

export default function DirectorClubsPage() {
  const [clubs, setClubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [modal, setModal] = useState(null); // { type: 'suspend'|'reinstate', club }

  const load = useCallback(async () => {
    const cached = peekCached('/api/director/clubs');
    if (cached) {
      setClubs(cached.clubs || []);
      setLoading(false);
    }
    try {
      const { res, data } = await fetchCached('/api/director/clubs');
      if (!res.ok) throw new Error(data.error);
      setClubs(data.clubs || []);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load clubs", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit(action, club, note) {
    try {
      const res = await fetch('/api/director/clubs/suspension', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patronId: club.patronId, action, note: note || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't update the club");
        return false;
      }
      if (action === 'suspend') {
        notify.success(`${club.clubName} suspended`, 'The patron will see your note on their dashboard and cannot book until reinstated.');
      } else {
        notify.success(`${club.clubName} reinstated`, 'The patron has been notified and can book resources again.');
      }
      clearClientCache('/api/director');
      await load();
      return true;
    } catch (err) {
      console.error(err);
      notify.network();
      return false;
    }
  }

  const suspendedCount = clubs.filter((c) => c.suspension).length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clubs
      .filter((c) => (filter === 'all' ? true : filter === 'suspended' ? c.suspension : !c.suspension))
      .filter((c) => !q || [c.clubName, c.patronName, c.email].filter(Boolean).some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => Number(Boolean(b.suspension)) - Number(Boolean(a.suspension)) || a.clubName.localeCompare(b.clubName));
  }, [clubs, query, filter]);

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow text-clay">Director</p>
        <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-night">Clubs</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {loading
            ? 'Loading registered clubs…'
            : `${clubs.length} registered club${clubs.length === 1 ? '' : 's'}${suspendedCount ? ` · ${suspendedCount} suspended` : ''}. A suspended club can still sign in but cannot book resources.`}
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search club, patron or email" className="input-field pl-9" />
        </div>
        <div className="inline-flex rounded-lg border border-border bg-white p-1" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={clsx(
                'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                filter === f.key ? 'bg-night text-white' : 'text-ink-muted hover:text-night'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <BrandLoader variant="inline" label="Loading clubs" />
      ) : visible.length === 0 ? (
        <div className="rounded-card border border-border bg-white p-10 text-center text-sm text-ink-muted">No clubs match.</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((c) => (
            <ClubCard
              key={c.patronId}
              club={c}
              onSuspend={(club) => setModal({ type: 'suspend', club })}
              onReinstate={(club) => setModal({ type: 'reinstate', club })}
            />
          ))}
        </div>
      )}

      <NoteModal
        open={modal?.type === 'suspend'}
        onClose={() => setModal(null)}
        title={`Suspend ${modal?.club?.clubName || 'club'}?`}
        description="The patron keeps access to the portal but can't book resources or submit requisitions. Bookings already in approval are not affected."
        label="Note to the patron (shown on their dashboard)"
        placeholder="e.g. Bookings are paused until the club's outstanding report from the last trip is submitted to my office."
        confirmLabel="Suspend club"
        variant="danger"
        onConfirm={(text) => submit('suspend', modal.club, text)}
      />
      <NoteModal
        open={modal?.type === 'reinstate'}
        onClose={() => setModal(null)}
        title={`Reinstate ${modal?.club?.clubName || 'club'}?`}
        description="The patron can book resources again and is notified."
        label="Note to the patron (optional)"
        placeholder="e.g. Thank you for submitting the report."
        confirmLabel="Reinstate club"
        required={false}
        minLength={0}
        onConfirm={(text) => submit('reinstate', modal.club, text)}
      />
    </div>
  );
}
