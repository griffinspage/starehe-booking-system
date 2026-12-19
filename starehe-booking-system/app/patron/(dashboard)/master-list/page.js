'use client';

import { useState, useEffect, useRef, Suspense, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import notify from '@/lib/notify';
import { LuTable, LuPenLine } from 'react-icons/lu';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Modal from '@/components/ui/Modal';
import TimePicker from '@/components/ui/TimePicker';
import BrandLoader from '@/components/brand/BrandLoader';
import dynamic from 'next/dynamic';

// The spreadsheet library is large: load it separately so the rest of the
// page (header, details form) appears straight away.
const MasterListGrid = dynamic(() => import('@/components/forms/MasterListGrid'), {
  ssr: false,
  loading: () => <BrandLoader variant="inline" label="Loading the student list" />,
});
import ColumnManager from '@/components/forms/ColumnManager';
import {
  MAX_COLUMNS,
  MAX_LABEL_LENGTH,
  insertColumn,
  isRequiredKey,
  normalizeColumns,
  removeColumn,
  renameColumn,
  rowHasContent,
  studentToRow,
  validateLabel,
} from '@/utils/masterListColumns';

const SIGNATORIES = [
  { role: 'sm1', label: 'Senior Master 1' },
  { role: 'sm2', label: 'Senior Master 2' },
  { role: 'sm3', label: 'Senior Master 3' },
  { role: 'sm4', label: 'Senior Master 4' },
  { role: 'welfare_head', label: 'Student Welfare Head' },
];

function MasterListContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const bookingId = searchParams.get('bookingId');

  const gridRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [initialRows, setInitialRows] = useState([]);
  const [columns, setColumns] = useState(() => normalizeColumns(null));
  const [header, setHeader] = useState({
    functionName: '',
    clubName: '',
    venue: '',
    functionDate: '',
    departureTime: '',
    teacherInCharge: '',
    purpose: '',
  });

  // Column dialogs
  const [managerOpen, setManagerOpen] = useState(false);
  const [nameDialog, setNameDialog] = useState(null); // { mode: 'rename'|'insert', index, side?, value, error }
  const [deleteIndex, setDeleteIndex] = useState(null);

  useEffect(() => {
    if (!bookingId) {
      setLoading(false);
      return;
    }

    async function load() {
      try {
        const res = await fetch(`/api/master-list?bookingId=${encodeURIComponent(bookingId)}`);
        const data = await res.json();

        if (data.booking) {
          const ml = data.masterList;
          setHeader({
            functionName: ml?.function_name || data.booking.function_name || '',
            clubName: ml?.club_name || '',
            venue: ml?.venue || data.booking.venue || '',
            functionDate: ml?.function_date || data.booking.booking_date || '',
            departureTime: (ml?.departure_time || ml?.function_time || '').slice(0, 5),
            teacherInCharge: ml?.teacher_in_charge || data.patronName || '',
            purpose: ml?.purpose || data.booking.purpose || '',
          });
        }
        if (data.masterList?.column_config) setColumns(normalizeColumns(data.masterList.column_config));
        if (data.students?.length) setInitialRows(data.students.map(studentToRow));
      } catch (err) {
        console.error(err);
        notify.error("Couldn't load the master list", 'Please refresh the page to try again.');
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [bookingId]);

  // ── Column operations ────────────────────────────────────────────────
  const requestRename = useCallback(
    (index) => {
      if (!columns[index]) return;
      setNameDialog({ mode: 'rename', index, value: columns[index].label, error: '' });
    },
    [columns]
  );

  const requestInsert = useCallback(
    (index, side) => {
      if (columns.length >= MAX_COLUMNS) {
        notify.warning('Column limit reached', `A master list can have up to ${MAX_COLUMNS} columns.`);
        return;
      }
      setNameDialog({ mode: 'insert', index, side, value: '', error: '' });
    },
    [columns.length]
  );

  const requestDelete = useCallback(
    (index) => {
      const col = columns[index];
      if (!col) return;
      if (isRequiredKey(col.key)) {
        notify.warning('This column is required', `"${col.label}" can't be deleted, but you can rename it.`);
        return;
      }
      setDeleteIndex(index);
    },
    [columns]
  );

  function deleteColumnAt(index) {
    const col = columns[index];
    if (!col || isRequiredKey(col.key)) return;
    gridRef.current?.clearColumn(col.key);
    setColumns((cols) => removeColumn(cols, index));
  }

  function submitNameDialog() {
    if (!nameDialog) return;
    const { mode, index, side, value } = nameDialog;
    const error = validateLabel(value, columns, mode === 'rename' ? index : -1);
    if (error) {
      setNameDialog((d) => ({ ...d, error }));
      return;
    }
    setColumns((cols) =>
      mode === 'rename' ? renameColumn(cols, index, value) : insertColumn(cols, index, side, value)
    );
    setNameDialog(null);
  }

  // ── Save ─────────────────────────────────────────────────────────────
  function findIncompleteRows(rows) {
    const nameCol = columns.find((c) => c.key === 'student_name');
    const admCol = columns.find((c) => c.key === 'admission_number');
    const bad = [];
    rows.forEach((row, i) => {
      if (!rowHasContent(row, columns)) return;
      if (!String(row.admission_number ?? '').trim() || !String(row.student_name ?? '').trim()) bad.push(i + 1);
    });
    return { bad, labels: `${admCol?.label || 'Admission No.'} and ${nameCol?.label || 'Student Name'}` };
  }

  async function saveAll({ submit }) {
    if (!bookingId) return false;

    // Never save while the spreadsheet is still loading — an empty read
    // would otherwise replace the saved student list.
    if (!gridRef.current) {
      notify.info('Still loading', 'The student list is still loading — try again in a moment.');
      return false;
    }
    const rows = gridRef.current.getRows();
    const { bad, labels } = findIncompleteRows(rows);
    if (bad.length > 0) {
      const list = bad.length > 6 ? `${bad.slice(0, 6).join(', ')} and ${bad.length - 6} more` : bad.join(', ');
      notify.warning(`Incomplete row${bad.length > 1 ? 's' : ''}`, `Row${bad.length > 1 ? 's' : ''} ${list}: fill in both ${labels}.`);
      return false;
    }

    setSaving(true);
    try {
      const headerRes = await fetch('/api/master-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId, ...header, columnConfig: columns, submit }),
      });
      const headerData = await headerRes.json();
      if (!headerRes.ok) {
        notify.fromResponse(headerData, "Couldn't save the master list details");
        return false;
      }

      const rowsRes = await fetch('/api/master-list/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ masterListId: headerData.masterList.id, rows }),
      });
      const rowsData = await rowsRes.json();
      if (!rowsRes.ok) {
        notify.fromResponse(rowsData, "Couldn't save the student list");
        return false;
      }

      router.refresh(); // dashboard "needs attention" reflects this save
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
    const ok = await saveAll({ submit: false });
    if (ok) notify.success('Draft saved', 'You can come back and finish it any time.');
  }

  async function handleContinue() {
    if (!header.functionName || !header.clubName || !header.functionDate) {
      notify.warning('A few details are missing', 'Fill in the function name, club name and date before continuing.');
      return;
    }
    if (!header.departureTime) {
      notify.warning('Departure time needed', 'Choose the departure time, including AM or PM — the requisition uses it.');
      return;
    }
    if ((gridRef.current?.countFilled() ?? 0) === 0) {
      notify.warning('No students yet', 'Add at least one student to the list before continuing.');
      return;
    }
    const ok = await saveAll({ submit: true });
    if (ok) router.push(`/patron/requisition?bookingId=${encodeURIComponent(bookingId)}`);
  }

  if (!bookingId) {
    return (
      <Card>
        <p className="text-sm text-ink-muted">
          Start a booking first from <span className="font-medium text-ink">Book Resources</span> — the master list
          is created for a specific function.
        </p>
        <Button className="mt-4" onClick={() => router.push('/patron/book-resource')}>
          Go to Book Resources
        </Button>
      </Card>
    );
  }

  if (loading) return <BrandLoader label="Loading master list" />;

  const deleteCol = deleteIndex !== null ? columns[deleteIndex] : null;

  return (
    <div>
      <div className="mb-6 flex items-center gap-2.5">
        <LuTable className="h-5 w-5 text-navy-600" />
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Master List</h1>
          <p className="text-sm text-ink-muted">Enter function details, then fill in the student list below.</p>
        </div>
      </div>

      <Card className="mb-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Input
            label="Function Name"
            value={header.functionName}
            onChange={(e) => setHeader({ ...header, functionName: e.target.value })}
          />
          <Input
            label="Club Name"
            value={header.clubName}
            onChange={(e) => setHeader({ ...header, clubName: e.target.value })}
          />
          <Input label="Venue" value={header.venue} onChange={(e) => setHeader({ ...header, venue: e.target.value })} />
          <Input
            type="date"
            label="Date of Function"
            value={header.functionDate}
            onChange={(e) => setHeader({ ...header, functionDate: e.target.value })}
          />
          <TimePicker
            label="Departure Time"
            value={header.departureTime}
            onChange={(v) => setHeader((h) => ({ ...h, departureTime: v }))}
            hint="Also used on the requisition form."
          />
          <Input
            label="Teacher in Charge"
            value={header.teacherInCharge}
            onChange={(e) => setHeader({ ...header, teacherInCharge: e.target.value })}
          />
        </div>
        <div className="mt-5">
          <Textarea label="Purpose" value={header.purpose} onChange={(e) => setHeader({ ...header, purpose: e.target.value })} />
        </div>
      </Card>

      <Card className="mb-5 p-0">
        <MasterListGrid
          gridRef={gridRef}
          initialRows={initialRows}
          columns={columns}
          onRequestRename={requestRename}
          onRequestInsert={requestInsert}
          onRequestDelete={requestDelete}
          onOpenColumnManager={() => setManagerOpen(true)}
        />
      </Card>

      <Card className="mb-5">
        <div className="mb-3 flex items-center gap-2">
          <LuPenLine className="h-4 w-4 text-navy-600" />
          <p className="text-sm font-semibold text-ink">Approval Signatures</p>
        </div>
        <p className="mb-4 text-xs text-ink-faint">
          Reserved for the approval chain — each signatory signs electronically once this master list reaches them.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {SIGNATORIES.map((s) => (
            <div key={s.role} className="rounded-lg border border-dashed border-border p-4 text-center">
              <div className="mb-3 h-14 rounded-md bg-surface-muted" />
              <p className="text-xs font-medium text-ink">{s.label}</p>
              <p className="text-xs text-ink-faint">Date: —</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button variant="secondary" className="sm:w-auto" loading={saving} onClick={handleSaveDraft}>
          Save Draft
        </Button>
        <Button className="sm:w-auto" loading={saving} onClick={handleContinue}>
          Continue to Requisition
        </Button>
      </div>

      {/* Full column editor */}
      <ColumnManager
        open={managerOpen}
        onClose={() => setManagerOpen(false)}
        columns={columns}
        onChange={setColumns}
        onDeleteColumn={deleteColumnAt}
      />

      {/* Rename / insert one column (from right-click or header double-click) */}
      <Modal
        open={!!nameDialog}
        onClose={() => setNameDialog(null)}
        size="sm"
        title={nameDialog?.mode === 'rename' ? 'Rename column' : 'Insert column'}
        description={
          nameDialog?.mode === 'insert'
            ? `New column ${nameDialog.side === 'left' ? 'before' : 'after'} "${columns[nameDialog.index]?.label ?? ''}".`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setNameDialog(null)}>
              Cancel
            </Button>
            <Button onClick={submitNameDialog}>{nameDialog?.mode === 'rename' ? 'Rename' : 'Insert'}</Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitNameDialog();
          }}
        >
          <Input
            data-autofocus
            label="Column name"
            maxLength={MAX_LABEL_LENGTH}
            value={nameDialog?.value ?? ''}
            error={nameDialog?.error}
            placeholder="e.g. House"
            onChange={(e) => setNameDialog((d) => ({ ...d, value: e.target.value, error: '' }))}
          />
        </form>
      </Modal>

      {/* Delete confirmation (from right-click) */}
      <Modal
        open={deleteIndex !== null}
        onClose={() => setDeleteIndex(null)}
        size="sm"
        title="Delete column?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteIndex(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                deleteColumnAt(deleteIndex);
                setDeleteIndex(null);
              }}
            >
              Delete column
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          <span className="font-semibold text-ink">&ldquo;{deleteCol?.label}&rdquo;</span> and anything typed in it
          will be removed from this master list. You can add the column back later, but its contents won&apos;t return.
        </p>
      </Modal>
    </div>
  );
}

export default function MasterListPage() {
  return (
    <Suspense fallback={<BrandLoader label="Loading master list" />}>
      <MasterListContent />
    </Suspense>
  );
}
