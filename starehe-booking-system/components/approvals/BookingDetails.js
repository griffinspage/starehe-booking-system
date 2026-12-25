'use client';

import clsx from 'clsx';
import {
  LuTable,
  LuClipboardList,
  LuInfo,
  LuHistory,
  LuCircleCheck,
  LuCircleX,
  LuClock,
  LuPhone,
  LuOctagonPause,
  LuBan,
} from 'react-icons/lu';
import { formatDate, formatDateTime, formatTime12h, relativeDays, daysUntil } from '@/utils/time';
import { cellValue, isAttendanceKey, normalizeColumns } from '@/utils/masterListColumns';
import { ROLE_LABELS } from '@/utils/approvalStages';
import { inputFields, isSimpleLayout, layoutOfMasterList, tableSections } from '@/utils/masterListTemplates';
import { tripDays } from '@/utils/validation';

const REQUISITION_LABELS = [
  ['needs_bus', 'Bus'],
  ['needs_food', 'Food'],
  ['needs_water', 'Water'],
  ['needs_projector', 'Projector'],
  ['needs_computer_lab', 'Computer Laboratory'],
  ['needs_sound_system', 'Sound System'],
  ['needs_microphone', 'Microphone'],
  ['needs_other', 'Other'],
];

/** Red banner shown on every view of a booking the Director has suspended. */
export function SuspensionBanner({ suspension }) {
  if (!suspension) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-ember-200 bg-ember-50 px-4 py-3.5" role="alert">
      <LuOctagonPause className="mt-0.5 h-5 w-5 shrink-0 text-ember" />
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-ember-800">Suspended by Director</p>
        <p className="mt-0.5 text-ember-900/80">&ldquo;{suspension.reason}&rdquo;</p>
        <p className="mt-1 text-xs text-ember-800/70">
          {suspension.suspendedBy} · {formatDateTime(suspension.suspendedAt)} · No approvals can be recorded until the suspension is lifted.
        </p>
      </div>
    </div>
  );
}

const STRIKE = { textDecoration: 'line-through', textDecorationColor: '#b3261e', textDecorationThickness: '2px' };

function Section({ icon: Icon, title, aside, children }) {
  return (
    <section className="rounded-xl border border-border bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h3 className="flex items-center gap-2 font-body text-sm font-semibold text-ink">
          <Icon className="h-4 w-4 text-navy-600" /> {title}
        </h3>
        {aside}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Field({ label, children, wide }) {
  return (
    <div className={wide ? 'sm:col-span-2 lg:col-span-3' : undefined}>
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink">{children || '—'}</dd>
    </div>
  );
}

/** The chosen form template and what the patron typed into its own fields. */
function TemplateFields({ masterList }) {
  if (!masterList?.template_key) return null;
  const layout = layoutOfMasterList(masterList);
  const data = masterList.template_data || {};
  const fields = isSimpleLayout(layout) ? [] : inputFields(layout).filter((f) => f.source !== 'end_date' && data.fields?.[f.key]) // return date is shown above;
  const tables = tableSections(layout)
    .map((t) => ({ t, rows: (data.tables?.[t.id] || []).filter((r) => t.columns.some((c) => r?.[c.key])) }))
    .filter((x) => x.rows.length);
  return (
    <>
      <Field label="Form">{layout.name}</Field>
      {fields.map((f) => (
        <Field key={f.key} label={f.label}>
          {f.source === 'end_date' ? formatDate(data.fields[f.key]) : data.fields[f.key]}
        </Field>
      ))}
      {tables.map(({ t, rows }) => (
        <Field key={t.id} label={t.title} wide>
          <ul className="space-y-0.5">
            {rows.map((r, i) => (
              <li key={i}>{t.columns.map((c) => r[c.key]).filter(Boolean).join(' · ')}</li>
            ))}
          </ul>
        </Field>
      ))}
    </>
  );
}

/**
 * Everything an approver needs to review a club function.
 * data: the /api/approvals/review payload.
 * onFlag(studentId, flagType|null): pass to allow flagging; omit for read-only.
 */
export default function BookingDetails({ data, onFlag, flaggingId }) {
  const { booking, masterList, students = [], requisition, approvals = [], patron, suspension, clubSuspension } = data;
  const columns = normalizeColumns(masterList?.column_config);
  const functionDate = masterList?.function_date || booking.booking_date;
  const days = daysUntil(functionDate);
  const returnDate = booking.return_date || masterList?.template_data?.fields?.end_date || null;
  const daysAway = returnDate ? tripDays(functionDate, returnDate) : null;
  const resources = REQUISITION_LABELS.filter(([key]) => requisition?.[key]);
  const flaggedCount = students.filter((s) => s.flag_type).length;

  return (
    <div className="space-y-4">
      <SuspensionBanner suspension={suspension} />
      {clubSuspension && (
        <div className="flex items-start gap-3 rounded-xl border border-gold-200 bg-gold-50 px-4 py-3 text-sm">
          <LuBan className="mt-0.5 h-4 w-4 shrink-0 text-clay" />
          <p className="text-gold-900">
            <span className="font-semibold">This club is currently suspended by the Director.</span> It cannot make new
            bookings. &ldquo;{clubSuspension.note}&rdquo;
          </p>
        </div>
      )}

      {/* Summary */}
      <Section icon={LuInfo} title="Function summary">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Club">{masterList?.club_name || patron?.club_name}</Field>
          <Field label="Patron">
            {patron?.patron_name ? (
              <span>
                {patron.patron_name}
                {patron.phone_number && (
                  <a
                    href={`tel:${patron.phone_number}`}
                    className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-navy-600 hover:underline"
                  >
                    <LuPhone className="h-3 w-3" /> {patron.phone_number}
                  </a>
                )}
              </span>
            ) : (
              patron?.phone_number
            )}
          </Field>
          <Field label="Teacher in charge">{masterList?.teacher_in_charge}</Field>
          <Field label="Date of function">
            {formatDate(functionDate)}
            {days !== null && (
              <span className={clsx('ml-1.5 text-xs font-medium', days <= 3 ? 'text-status-rejected' : 'text-ink-faint')}>
                ({relativeDays(functionDate)})
              </span>
            )}
          </Field>
          <Field label="Return date">
            {returnDate ? (
              <>
                {formatDate(returnDate)}
                {daysAway ? <span className="ml-1.5 text-xs text-ink-faint">({daysAway} day{daysAway === 1 ? '' : 's'})</span> : null}
              </>
            ) : (
              'Same day'
            )}
          </Field>
          <Field label="Venue">{masterList?.venue || booking.venue}</Field>
          <Field label="Departure → Return">
            {formatTime12h(requisition?.departure_time || masterList?.departure_time || masterList?.function_time)} →{' '}
            {formatTime12h(requisition?.return_time)}
          </Field>
          <Field label="Purpose" wide>
            {masterList?.purpose || booking.purpose}
          </Field>
          <TemplateFields masterList={masterList} />
        </dl>
      </Section>

      {/* Requisition */}
      <Section
        icon={LuClipboardList}
        title="Requisition"
        aside={
          requisition?.submitted_at && (
            <span className="text-xs text-ink-faint">Submitted {formatDateTime(requisition.submitted_at)}</span>
          )
        }
      >
        {!requisition ? (
          <p className="text-sm text-ink-faint">No requisition submitted yet.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {resources.length === 0 ? (
                <p className="text-sm text-ink-faint">No resources selected.</p>
              ) : (
                resources.map(([key, label]) => (
                  <span key={key} className="badge border-navy-100 bg-navy-50 text-navy-700">
                    {label}
                  </span>
                ))
              )}
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              {requisition.needs_other && <Field label="Other">{requisition.other_description}</Field>}
              <Field label="Number of students">{requisition.estimated_students}</Field>
              <Field label="Requirements" wide>
                <span className="whitespace-pre-line">{requisition.requirements_description}</span>
              </Field>
              {requisition.special_notes && (
                <Field label="Special notes" wide>
                  <span className="whitespace-pre-line">{requisition.special_notes}</span>
                </Field>
              )}
            </dl>
          </div>
        )}
      </Section>

      {/* Master list */}
      <Section
        icon={LuTable}
        title={`Master list · ${students.length} ${students.length === 1 ? 'student' : 'students'}`}
        aside={
          flaggedCount > 0 && (
            <span className="badge border-rose-200 bg-rose-50 text-rose-700">{flaggedCount} flagged</span>
          )
        }
      >
        {students.length === 0 ? (
          <p className="text-sm text-ink-faint">No students have been added to the master list yet.</p>
        ) : (
          <>
            <div className="max-h-[28rem] overflow-auto rounded-lg border border-border">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-border bg-surface-muted text-[11px] uppercase tracking-wide text-ink-faint">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    {columns.map((c) => (
                      <th key={c.key} className="whitespace-nowrap px-3 py-2">
                        {c.label}
                      </th>
                    ))}
                    {onFlag && <th className="px-3 py-2">Flag</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {students.map((s, i) => (
                    <tr key={s.id} className={s.flag_type ? 'bg-red-50/40' : undefined}>
                      <td className="px-3 py-2 text-ink-faint">{i + 1}</td>
                      {columns.map((c) => {
                        const value = cellValue(s, c.key);
                        if (c.key === 'student_name') {
                          return (
                            <td key={c.key} className="whitespace-nowrap px-3 py-2 font-medium text-ink">
                              <span
                                style={
                                  s.flag_type === 'academic'
                                    ? STRIKE
                                    : s.flag_type === 'discipline'
                                    ? { ...STRIKE, borderBottom: '2px solid #b3261e', paddingBottom: '1px' }
                                    : undefined
                                }
                              >
                                {value}
                              </span>
                              {s.flag_type && (
                                <span className="ml-2 text-xs font-medium text-status-rejected">
                                  ({s.flag_type === 'academic' ? 'Academic' : 'Indiscipline'})
                                </span>
                              )}
                            </td>
                          );
                        }
                        return (
                          <td key={c.key} className={clsx('px-3 py-2', isAttendanceKey(c.key) && 'capitalize')}>
                            {value}
                          </td>
                        );
                      })}
                      {onFlag && (
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            {[
                              ['academic', 'Academic', 'Low academic performance (single strike)'],
                              ['discipline', 'Discipline', 'Indiscipline (double strike)'],
                            ].map(([type, label, title]) => (
                              <button
                                key={type}
                                type="button"
                                title={title}
                                disabled={flaggingId === s.id}
                                onClick={() => onFlag(s.id, s.flag_type === type ? null : type)}
                                className={clsx(
                                  'rounded px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50',
                                  s.flag_type === type
                                    ? 'bg-status-rejected text-white'
                                    : 'border border-border text-ink-faint hover:bg-surface-muted'
                                )}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-ink-faint">
              Flagged students are struck through on the approved PDF and are not permitted to attend.
            </p>
          </>
        )}
      </Section>

      {/* Approval timeline */}
      {approvals.length > 0 && (
        <Section icon={LuHistory} title="Approval timeline">
          <ol className="space-y-3">
            {approvals.map((a) => {
              const Icon = a.decision === 'approved' ? LuCircleCheck : a.decision === 'rejected' ? LuCircleX : LuClock;
              return (
                <li key={a.id} className="flex gap-3">
                  <Icon
                    className={clsx(
                      'mt-0.5 h-4 w-4 shrink-0',
                      a.decision === 'approved' && 'text-status-approved',
                      a.decision === 'rejected' && 'text-status-rejected',
                      a.decision === 'pending' && 'text-ink-faint'
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">
                      <span className="font-semibold">{ROLE_LABELS[a.role]}</span>{' '}
                      <span className="text-ink-muted">
                        {a.decision === 'pending'
                          ? '— awaiting decision'
                          : `${a.decision}${a.decidedBy ? ` by ${a.decidedBy}` : ''}`}
                      </span>
                    </p>
                    {a.decidedAt && <p className="text-xs text-ink-faint">{formatDateTime(a.decidedAt)}</p>}
                    {a.comment && (
                      <p className="mt-1 rounded-md bg-surface-muted px-2.5 py-1.5 text-xs text-ink-muted">
                        &ldquo;{a.comment}&rdquo;
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Section>
      )}
    </div>
  );
}
