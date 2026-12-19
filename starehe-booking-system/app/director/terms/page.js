'use client';

import { peekCached, fetchCached, clearClientCache } from '@/lib/clientCache';
import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import notify from '@/lib/notify';
import { confirmAction } from '@/lib/confirm';
import { LuPlus, LuPencil, LuTrash2, LuCalendarRange } from 'react-icons/lu';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import BrandLoader from '@/components/brand/BrandLoader';
import { daysBetween, shortDate, todayAtSchool } from '@/utils/periods';

const EMPTY = { name: '', startDate: '', endDate: '' };

function suggestName(terms) {
  const year = todayAtSchool().slice(0, 4);
  const thisYear = terms.filter((t) => t.start_date.startsWith(year)).length;
  return `Term ${Math.min(thisYear + 1, 3)} ${year}`;
}

export default function DirectorTermsPage() {
  const [terms, setTerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null | { id?, name, startDate, endDate }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    const cached = peekCached('/api/director/terms');
    if (cached) {
      setTerms(cached.terms || []);
      setLoading(false);
    }
    try {
      const { res, data } = await fetchCached('/api/director/terms');
      if (!res.ok) throw new Error(data.error);
      setTerms(data.terms || []);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load term dates", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setError('');
    setEditing({ ...EMPTY, name: suggestName(terms) });
  }

  function openEdit(t) {
    setError('');
    setEditing({ id: t.id, name: t.name, startDate: t.start_date, endDate: t.end_date });
  }

  async function save() {
    if (!editing.name.trim() || !editing.startDate || !editing.endDate) {
      setError('Fill in the name, start date and end date.');
      return;
    }
    if (editing.endDate < editing.startDate) {
      setError('The end date must be on or after the start date.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await fetch(editing.id ? `/api/director/terms/${editing.id}` : '/api/director/terms', {
        method: editing.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editing.name, startDate: editing.startDate, endDate: editing.endDate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not save the term.');
        return;
      }
      editing.id ? notify.success('Term updated', 'Reports now use the new dates.') : notify.success('Term saved', 'It is now available in your Term reports.');
      setEditing(null);
      clearClientCache('/api/director');
      await load();
    } catch (err) {
      console.error(err);
      setError('Network error — please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(t) {
    setDeleting(t.id);
    try {
      const res = await fetch(`/api/director/terms/${t.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't delete the term");
        return;
      }
      notify.success('Term deleted', `${t.name} has been removed.`);
      setTerms((prev) => prev.filter((x) => x.id !== t.id));
      clearClientCache('/api/director');
    } finally {
      setDeleting(null);
    }
  }

  const today = todayAtSchool();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-clay">Director · Settings</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-night">Term dates</h1>
          <p className="mt-1 max-w-xl text-sm text-ink-muted">
            Enter each term&apos;s opening and closing dates once. The &ldquo;Term&rdquo; view of your bookings report uses them, and
            they stay saved until you change them.
          </p>
        </div>
        <Button icon={LuPlus} onClick={openNew}>
          Add a term
        </Button>
      </div>

      {loading ? (
        <BrandLoader variant="inline" label="Loading term dates" />
      ) : terms.length === 0 ? (
        <div className="rounded-card border border-dashed border-border bg-white p-10 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-butter text-clay">
            <LuCalendarRange className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm font-semibold text-night">No terms saved yet</p>
          <p className="mt-1 text-sm text-ink-muted">Add the current term to see term reports.</p>
          <Button className="mt-5" icon={LuPlus} onClick={openNew}>
            Add a term
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border-subtle rounded-card border border-border bg-white">
          {terms.map((t) => {
            const current = t.start_date <= today && t.end_date >= today;
            const weeks = Math.ceil((daysBetween(t.start_date, t.end_date) + 1) / 7);
            return (
              <li key={t.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-night">{t.name}</p>
                    {current && <span className="badge-approved py-0.5 text-[11px]">Current</span>}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {shortDate(t.start_date, true)} – {shortDate(t.end_date, true)} · {weeks} week{weeks === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEdit(t)}
                    className="rounded-lg p-2 text-ink-muted hover:bg-surface-muted hover:text-night"
                    aria-label={`Edit ${t.name}`}
                  >
                    <LuPencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: `Delete ${t.name}?`,
                        message: 'Term reports for these dates will no longer be available. Bookings are not affected.',
                        confirmLabel: 'Delete term',
                        tone: 'danger',
                      });
                      if (ok) remove(t);
                    }}
                    disabled={deleting === t.id}
                    className={clsx('rounded-lg p-2 text-ink-muted hover:bg-ember-50 hover:text-ember', deleting === t.id && 'opacity-50')}
                    aria-label={`Delete ${t.name}`}
                  >
                    <LuTrash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => !saving && setEditing(null)}
        title={editing?.id ? 'Edit term' : 'Add a term'}
        description="Dates are inclusive. Terms can't overlap."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} loading={saving}>
              Save term
            </Button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            <Input
              id="term-name"
              data-autofocus
              label="Name"
              placeholder="e.g. Term 1 2027"
              maxLength={60}
              value={editing.name}
              onChange={(e) => setEditing((x) => ({ ...x, name: e.target.value }))}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                id="term-start"
                type="date"
                label="Opening date"
                value={editing.startDate}
                onChange={(e) => setEditing((x) => ({ ...x, startDate: e.target.value }))}
              />
              <Input
                id="term-end"
                type="date"
                label="Closing date"
                min={editing.startDate || undefined}
                value={editing.endDate}
                onChange={(e) => setEditing((x) => ({ ...x, endDate: e.target.value }))}
              />
            </div>
            {error && <p className="field-error">{error}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}
