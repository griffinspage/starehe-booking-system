'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useEffect, useState } from 'react';
import notify from '@/lib/notify';
import { confirmAction } from '@/lib/confirm';
import { LuBoxes, LuPlus, LuTrash2 } from 'react-icons/lu';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import BrandLoader from '@/components/brand/BrandLoader';

const TYPE_LABELS = { projector: 'Projector', bus: 'Bus', computer_lab: 'Computer Lab' };
const STATUS_OPTIONS = ['available', 'booked', 'in_use', 'returned', 'maintenance'];

export default function ManageResourcesPage() {
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ resourceType: 'projector', identifier: '', location: '' });

  useEffect(() => {
    load();
  }, []);

  async function load() {
    // Show the last-loaded data at once; fresh data replaces it below.
    const url = '/api/admin/resources';
    const cached = peekCached(url);
    if (cached) {
      setResources(cached.resources || []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const { res, data } = await fetchCached(url);
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't load resources");
        return;
      }
      setResources(data.resources || []);
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setLoading(false);
    }
  }

  async function createResource(e) {
    e.preventDefault();
    if (!form.identifier.trim()) {
      notify.warning('Identifier needed', 'Give the resource a name people will recognise, e.g. "Projector-04".');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/admin/resources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't create the resource");
        return;
      }
      setResources((prev) => [...prev, data.resource]);
      setForm({ resourceType: form.resourceType, identifier: '', location: '' });
      notify.success('Resource added', 'It is now available for booking.');
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setCreating(false);
    }
  }

  async function updateStatus(id, status) {
    setResources((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    const res = await fetch(`/api/admin/resources/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      notify.error("Couldn't update the status", 'Please try again.');
      load();
    }
  }

  async function deleteResource(id) {
    const item = resources.find((r) => r.id === id);
    const ok = await confirmAction({
      title: 'Remove this resource?',
      message: `${item?.identifier || item?.resource_name || 'It'} will no longer be available for booking. This can't be undone.`,
      confirmLabel: 'Remove resource',
      tone: 'danger',
    });
    if (!ok) return;
    const res = await fetch(`/api/admin/resources/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      notify.error("Couldn't remove the resource", 'It may still be linked to bookings.');
      return;
    }
    setResources((prev) => prev.filter((r) => r.id !== id));
    notify.success('Resource removed');
  }

  return (
    <div>
      <div className="mb-6 flex items-center gap-2.5">
        <LuBoxes className="h-5 w-5 text-navy-600" />
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Manage Resources</h1>
          <p className="text-sm text-ink-muted">Add and update projectors, buses, and computer laboratories.</p>
        </div>
      </div>

      <Card className="mb-6">
        <h2 className="mb-4 text-sm font-semibold text-ink">Add a Resource</h2>
        <form onSubmit={createResource} className="grid grid-cols-1 gap-4 sm:grid-cols-4 sm:items-end">
          <Select
            label="Type"
            value={form.resourceType}
            onChange={(e) => setForm((f) => ({ ...f, resourceType: e.target.value }))}
          >
            <option value="projector">Projector</option>
            <option value="bus">Bus</option>
            <option value="computer_lab">Computer Lab</option>
            <option value="furniture">Furniture</option>
            <option value="laptops">Laptops</option>
            <option value="toughbooks">Toughbooks</option>
            <option value="other">Other</option>
          </Select>
          <Input
            label="Identifier"
            placeholder="e.g. Projector-04"
            value={form.identifier}
            onChange={(e) => setForm((f) => ({ ...f, identifier: e.target.value }))}
          />
          <Input
            label="Location"
            placeholder="e.g. AV Store"
            value={form.location}
            onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
          />
          <Button type="submit" icon={LuPlus} loading={creating}>
            Add
          </Button>
        </form>
      </Card>

      {loading ? (
        <BrandLoader variant="inline" />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface-muted text-xs uppercase tracking-wide text-ink-faint">
              <tr>
                <th className="px-4 py-3">Identifier</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Holder</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {resources.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-ink">{r.identifier}</td>
                  <td className="px-4 py-3 text-ink-muted">{TYPE_LABELS[r.resource_type]}</td>
                  <td className="px-4 py-3 text-ink-muted">{r.location || '—'}</td>
                  <td className="px-4 py-3">
                    <select
                      value={r.status}
                      onChange={(e) => updateStatus(r.id, e.target.value)}
                      className="rounded-lg border border-border bg-white px-2 py-1 text-xs"
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>{s.replace('_', ' ')}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{r.current_holder || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => deleteResource(r.id)} className="text-ink-faint hover:text-status-rejected">
                      <LuTrash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {resources.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-faint">No resources yet — add one above.</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}