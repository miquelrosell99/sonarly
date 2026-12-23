import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { useState } from 'react';
import { DataTable } from './DataTable.js';
import { CollectionGrid } from './CollectionGrid.js';
import { SortableCollection, reorderItems } from './SortableCollection.js';
import { OverlayProvider } from './OverlayProvider.js';
import { useColumnConfig } from '../../../hooks/useColumnConfig.js';
import { ContextMenu } from './ContextMenu.js';
import { Button } from './Button.js';
import { createDataTransfer } from '../../../test/dndTestUtils.js';
import { getSongDragItems, SONG_DRAG_TYPE } from '../../../features/songs/songDragAdapter.js';

afterEach(cleanup);

interface RowData { id: string; title: string }
const items: RowData[] = [
  { id: 'a', title: 'Alpha' },
  { id: 'b', title: 'Beta' },
  { id: 'c', title: 'Gamma' },
];
const cols = [{ id: 'title', header: 'Title', render: (r: RowData) => r.title, isRowHeader: true }];

describe('kit DataTable', () => {
  it('renders rows/cells with table roles and controlled selectedKeys', () => {
    render(
      <OverlayProvider>
        <DataTable rows={items} columns={cols} getRowId={(r) => r.id} selectable selectedKeys={new Set(['b'])} />
      </OverlayProvider>,
    );
    const rows = screen.getAllByRole('row');
    expect(rows.length).toBe(4); // header + 3 rows
    const betaRow = screen.getByText('Beta').closest('tr') as HTMLElement;
    expect(betaRow.getAttribute('aria-selected')).toBe('true');
  });

  it('calls onSelectionChange on click and onRowAction once on double-click and Enter, skipping links', () => {
    const onSel = vi.fn();
    const onAct = vi.fn();
    render(
      <DataTable
        rows={[{ id: 'a', title: 'Alpha' }]}
        columns={[{ id: 'title', header: 'Title', render: (r) => <a href="#x">{r.title}</a> }]}
        getRowId={(r) => r.id}
        selectable
        onSelectionChange={onSel}
        onRowAction={onAct}
      />,
    );
    const link = screen.getByText('Alpha').closest('a')!;
    fireEvent.click(link);
    expect(onSel).not.toHaveBeenCalled();
    fireEvent.doubleClick(link);
    expect(onAct).not.toHaveBeenCalled();

    const tr = screen.getByText('Alpha').closest('tr')!;
    fireEvent.click(tr);
    expect(onSel).toHaveBeenCalledTimes(1);
    fireEvent.doubleClick(tr);
    expect(onAct).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(tr, { key: 'Enter' });
    expect(onAct).toHaveBeenCalledTimes(2);
  });

  it('renders windowed rows with exact bottom spacer and skips spacer in row count', () => {
    const big = Array.from({ length: 400 }, (_, i) => ({ id: `i-${i}`, title: `Item ${i}` }));
    const { container } = render(
      <DataTable rows={big} columns={cols} getRowId={(r) => r.id} virtualize scrollElement={null} rowHeight={48} />,
    );
    const nonSpacers = container.querySelectorAll('tbody tr:not([aria-hidden="true"])');
    expect(nonSpacers.length).toBe(25);
    const spacer = container.querySelector('tr[aria-hidden="true"]') as HTMLElement;
    expect(spacer).toBeTruthy();
    const px = Number(spacer.style.height.replace('px', ''));
    expect(px + nonSpacers.length * 48).toBe(400 * 48);
  });

  it('opens row context menu on contextmenu and fires section action', async () => {
    const onPlay = vi.fn();
    render(
      <OverlayProvider>
        <DataTable
          rows={items}
          columns={cols}
          getRowId={(r) => r.id}
          renderContextMenu={(_row, children) => (
            <ContextMenu sections={[{ items: [{ id: 'play', label: 'Play row', onAction: onPlay }] }]}>{children}</ContextMenu>
          )}
        />
      </OverlayProvider>,
    );
    const tr = screen.getByText('Beta').closest('tr')!;
    fireEvent.contextMenu(tr, { clientX: 10, clientY: 20 });
    await waitFor(() => expect(screen.getByRole('menu')).toBeTruthy());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Play row' }));
    await waitFor(() => expect(onPlay).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });
});

describe('kit CollectionGrid and SortableCollection', () => {
  it('CollectionGrid renders GridList items with action', () => {
    const onAction = vi.fn();
    render(<CollectionGrid items={items} getId={(i) => i.id} renderItem={(i) => <Button onPress={() => onAction(i.id)}>{i.title}</Button>} />);
    expect(screen.getAllByRole('row').length).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: 'Beta' }));
    expect(onAction).toHaveBeenCalledWith('b');
  });

  it('reorderItems moves single and multi selections before/after target preserving order', () => {
    expect(reorderItems(items, new Set(['c']), (i) => i.id, 'a', 'before').map((i) => i.id)).toEqual(['c', 'a', 'b']);
    expect(reorderItems(items, new Set(['a']), (i) => i.id, 'c', 'after').map((i) => i.id)).toEqual(['b', 'c', 'a']);
    expect(reorderItems(items, new Set(['a', 'c']), (i) => i.id, 'b', 'after').map((i) => i.id)).toEqual(['b', 'a', 'c']);
  });

  it('SortableCollection renders items synchronously as draggable options with reorder callback wiring', () => {
    function Host() {
      const [list, setList] = useState(['One', 'Two']);
      return <SortableCollection items={list} getId={(x) => x} renderItem={(x) => <span>{x}</span>} onReorder={setList} />;
    }
    render(<Host />);
    expect(screen.getByText('One')).toBeTruthy();
    const items = screen.getAllByLabelText(/One|Two/).filter((el) => el.getAttribute('draggable') === 'true');
    expect(items).toHaveLength(2);
  });
});


describe('DataTable keyboard DnD, song payload, and sorting handles', () => {
  it('reorders via keyboard on the drag handle button (Enter lift, ArrowDown, Enter drop)', async () => {
    const onReorder = vi.fn();
    const rows = [
      { id: 'a', title: 'Alpha' },
      { id: 'b', title: 'Beta' },
      { id: 'c', title: 'Gamma' },
    ];
    render(
      <DataTable
        rows={rows}
        columns={[
          {
            id: '__reorder',
            header: '',
            width: 40,
            resizable: false,
            render: () => <Button slot="drag" variant="ghost" size="icon" aria-label="Drag to reorder" className="h-6 w-6">::</Button>,
          },
          ...cols,
        ]}
        getRowId={(r) => r.id}
        onReorder={onReorder}
        resizable={false}
      />,
    );
    const handles = screen.getAllByRole('button', { name: 'Drag to reorder' });
    expect(handles).toHaveLength(3);
    handles[0].focus();
    fireEvent.keyDown(handles[0], { key: 'Enter', bubbles: true });
    fireEvent.keyUp(handles[0], { key: 'Enter', bubbles: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const active = document.activeElement ?? handles[0];
    fireEvent.keyDown(active, { key: 'ArrowDown', bubbles: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    fireEvent.keyDown(document.activeElement ?? handles[0], { key: 'Enter', bubbles: true });
    fireEvent.keyUp(document.activeElement ?? handles[0], { key: 'Enter', bubbles: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    expect(onReorder).toHaveBeenCalledTimes(1);
    const [keys, targetKey, dropPosition] = onReorder.mock.calls[0] as [Set<string>, string, string];
    expect(keys.has('a')).toBe(true);
    expect(typeof targetKey).toBe('string');
    expect(['before', 'after', 'on']).toContain(dropPosition);
  });

  it('serializes multi-song drag items on row dragStart', () => {
    render(
      <DataTable
        rows={items}
        columns={cols}
        getRowId={(r) => r.id}
        selectable
        selectedKeys={new Set(['a', 'b'])}
        dragPointerSource="item"
        getDragItems={(keys) => {
          const dragged = items.filter((it) => keys.has(it.id)).map((it) => it.id);
          return getSongDragItems(dragged.length ? dragged : [items[0].id]);
        }}
        resizable={false}
      />,
    );
    const firstRow = screen.getByText('Alpha').closest('tr') as HTMLElement;
    const dt = createDataTransfer();
    fireEvent.dragStart(firstRow, { dataTransfer: dt });
    const raw = dt.getData(SONG_DRAG_TYPE);
    expect(raw).toBeTruthy();
    const ids = JSON.parse(raw) as string[];
    expect(ids.length).toBeGreaterThanOrEqual(1);
    expect(ids.every((id) => items.some((it) => it.id === id))).toBe(true);
  });

  it('SortableCollection reorders on native drop and keeps chip focus free of option roles', async () => {
    const onReorder = vi.fn();
    function Host() {
      const [list, setList] = useState(['One', 'Two', 'Three']);
      return (
        <SortableCollection
          items={list}
          getId={(x) => x}
          renderItem={(x) => <span>{x}</span>}
          onReorder={(next) => { onReorder(next); setList(next); }}
        />
      );
    }
    render(<Host />);
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    const one = screen.getByText('One').closest('[draggable="true"]') as HTMLElement;
    const three = screen.getByText('Three').closest('[draggable="true"]') as HTMLElement;
    const dt = createDataTransfer();
    fireEvent.dragStart(one, { dataTransfer: dt });
    fireEvent.dragEnter(three, { dataTransfer: dt });
    fireEvent.dragOver(three, { dataTransfer: dt });
    fireEvent.drop(three, { dataTransfer: dt });
    await waitFor(() => expect(onReorder).toHaveBeenCalledWith(['Two', 'Three', 'One']));
  });
});

describe('DataTable column resize persistence with useColumnConfig', () => {
  beforeEach(() => { window.localStorage.clear(); });
  afterEach(() => { window.localStorage.clear(); });

  it('persists keyboard-resized widths to sonarly-table-layout and restores them on next render', async () => {
    function Harness() {
      const config = useColumnConfig('resize-test', [{ key: 'title', label: 'Title' }]);
      return (
        <DataTable
          rows={[{ id: '1', title: 'Alpha' }]}
          columns={[{ id: 'title', header: 'Title', width: config.widths.title ?? 160, render: (r: RowData) => r.title }]}
          getRowId={(r) => r.id}
          resizable
          onColumnWidthsChange={config.saveWidths}
        />
      );
    }
    const { unmount } = render(<Harness />);
    const input = document.querySelector('th input[type="range"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    input.focus();
    fireEvent.keyDown(input, { key: 'Enter', bubbles: true });
    fireEvent.keyDown(input, { key: 'ArrowRight', bubbles: true });
    fireEvent.keyDown(input, { key: 'Enter', bubbles: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    const stored = JSON.parse(window.localStorage.getItem('sonarly-table-layout') || 'null');
    expect(stored?.version).toBe(1);
    expect(stored?.views?.['resize-test']?.widths?.title).toBeGreaterThan(160);
    unmount();

    const second = render(<Harness />);
    const th = second.container.querySelector('th') as HTMLElement;
    expect(th.style.width).toBe(`${stored.views['resize-test'].widths.title}px`);
  });
});
