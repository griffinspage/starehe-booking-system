'use client';

import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { LuArrowUp, LuArrowDown, LuTrash2, LuLock, LuPlus, LuRotateCcw } from 'react-icons/lu';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import {
  MAX_COLUMNS,
  MAX_LABEL_LENGTH,
  appendColumn,
  isRequiredKey,
  moveColumn,
  removedBuiltins,
  renameColumn,
  restoreBuiltin,
  validateLabel,
} from '@/utils/masterListColumns';

/**
 * Full column editor: rename, reorder, delete, add and restore columns.
 * Changes apply immediately to the parent's column state.
 * onDeleteColumn(index) lets the parent clear that column's data.
 */
export default function ColumnManager({ open, onClose, columns, onChange, onDeleteColumn }) {
  const [drafts, setDrafts] = useState({});
  const [errors, setErrors] = useState({});
  const [confirmKey, setConfirmKey] = useState(null);
  const [newLabel, setNewLabel] = useState('');
  const [newError, setNewError] = useState('');

  // Reset transient state each time the dialog opens.
  useEffect(() => {
    if (open) {
      setDrafts({});
      setErrors({});
      setConfirmKey(null);
      setNewLabel('');
      setNewError('');
    }
  }, [open]);

  function commitRename(index) {
    const col = columns[index];
    const draft = drafts[col.key];
    if (draft === undefined || draft.trim() === col.label) {
      setDrafts(({ [col.key]: _, ...rest }) => rest);
      setErrors(({ [col.key]: _, ...rest }) => rest);
      return;
    }
    const err = validateLabel(draft, columns, index);
    if (err) {
      setErrors((e) => ({ ...e, [col.key]: err }));
      return;
    }
    onChange(renameColumn(columns, index, draft));
    setDrafts(({ [col.key]: _, ...rest }) => rest);
    setErrors(({ [col.key]: _, ...rest }) => rest);
  }

  function addColumn() {
    const err =
      columns.length >= MAX_COLUMNS
        ? `A master list can have at most ${MAX_COLUMNS} columns.`
        : validateLabel(newLabel, columns);
    if (err) {
      setNewError(err);
      return;
    }
    onChange(appendColumn(columns, newLabel));
    setNewLabel('');
    setNewError('');
  }

  const removed = removedBuiltins(columns);
  const atMax = columns.length >= MAX_COLUMNS;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Customize columns"
      description="Keep only the columns this function needs. Renamed and added columns appear on the approved PDF."
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <ul className="divide-y divide-border rounded-lg border border-border">
        {columns.map((col, index) => {
          const required = isRequiredKey(col.key);
          const confirming = confirmKey === col.key;
          const value = drafts[col.key] ?? col.label;
          return (
            <li key={col.key} className="px-3 py-2.5">
              <div className="flex items-center gap-2">
                <div className="flex flex-col">
                  <button
                    type="button"
                    aria-label={`Move ${col.label} left`}
                    disabled={index === 0}
                    onClick={() => onChange(moveColumn(columns, index, -1))}
                    className="rounded p-0.5 text-ink-faint hover:bg-surface-muted hover:text-ink disabled:opacity-30"
                  >
                    <LuArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${col.label} right`}
                    disabled={index === columns.length - 1}
                    onClick={() => onChange(moveColumn(columns, index, 1))}
                    className="rounded p-0.5 text-ink-faint hover:bg-surface-muted hover:text-ink disabled:opacity-30"
                  >
                    <LuArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>

                <input
                  value={value}
                  maxLength={MAX_LABEL_LENGTH}
                  aria-label={`Column name for ${col.label}`}
                  onChange={(e) => setDrafts((d) => ({ ...d, [col.key]: e.target.value }))}
                  onBlur={() => commitRename(index)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitRename(index);
                    }
                  }}
                  className={clsx('input-field py-2', errors[col.key] && 'border-status-rejected')}
                />

                <span
                  className={clsx(
                    'hidden shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide sm:inline',
                    col.builtin ? 'bg-navy-50 text-navy-700' : 'bg-gold-50 text-gold-700'
                  )}
                >
                  {col.builtin ? 'Standard' : 'Custom'}
                </span>

                {required ? (
                  <span
                    title="Required — used to identify each student"
                    className="flex h-8 w-8 shrink-0 items-center justify-center text-ink-faint"
                  >
                    <LuLock className="h-4 w-4" />
                  </span>
                ) : confirming ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteColumn(index);
                        setConfirmKey(null);
                      }}
                      className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmKey(null)}
                      className="rounded-md px-2 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-muted"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={`Delete ${col.label}`}
                    onClick={() => setConfirmKey(col.key)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-faint hover:bg-red-50 hover:text-status-rejected"
                  >
                    <LuTrash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              {errors[col.key] && <p className="field-error ml-7">{errors[col.key]}</p>}
              {confirming && (
                <p className="ml-7 mt-1 text-xs text-status-rejected">
                  Anything typed in this column will be removed from the list.
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-5">
        <p className="label">Add a column</p>
        <div className="flex gap-2">
          <input
            value={newLabel}
            maxLength={MAX_LABEL_LENGTH}
            disabled={atMax}
            placeholder={atMax ? `Maximum of ${MAX_COLUMNS} columns reached` : 'e.g. House, Dormitory, Medical notes'}
            onChange={(e) => {
              setNewLabel(e.target.value);
              setNewError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addColumn();
              }
            }}
            className="input-field"
          />
          <Button variant="secondary" icon={LuPlus} onClick={addColumn} disabled={atMax}>
            Add
          </Button>
        </div>
        {newError && <p className="field-error">{newError}</p>}
      </div>

      {removed.length > 0 && (
        <div className="mt-5">
          <p className="label">Removed standard columns</p>
          <div className="flex flex-wrap gap-2">
            {removed.map((c) => (
              <button
                key={c.key}
                type="button"
                disabled={atMax}
                onClick={() => onChange(restoreBuiltin(columns, c.key))}
                className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1 text-xs font-medium text-ink-muted hover:border-navy-300 hover:text-navy-700 disabled:opacity-40"
              >
                <LuRotateCcw className="h-3 w-3" /> {c.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
