'use client';

import { clearClientCache } from '@/lib/clientCache';
import { APPROVAL_MODE } from '@/utils/approvalStages';
import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import notify from '@/lib/notify';
import Link from 'next/link';
import { LuClipboardList, LuPenLine, LuUsers, LuClock, LuTriangleAlert, LuLink } from 'react-icons/lu';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import Checkbox from '@/components/ui/Checkbox';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import TimePicker from '@/components/ui/TimePicker';
import BrandLoader from '@/components/brand/BrandLoader';
import { formatTime12h } from '@/utils/time';

const RESOURCE_CHECKS = [
  { key: 'needsBus', label: 'Bus' },
  { key: 'needsFood', label: 'Food' },
  { key: 'needsWater', label: 'Water' },
  { key: 'needsProjector', label: 'Projector' },
  { key: 'needsComputerLab', label: 'Computer Laboratory' },
  { key: 'needsSoundSystem', label: 'Sound System' },
  { key: 'needsMicrophone', label: 'Microphone' },
  { key: 'needsOther', label: 'Other' },
];

function RequisitionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const bookingId = searchParams.get('bookingId');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // Read-only values mirrored from the master list
  const [autofill, setAutofill] = useState({ studentCount: 0, departureTime: null });
  const [form, setForm] = useState({
    needsBus: false,
    needsFood: false,
    needsWater: false,
    needsProjector: false,
    needsComputerLab: false,
    needsSoundSystem: false,
    needsMicrophone: false,
    needsOther: false,
    otherDescription: '',
    requirementsDescription: '',
    returnTime: '',
    specialNotes: '',
  });

  useEffect(() => {
    if (!bookingId) {
      setLoading(false);
      return;
    }
    async function load() {
      try {
        const res = await fetch(`/api/requisition?bookingId=${encodeURIComponent(bookingId)}`);
        const data = await res.json();
        if (data.autofill) setAutofill(data.autofill);
        if (data.requisition) {
          const r = data.requisition;
          setForm({
            needsBus: r.needs_bus,
            needsFood: r.needs_food,
            needsWater: r.needs_water,
            needsProjector: r.needs_projector,
            needsComputerLab: r.needs_computer_lab,
            needsSoundSystem: r.needs_sound_system,
            needsMicrophone: r.needs_microphone,
            needsOther: r.needs_other,
            otherDescription: r.other_description || '',
            requirementsDescription: r.requirements_description || '',
            returnTime: (r.return_time || '').slice(0, 5),
            specialNotes: r.special_notes || '',
          });
        }
      } catch (err) {
        console.error(err);
        notify.error("Couldn't load the requisition form", 'Please refresh the page to try again.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [bookingId]);

  function toggle(key) {
    setForm((f) => ({ ...f, [key]: !f[key] }));
  }

  async function save(submit) {
    setSaving(true);
    try {
      const res = await fetch('/api/requisition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId, ...form, submit }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify.fromResponse(data, "Couldn't save the requisition");
        return false;
      }
      return true;
    } catch (err) {
      console.error(err);
      notify.network();
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDraft() {
    const ok = await save(false);
    if (ok) notify.success('Draft saved', 'You can come back and finish it any time.');
  }

  async function handleContinue() {
    if (autofill.studentCount === 0 || !autofill.departureTime) {
      notify.warning('Finish the master list first', 'It needs at least one student and a departure time.');
      return;
    }
    if (!form.requirementsDescription.trim()) {
      notify.warning('Requirements needed', 'Briefly describe what the function needs before continuing.');
      return;
    }
    if (!form.returnTime) {
      notify.warning('Return time needed', 'Choose the return time, including AM or PM.');
      return;
    }
    const ok = await save(true);
    if (ok) {
      notify.success(
        'Sent for approval',
        APPROVAL_MODE === 'parallel'
          ? 'All four Senior Masters have been notified. Follow who has signed on your dashboard.'
          : 'Senior Master 1 has been notified. You can follow progress on your dashboard.'
      );
      clearClientCache('/api/bookings/mine');
      router.refresh(); // dashboard must not come from the 30 s page cache
      router.push('/patron/my-bookings');
    }
  }

  if (!bookingId) {
    return (
      <Card>
        <p className="text-sm text-ink-muted">
          A requisition is tied to a specific function. Start from{' '}
          <span className="font-medium text-ink">Book Resources</span>.
        </p>
        <Button className="mt-4" onClick={() => router.push('/patron/book-resource')}>
        Go to Book Resources
        </Button>
      </Card>
    );
  }

  if (loading) return <BrandLoader label="Loading requisition form" />;

  const masterListHref = `/patron/master-list?bookingId=${encodeURIComponent(bookingId)}`;
  const masterListIncomplete = autofill.studentCount === 0 || !autofill.departureTime;

  return (
    <div>
      <div className="mb-6 flex items-center gap-2.5">
        <LuClipboardList className="h-5 w-5 text-navy-600" />
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Requisition Form</h1>
          <p className="text-sm text-ink-muted">Tell the office exactly what your function needs.</p>
        </div>
      </div>

      <Card className="space-y-6">
        <div>
          <p className="label">Resources Needed</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {RESOURCE_CHECKS.map(({ key, label }) => (
              <Checkbox key={key} id={key} label={label} checked={form[key]} onChange={() => toggle(key)} />
            ))}
          </div>
        </div>

        {form.needsOther && (
          <Input
            label="Describe 'Other'"
            value={form.otherDescription}
            onChange={(e) => setForm({ ...form, otherDescription: e.target.value })}
          />
        )}

        <Textarea
          label="Describe Requirements"
          rows={5}
          value={form.requirementsDescription}
          onChange={(e) => setForm({ ...form, requirementsDescription: e.target.value })}
        />

        <div className="rounded-xl border border-navy-100 bg-navy-50/40 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-navy-700">
              <LuLink className="h-3.5 w-3.5" /> Filled in from your master list
            </p>
            <Link href={masterListHref} className="text-xs font-semibold text-navy-600 hover:underline">
              Edit master list
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-white px-4 py-3">
              <p className="label mb-1">Number of Students</p>
              <p className="flex items-center gap-2 text-lg font-semibold text-ink">
                <LuUsers className="h-4 w-4 text-navy-600" />
                {autofill.studentCount > 0 ? autofill.studentCount : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-white px-4 py-3">
              <p className="label mb-1">Departure Time</p>
              <p className="flex items-center gap-2 text-lg font-semibold text-ink">
                <LuClock className="h-4 w-4 text-navy-600" />
                {formatTime12h(autofill.departureTime)}
              </p>
            </div>
          </div>
          {masterListIncomplete && (
            <p className="mt-3 flex items-start gap-1.5 text-xs font-medium text-amber-800">
              <LuTriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {autofill.studentCount === 0 && !autofill.departureTime
                ? 'Add students and a departure time to the master list first.'
                : autofill.studentCount === 0
                ? 'Add the attending students to the master list first.'
                : 'Set the departure time on the master list first.'}
            </p>
          )}
        </div>

        <div className="sm:max-w-sm">
          <TimePicker
            label="Return Time"
            value={form.returnTime}
            onChange={(v) => setForm((f) => ({ ...f, returnTime: v }))}
            hint="When the students are expected back at school."
          />
        </div>

        <Textarea
          label="Special Notes"
          value={form.specialNotes}
          onChange={(e) => setForm({ ...form, specialNotes: e.target.value })}
        />
      </Card>

      <Card className="my-5">
        <div className="mb-3 flex items-center gap-2">
          <LuPenLine className="h-4 w-4 text-navy-600" />
          <p className="text-sm font-semibold text-ink">Student Welfare Head Signature</p>
        </div>
        <div className="max-w-xs rounded-lg border border-dashed border-border p-4 text-center">
          <div className="mb-3 h-14 rounded-md bg-surface-muted" />
          <p className="text-xs font-medium text-ink">Head of Student Welfare</p>
          <p className="text-xs text-ink-faint">Date: —</p>
        </div>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button variant="secondary" className="sm:w-auto" loading={saving} onClick={handleSaveDraft}>
          Save
        </Button>
        <Button className="sm:w-auto" loading={saving} onClick={handleContinue} >
          Continue
        </Button>
      </div>
    </div>
  );
}


export default function RequisitionPage() {
  return (
    <Suspense fallback={<BrandLoader label="Loading requisition form" />}>
      <RequisitionContent />
    </Suspense>
  );
}
