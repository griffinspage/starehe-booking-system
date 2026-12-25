'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import notify from '@/lib/notify';
import { LuTriangleAlert, LuProjector, LuBus, LuMonitor, LuLandmark, LuShieldCheck } from 'react-icons/lu';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import Button from '@/components/ui/Button';
import BrandLoader from '@/components/brand/BrandLoader';
import ClubSuspendedNotice from '@/components/dashboard/ClubSuspendedNotice';
import { bookResourceSchema, tripDays, validateThreeDayRule } from '@/utils/validation';

const RESOURCE_OPTIONS = [
  { value: 'projector', label: 'Projector', icon: LuProjector },
  { value: 'bus', label: 'School Bus', icon: LuBus },
  { value: 'computer_lab', label: 'Computer Laboratory', icon: LuMonitor },
];

export default function BookResourcePage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [dateWarning, setDateWarning] = useState('');
  // null = not answered yet (the patron must choose before submitting)
  const [needsPrincipal, setNeedsPrincipal] = useState(null);
  const [needsDirector, setNeedsDirector] = useState(null);
  const [clubStatus, setClubStatus] = useState({ loading: true, suspension: null });

  // A club suspended by the Director cannot book.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/patron/club-status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !cancelled && setClubStatus({ loading: false, suspension: d?.suspension || null }))
      .catch(() => !cancelled && setClubStatus({ loading: false, suspension: null }));
    return () => {
      cancelled = true;
    };
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(bookResourceSchema),
    defaultValues: { resources: [], quantity: 1 },
  });

  const functionDate = watch('functionDate');
  const returnDate = watch('returnDate');
  const days = tripDays(functionDate, returnDate);

  // Same-day return by default; keep the return date from falling before the function date.
  useEffect(() => {
    if (!functionDate) return;
    if (!returnDate || returnDate < functionDate) setValue('returnDate', functionDate, { shouldValidate: !!returnDate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [functionDate]);
  const selectedResources = watch('resources') || [];

  useEffect(() => {
    const { valid, message } = validateThreeDayRule(functionDate);
    setDateWarning(valid ? '' : message);
  }, [functionDate]);

  const isBlocked = useMemo(() => Boolean(dateWarning), [dateWarning]);

  function toggleResource(value) {
    const current = selectedResources.includes(value)
      ? selectedResources.filter((r) => r !== value)
      : [...selectedResources, value];
    setValue('resources', current, { shouldValidate: true });
  }

  async function onSubmit(values) {
    const { valid, message } = validateThreeDayRule(values.functionDate);
    if (!valid) {
      notify.warning('Too soon to book', message);
      return;
    }
    if (needsPrincipal === null) {
      notify.warning("Principal's approval", "Choose whether this function needs the Principal's approval.");
      return;
    }
    if (needsDirector === null) {
      notify.warning("Director's approval", "Choose whether this function needs the Director's approval.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/bookings/club-function', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, needsPrincipal, needsDirector }),
      });
      const data = await res.json();

      if (!res.ok) {
        notify.fromResponse(data, "Couldn't create the booking");
        if (data.clubSuspended) {
          const status = await fetch('/api/patron/club-status', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
          setClubStatus({ loading: false, suspension: status?.suspension || null });
        }
        return;
      }

      notify.success('Function booked', 'Next, add the students attending on the master list.');
      router.refresh(); // dashboard counts must not come from the 30 s page cache
      router.replace(`/patron/master-list?bookingId=${data.booking.id}`);
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setSubmitting(false);
    }
  }

  if (clubStatus.loading) return <BrandLoader label="Loading" />;

  if (clubStatus.suspension) {
    return (
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Book Resources</h1>
        <p className="mt-1 text-sm text-ink-muted">Booking is paused for your club.</p>
        <div className="mt-6">
          <ClubSuspendedNotice suspension={clubStatus.suspension} />
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ink">Book Resources</h1>
      <p className="mt-1 text-sm text-ink-muted">
        Start a new club function. Bookings must be made at least three days in advance.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="card mt-6 space-y-5 p-6">
        <Input
          id="functionName"
          label="Function Name"
          placeholder="e.g. Inter-house Drama Festival"
          error={errors.functionName?.message}
          {...register('functionName')}
        />

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <Input
              id="functionDate"
              type="date"
              label="Function Date"
              error={errors.functionDate?.message}
              {...register('functionDate')}
            />
          </div>
          <div>
            <Input
              id="returnDate"
              type="date"
              label="Return Date"
              min={functionDate || undefined}
              error={errors.returnDate?.message}
              hint={days && days > 0 ? `Number of days: ${days}${days === 1 ? ' (back the same day)' : ''}` : 'The day the students come back.'}
              {...register('returnDate')}
            />
          </div>
        </div>

        <Input id="venue" label="Venue" placeholder="e.g. Main Hall" error={errors.venue?.message} {...register('venue')} />

        {dateWarning && (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-status-rejected">
            <LuTriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="font-medium">{dateWarning}</p>
          </div>
        )}

        <Textarea id="purpose" label="Purpose" placeholder="What is this function for?" error={errors.purpose?.message} {...register('purpose')} />

        <Input
          id="expectedStudents"
          type="number"
          min="1"
          label="Expected Number of Students"
          error={errors.expectedStudents?.message}
          {...register('expectedStudents')}
        />

        <div>
          <p className="label">Resources Needed</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {RESOURCE_OPTIONS.map(({ value, label, icon: Icon }) => {
              const active = selectedResources.includes(value);
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => toggleResource(value)}
                  className={`flex flex-col items-center gap-2 rounded-lg border px-4 py-4 text-sm font-medium transition-colors ${
                    active ? 'border-navy-500 bg-navy-50 text-navy-600' : 'border-border text-ink-muted hover:bg-surface-muted'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {label}
                </button>
              );
            })}
          </div>
          {errors.resources && <p className="field-error">{errors.resources.message}</p>}
        </div>

        <Input id="quantity" type="number" min="1" label="Quantity" error={errors.quantity?.message} {...register('quantity')} />

        <Textarea
          id="specialRequirements"
          label="Special Requirements"
          placeholder="Optional — anything else the office should know"
          error={errors.specialRequirements?.message}
          {...register('specialRequirements')}
        />

        <fieldset>
          <legend className="label flex items-center gap-1.5">
            <LuLandmark className="h-4 w-4 text-navy-600" /> Does this function need the Principal&apos;s approval?
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup">
            {[
              [false, 'No', 'The four Senior Masters and the Head of Student Welfare sign it.'],
              [true, 'Yes', 'The Principal also signs the master list, at the same time as the Head of Student Welfare.'],
            ].map(([value, title, text]) => {
              const active = needsPrincipal === value;
              return (
                <button
                  key={title}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setNeedsPrincipal(value)}
                  className={`rounded-lg border px-4 py-3 text-left transition-colors ${
                    active ? 'border-navy-500 bg-navy-50 ring-2 ring-navy-100' : 'border-border hover:bg-surface-muted'
                  }`}
                >
                  <span className={`block text-sm font-semibold ${active ? 'text-navy-600' : 'text-ink'}`}>{title}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{text}</span>
                </button>
              );
            })}
          </div>
          {needsPrincipal && needsDirector !== true && (
            <p className="mt-2 text-xs text-ink-faint">
              The requisition still goes to the Kitchen Department as soon as the Head of Student Welfare signs. You
              receive the signed master list once the Principal has signed too.
            </p>
          )}
        </fieldset>

        <fieldset>
          <legend className="label flex items-center gap-1.5">
            <LuShieldCheck className="h-4 w-4 text-navy-600" /> Does this function need the Director&apos;s approval?
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup">
            {[
              [false, 'No', 'The master list goes to you and the requisition to the kitchen once the approvers above have signed.'],
              [true, 'Yes', 'After every other approver, the Director signs both the master list and the requisition.'],
            ].map(([value, title, text]) => {
              const active = needsDirector === value;
              return (
                <button
                  key={title}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setNeedsDirector(value)}
                  className={`rounded-lg border px-4 py-3 text-left transition-colors ${
                    active ? 'border-navy-500 bg-navy-50 ring-2 ring-navy-100' : 'border-border hover:bg-surface-muted'
                  }`}
                >
                  <span className={`block text-sm font-semibold ${active ? 'text-navy-600' : 'text-ink'}`}>{title}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{text}</span>
                </button>
              );
            })}
          </div>
          {needsDirector && (
            <p className="mt-2 text-xs text-ink-faint">
              You receive the signed master list, and the kitchen receives the requisition, only after the Director has
              signed them.
            </p>
          )}
        </fieldset>

        <Button type="submit" className="w-full" loading={submitting} disabled={isBlocked}>
          Submit
        </Button>
      </form>
    </div>
  );
}
