'use client';

import { memo, useCallback, useImperativeHandle, useMemo, useRef, useState, forwardRef, useEffect } from 'react';
import { HotTable } from '@handsontable/react';
import { registerAllModules } from 'handsontable/registry';
import 'handsontable/dist/handsontable.full.min.css';
import { LuColumns3, LuPlus, LuUsers } from 'react-icons/lu';
import {
  ATTENDANCE_OPTIONS,
  MAX_COLUMNS,
  isAttendanceKey,
  isRequiredKey,
  rowHasContent,
} from '@/utils/masterListColumns';

registerAllModules();

const SEPARATOR = { name: '---------' };

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function blankRows(count) {
  return Array.from({ length: count }, () => ({ attendance_status: 'expected' }));
}

/**
 * The Handsontable itself. Memoised so it only re-renders when the column
 * layout changes — typing in the page's other fields must not reload the
 * grid (that would reset the selection and undo history).
 */
const GridTable = memo(function GridTable({ hotRef, data, hotColumns, colHeaders, contextMenu, onDataChange, onHeaderDoubleClick }) {
  return (
    <HotTable
      ref={hotRef}
      data={data}
      columns={hotColumns}
      colHeaders={colHeaders}
      rowHeaders
      height={480}
      width="100%"
      stretchH="all"
      manualColumnResize
      contextMenu={contextMenu}
      copyPaste
      undo
      afterChange={(changes, source) => {
        if (source !== 'loadData') onDataChange();
      }}
      afterCreateRow={onDataChange}
      afterRemoveRow={onDataChange}
      afterOnCellMouseDown={(event, coords) => {
        // Double-click a column header to rename it.
        if (coords.row < 0 && coords.col >= 0 && event.detail === 2) onHeaderDoubleClick(coords.col);
      }}
      licenseKey="non-commercial-and-evaluation"
    />
  );
});

/**
 * Student list spreadsheet with patron-editable columns.
 *
 * Props:
 *   initialRows  — row objects keyed by column key (see utils/masterListColumns)
 *   columns      — [{ key, label, builtin }] (owned by the parent page)
 *   onRequestRename(index), onRequestInsert(index, side), onRequestDelete(index),
 *   onOpenColumnManager()
 *
 * Ref API: getRows(), addRow(count), clearColumn(key), countFilled()
 */
const MasterListGrid = forwardRef(function MasterListGrid(
  { initialRows, columns, onRequestRename, onRequestInsert, onRequestDelete, onOpenColumnManager, gridRef },
  ref
) {
  const hotRef = useRef(null);

  // The grid edits this array in place; it is created once and never replaced.
  const [data] = useState(() =>
    initialRows && initialRows.length > 0 ? initialRows.map((r) => ({ ...r })) : blankRows(15)
  );

  // Refs keep the Handsontable callbacks (created once) pointing at fresh values.
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const handlersRef = useRef({});
  handlersRef.current = { onRequestRename, onRequestInsert, onRequestDelete };

  const [filled, setFilled] = useState(() => data.filter((r) => rowHasContent(r, columns)).length);

  const readRows = useCallback(() => {
    const instance = hotRef.current?.hotInstance;
    if (!instance) return [];
    const cols = columnsRef.current;
    return instance.getData().map((cells) => {
      const row = {};
      cols.forEach((c, i) => {
        row[c.key] = cells[i] ?? '';
      });
      if (!row.attendance_status) row.attendance_status = 'expected';
      return row;
    });
  }, []);

  const recount = useCallback(() => {
    const cols = columnsRef.current;
    setFilled(readRows().filter((r) => rowHasContent(r, cols)).length);
  }, [readRows]);

  // Columns changed → content-bearing columns may have changed too.
  useEffect(() => {
    recount();
  }, [columns, recount]);

  const onHeaderDoubleClick = useCallback((col) => handlersRef.current.onRequestRename?.(col), []);

  const hotColumns = useMemo(
    () =>
      columns.map((c) =>
        isAttendanceKey(c.key)
          ? { data: c.key, type: 'dropdown', source: ATTENDANCE_OPTIONS, allowInvalid: false }
          : { data: c.key, type: 'text' }
      ),
    [columns]
  );
  // Handsontable renders headers as HTML, so escape the patron's labels.
  const colHeaders = useMemo(() => columns.map((c) => escapeHtml(c.label)), [columns]);

  const contextMenu = useMemo(() => {
    // `this` is the Handsontable instance inside these callbacks.
    function selectedColumn(hot) {
      if (hot.selection?.isSelectedByRowHeader?.()) return -1;
      const range = hot.getSelectedRangeLast?.();
      return range ? range.highlight.col : -1;
    }
    const noColumn = function noColumn() {
      return selectedColumn(this) < 0;
    };
    const cannotInsert = function cannotInsert() {
      return selectedColumn(this) < 0 || columnsRef.current.length >= MAX_COLUMNS;
    };

    return {
      items: {
        row_above: {},
        row_below: {},
        remove_row: {},
        sep1: SEPARATOR,
        sbms_col_left: {
          name: 'Insert column left',
          disabled: cannotInsert,
          callback(key, selection) {
            handlersRef.current.onRequestInsert?.(selection[0].start.col, 'left');
          },
        },
        sbms_col_right: {
          name: 'Insert column right',
          disabled: cannotInsert,
          callback(key, selection) {
            handlersRef.current.onRequestInsert?.(selection[0].start.col, 'right');
          },
        },
        sbms_col_rename: {
          name: 'Rename column…',
          disabled: noColumn,
          callback(key, selection) {
            handlersRef.current.onRequestRename?.(selection[0].start.col);
          },
        },
        sbms_col_delete: {
          name: 'Delete column',
          disabled() {
            const col = selectedColumn(this);
            return col < 0 || isRequiredKey(columnsRef.current[col]?.key);
          },
          callback(key, selection) {
            handlersRef.current.onRequestDelete?.(selection[0].start.col);
          },
        },
        sep2: SEPARATOR,
        copy: {},
        cut: {},
        undo: {},
        redo: {},
      },
    };
  }, []);

  // `gridRef` prop: refs aren't reliably forwarded through next/dynamic.
  useImperativeHandle(gridRef || ref, () => ({
    getRows: readRows,
    countFilled() {
      const cols = columnsRef.current;
      return readRows().filter((r) => rowHasContent(r, cols)).length;
    },
    addRow(count = 5) {
      const instance = hotRef.current?.hotInstance;
      if (!instance) return;
      instance.alter('insert_row_below', Math.max(instance.countRows() - 1, 0), count);
    },
    /** Wipes a deleted column's values so they can't reappear or be saved. */
    clearColumn(key) {
      for (const row of data) delete row[key];
      hotRef.current?.hotInstance?.render();
      recount();
    },
  }));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="flex items-center gap-3">
          <p className="text-sm font-semibold text-ink">Student List</p>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 px-2.5 py-0.5 text-xs font-semibold text-navy-700">
            <LuUsers className="h-3.5 w-3.5" />
            {filled} {filled === 1 ? 'student' : 'students'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenColumnManager}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <LuColumns3 className="h-3.5 w-3.5" /> Customize columns
          </button>
          <button
            type="button"
            onClick={() => {
              const instance = hotRef.current?.hotInstance;
              if (instance) instance.alter('insert_row_below', Math.max(instance.countRows() - 1, 0), 5);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy-600 transition-colors hover:bg-navy-50"
          >
            <LuPlus className="h-3.5 w-3.5" /> Add 5 rows
          </button>
        </div>
      </div>

      <div className="p-3">
        <div className="relative isolate z-0 overflow-hidden rounded-lg border border-border">
          <GridTable
            hotRef={hotRef}
            data={data}
            hotColumns={hotColumns}
            colHeaders={colHeaders}
            contextMenu={contextMenu}
            onDataChange={recount}
            onHeaderDoubleClick={onHeaderDoubleClick}
          />
        </div>
        <p className="mt-2 text-xs text-ink-faint">
          Tip: right-click any column to insert, rename or delete it, or double-click a column heading to rename it.
          Admission No. and Student Name are required and can only be renamed.
        </p>
      </div>
    </div>
  );
});

export default MasterListGrid;
