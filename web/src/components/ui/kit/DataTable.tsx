import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Table as RACTable,
  TableHeader,
  TableBody,
  Column,
  ColumnResizer,
  Row,
  Cell,
  ResizableTableContainer,
  useDragAndDrop,
  type DragAndDropHooks,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { Button } from './Button.js';
import { useVirtualWindow } from './VirtualCollection.js';

export interface DataTableColumn<T> {
  id: string;
  header: ReactNode;
  render: (row: T, index: number) => ReactNode;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  isRowHeader?: boolean;
  defaultVisible?: boolean;
  className?: string;
  ariaLabel?: string;
  resizable?: boolean;
  truncate?: boolean;
}

type BodyItem<T> =
  | { kind: 'row'; id: string; row: T; index: number }
  | { kind: 'top-spacer'; id: string; height: number }
  | { kind: 'bottom-spacer'; id: string; height: number }
  | { kind: 'group-header'; id: string; title: ReactNode };

export interface DataTableProps<T> {
  rows: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T) => string;
  ariaLabel?: string;
  tableClassName?: string;
  className?: string;
  selectable?: boolean;
  selectedKeys?: Set<string>;
  onSelectionChange?: (keys: Set<string>, row?: T, event?: MouseEvent) => void;
  onRowAction?: (row: T, index: number) => void;
  onRowClick?: (row: T) => void;
  onEscapeClear?: () => void;
  getRowClassName?: (row: T) => string;
  virtualize?: boolean;
  rowHeight?: number;
  scrollElement?: HTMLElement | null;
  groupBy?: (row: T) => string | undefined;
  renderGroupHeader?: (key: string, rows: T[]) => ReactNode;
  empty?: ReactNode;
  resizable?: boolean;
  onColumnWidthsChange?: (widths: Record<string, number>) => void;
  playingId?: string;
  renderContextMenu?: (row: T, children: ReactNode, selectedRows: T[]) => ReactNode;
  onReorder?: (keys: Set<string>, targetKey: string, dropPosition: string) => void;
  getDragItems?: (keys: Set<string>) => Record<string, string>[];
  dragPointerSource?: 'item' | 'handle';
}

function isInteractiveTarget(target: EventTarget, currentTarget: EventTarget) {
  let node: Node | null = target as Node;
  while (node && node !== currentTarget) {
    if (node instanceof Element) {
      const tag = node.tagName.toLowerCase();
      if (
        tag === 'a' || tag === 'button' || tag === 'input' ||
        tag === 'select' || tag === 'textarea' ||
        node.getAttribute('role') === 'menuitem'
      ) {
        return true;
      }
    }
    node = node.parentNode;
  }
  return false;
}

const FALLBACK_ROWS = 25;

export function DataTable<T>({
  rows,
  columns,
  getRowId,
  ariaLabel = 'Data table',
  className,
  tableClassName,
  selectable = false,
  selectedKeys = new Set<string>(),
  onSelectionChange,
  onRowAction,
  onRowClick,
  onEscapeClear,
  getRowClassName,
  virtualize = false,
  rowHeight = 48,
  scrollElement = null,
  groupBy,
  renderGroupHeader,
  empty,
  resizable = true,
  onColumnWidthsChange,
  playingId,
  renderContextMenu,
  onReorder,
  getDragItems,
  dragPointerSource = 'handle',
}: DataTableProps<T>) {
  const allColumns = columns;
  const primaryColIdx = Math.max(0, columns.findIndex((c) => !c.id.startsWith('__')));
  const colCount = Math.max(1, allColumns.length);
  const windowEnabled = virtualize && !groupBy && !onReorder;

  const rowIndexMap = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((row, i) => m.set(getRowId(row), i));
    return m;
  }, [rows, getRowId]);

  const { active: windowActive, virtualizer, virtualItems } = useVirtualWindow({
    items: rows,
    getId: getRowId,
    scrollElement,
    estimateSize: () => rowHeight,
    enabled: windowEnabled,
    overscan: 5,
  });

  const bodyItems = useMemo<BodyItem<T>[]>(() => {
    if (groupBy) {
      const out: BodyItem<T>[] = [];
      const groups: { key: string; items: T[] }[] = [];
      for (const row of rows) {
        const key = groupBy(row) ?? '';
        const current = groups[groups.length - 1];
        if (!current || current.key !== key) groups.push({ key, items: [row] });
        else current.items.push(row);
      }
      groups.forEach((group, groupIdx) => {
        if (group.key !== '') {
          out.push({ kind: 'group-header', id: `__group-${groupIdx}`, title: renderGroupHeader ? renderGroupHeader(group.key, group.items) : group.key });
        }
        for (const row of group.items) {
          out.push({ kind: 'row', id: getRowId(row), row, index: rowIndexMap.get(getRowId(row)) ?? 0 });
        }
      });
      return out;
    }
    if (!windowEnabled) {
      return rows.map((row) => ({ kind: 'row', id: getRowId(row), row, index: rowIndexMap.get(getRowId(row)) ?? 0 }));
    }
    if (!windowActive || virtualItems.length === 0) {
      const shown = rows.length > FALLBACK_ROWS ? rows.slice(0, FALLBACK_ROWS) : rows;
      const rest = rows.length - shown.length;
      const out: BodyItem<T>[] = shown.map((row, i) => ({ kind: 'row', id: getRowId(row), row, index: i }));
      if (rest > 0) out.push({ kind: 'bottom-spacer', id: '__bottom-spacer', height: rest * rowHeight });
      return out;
    }
    const firstIdx = virtualItems[0]?.index ?? 0;
    const last = virtualItems[virtualItems.length - 1];
    const lastIdx = last?.index ?? 0;
    const topH = virtualItems[0]?.start ?? 0;
    const bottomH = Math.max(0, virtualizer.getTotalSize() - (last?.end ?? 0));
    const out: BodyItem<T>[] = [];
    if (topH > 0) out.push({ kind: 'top-spacer', id: '__top-spacer', height: topH });
    for (let idx = firstIdx; idx <= lastIdx; idx++) {
      const row = rows[idx];
      if (row !== undefined) out.push({ kind: 'row', id: getRowId(row), row, index: idx });
    }
    if (bottomH > 0) out.push({ kind: 'bottom-spacer', id: '__bottom-spacer', height: bottomH });
    return out;
  }, [rows, windowEnabled, groupBy, renderGroupHeader, getRowId, rowIndexMap, windowActive, virtualItems, virtualizer]);

  const handlersRef = useRef({ selectable, onSelectionChange, onRowAction, onRowClick, onEscapeClear, selectedKeys });
  handlersRef.current = { selectable, onSelectionChange, onRowAction, onRowClick, onEscapeClear, selectedKeys };
  const rowIndexRef = useRef(rowIndexMap);
  rowIndexRef.current = rowIndexMap;
  const rowMapRef = useRef(new Map<string, T>());
  rowMapRef.current = new Map(rows.map((r) => [getRowId(r), r]));

  const rowElementIdsRef = useRef(new Map<Element, string>());
  const cleanupsRef = useRef(new Map<string, () => void>());
  const refCallbacksRef = useRef(new Map<string, (el: HTMLTableRowElement | null) => void>());

  const getRowRef = (id: string) => {
    const cached = refCallbacksRef.current.get(id);
    if (cached) return cached;
    let attachedEl: HTMLTableRowElement | null = null;
    const cb = (el: HTMLTableRowElement | null) => {
      if (attachedEl) rowElementIdsRef.current.delete(attachedEl);
      attachedEl = el;
      if (el) rowElementIdsRef.current.set(el, id);
      cleanupsRef.current.get(id)?.();
      cleanupsRef.current.delete(id);
      if (!el) return;
      const onClick = (ev: globalThis.MouseEvent) => {
        const h = handlersRef.current;
        const row = rowMapRef.current.get(id);
        if (!row || (ev.target && isInteractiveTarget(ev.target, el))) return;
        if (h.selectable) h.onSelectionChange?.(h.selectedKeys, row, ev);
        h.onRowClick?.(row);
      };
      const onDblClick = (ev: globalThis.MouseEvent) => {
        const h = handlersRef.current;
        const row = rowMapRef.current.get(id);
        if (row && !(ev.target && isInteractiveTarget(ev.target, el))) {
          h.onRowAction?.(row, rowIndexRef.current.get(id) ?? 0);
        }
      };
      const onKeyDown = (ev: KeyboardEvent) => {
        const h = handlersRef.current;
        const row = rowMapRef.current.get(id);
        if (ev.key === 'Enter' && row && !(ev.target && isInteractiveTarget(ev.target, el))) {
          ev.preventDefault();
          h.onRowAction?.(row, rowIndexRef.current.get(id) ?? 0);
        }
      };

      el.addEventListener('click', onClick);
      el.addEventListener('dblclick', onDblClick);
      el.addEventListener('keydown', onKeyDown);
      cleanupsRef.current.set(id, () => {
        el.removeEventListener('click', onClick);
        el.removeEventListener('dblclick', onDblClick);
        el.removeEventListener('keydown', onKeyDown);
      });
    };
    refCallbacksRef.current.set(id, cb);
    return cb;
  };


  const dndEnabled = Boolean(onReorder || getDragItems);
  const reorderHandler = onReorder
    ? (e: { keys: Set<unknown>; target: { key: unknown; dropPosition: string } }) => {
        const keys = new Set([...e.keys].map(String));
        onReorder(keys, String(e.target.key), e.target.dropPosition);
      }
    : undefined;
  const getItemsFn = useRef(getDragItems);
  getItemsFn.current = getDragItems;
  const dnd = useDragAndDrop<Record<string, string>>({
    getItems: (keys) => {
      const strKeys = new Set([...keys].map(String));
      if (getItemsFn.current) return getItemsFn.current(strKeys);
      return [...strKeys].map((k) => ({ 'text/plain': k }));
    },
    onReorder: reorderHandler,
    pointerDragSource: dragPointerSource,
  });
  const dragAndDropHooks = dndEnabled ? (dnd.dragAndDropHooks as unknown as DragAndDropHooks) : undefined;

  const tableNode = (
    <RACTable
      aria-label={ariaLabel}
      selectionMode={selectable ? 'multiple' : 'none'}
      selectedKeys={selectable ? selectedKeys : undefined}
      onSelectionChange={() => {}}
      disabledBehavior="all"
      dragAndDropHooks={dragAndDropHooks}
      className={cn('w-full min-w-[640px] text-left text-sm', className, tableClassName)}
    >
      <TableHeader className="border-b border-outline text-xs text-on-surface-variant sm:text-sm">
        {allColumns.map((col, headerIdx) => (
          <Column
            key={col.id}
            id={col.id}
            isRowHeader={col.isRowHeader ?? headerIdx === primaryColIdx}
            ref={(el: HTMLTableHeaderCellElement | null) => {
              if (el) {
                const label = col.ariaLabel ?? (typeof col.header === 'string' ? col.header : '');
                if (resizable && label) el.setAttribute('aria-label', label);
                else el.removeAttribute('aria-label');
              }
            }}
            width={resizable ? (col.width ?? 160) : undefined}
            minWidth={resizable ? (col.minWidth ?? 80) : undefined}
            maxWidth={resizable ? col.maxWidth : undefined}
            className={cn('truncate py-2 pr-3 text-left font-medium sm:pr-6', col.className)}
          >
            <span className="inline-flex items-center gap-1">
              <span className="truncate">{col.header}</span>
              {resizable && col.resizable !== false && <ColumnResizer />}
            </span>
          </Column>
        ))}
      </TableHeader>
      <TableBody items={bodyItems}>
        {(item: BodyItem<T>) => {
          if (item.kind !== 'row') {
            const isSpacer = item.kind !== 'group-header';
            return (
              <Row
                id={item.id}
                isDisabled
                ref={isSpacer ? (el: HTMLTableRowElement | null) => { if (el) el.setAttribute('aria-hidden', 'true'); } : undefined}
                style={isSpacer ? { height: item.height } : undefined}
                className={item.kind === 'group-header' ? 'bg-transparent' : ''}
              >
                <Cell
                  colSpan={colCount}
                  style={isSpacer ? { padding: 0, border: 0 } : undefined}
                  className={item.kind === 'group-header' ? 'py-2 pr-4 text-left text-xs font-semibold uppercase tracking-wider text-on-surface-variant' : ''}
                >
                  {item.kind === 'group-header' ? item.title : ''}
                  {item.kind === 'group-header' && dndEnabled && (
                    <Button slot="drag" variant="ghost" size="icon" aria-label="Drag to reorder" className="sr-only h-px w-px overflow-hidden p-0" />
                  )}
                </Cell>
              </Row>
            );
          }
          const isSelected = selectable && selectedKeys.has(item.id);
          const isPlaying = playingId !== undefined && playingId === item.id;
          return (
            <Row
              id={item.id}
              ref={getRowRef(item.id)}
              className={cn(
                'group h-12 transition outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                selectable && 'cursor-pointer select-none',
                dragPointerSource === 'item' && getDragItems && 'cursor-grab active:cursor-grabbing',
                isSelected ? 'bg-surface-container-high' : 'hover:bg-surface-container-high',
                getRowClassName?.(item.row),
              )}
            >
              {allColumns.map((col, colIdx) => (
                <Cell
                  key={col.id}
                  className={cn(
                    'py-2 pr-4 sm:pr-6',
                    col.truncate !== false && 'truncate',
                    colIdx === primaryColIdx && 'font-semibold',
                    colIdx === primaryColIdx && isPlaying && 'text-primary',
                    col.className,
                  )}
                >
                  {col.render(item.row, item.index)}
                  {colIdx === primaryColIdx && getDragItems && dragPointerSource === 'item' && (
                    <Button slot="drag" variant="ghost" size="icon" aria-label="Drag to playlist" className="sr-only h-px w-px overflow-hidden p-0" />
                  )}
                </Cell>
              ))}
            </Row>
          );
        }}
      </TableBody>
    </RACTable>
  );

  const [contextRow, setContextRow] = useState<T | null>(null);
  const handleContextMenuCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!renderContextMenu) return;
    const target = e.target as Element;
    const tr = target.closest('tr');
    const rowId = tr ? rowElementIdsRef.current.get(tr) : undefined;
    if (!rowId) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    setContextRow(rowMapRef.current.get(rowId) ?? null);
  };

  const selectedRows = selectable && selectedKeys.size > 0
    ? rows.filter((r) => selectedKeys.has(getRowId(r)))
    : [];
  const effectiveContextRow = contextRow ?? rows[0];
  const menuSelection = selectedRows.length > 0 ? selectedRows : effectiveContextRow ? [effectiveContextRow] : [];

  const tableBlock = (
    <div className="overflow-x-auto" data-table-context-anchor onContextMenuCapture={renderContextMenu ? handleContextMenuCapture : undefined} onKeyDownCapture={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) onEscapeClear?.(); }}>
      {resizable ? (
        <ResizableTableContainer
          onResizeEnd={(widths) => {
            if (!onColumnWidthsChange) return;
            const next: Record<string, number> = {};
            for (const [key, val] of widths) {
              const px = typeof val === 'number' ? val : Number.parseFloat(String(val));
              if (Number.isFinite(px)) next[String(key)] = Math.round(px);
            }
            onColumnWidthsChange(next);
          }}
        >
          {tableNode}
        </ResizableTableContainer>
      ) : tableNode}
      {rows.length === 0 && empty !== undefined && (
        <div className="py-8 text-center text-sm text-on-surface-variant">{empty}</div>
      )}
    </div>
  );

  if (renderContextMenu && rows.length > 0 && effectiveContextRow) {
    return <>{renderContextMenu(effectiveContextRow, tableBlock, menuSelection)}</>;
  }
  return tableBlock;
}
