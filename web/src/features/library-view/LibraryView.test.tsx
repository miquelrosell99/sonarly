import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { Router, Link, useLocation } from 'wouter';
import { LibraryView } from './LibraryView.js';
import { type LibraryViewColumn, type LibraryViewCardField } from './types.js';

interface Item {
  id: string;
  title: string;
  artist: string;
}

const items: Item[] = [
  { id: '1', title: 'Alpha', artist: 'Artist A' },
  { id: '2', title: 'Beta', artist: 'Artist B' },
  { id: '3', title: 'Gamma', artist: 'Artist C' },
  { id: '4', title: 'Delta', artist: 'Artist D' },
];

const columns: LibraryViewColumn<Item>[] = [
  { id: 'title', header: 'Title', render: (item) => item.title },
  { id: 'artist', header: 'Artist', render: (item) => item.artist },
];

const cardFields: LibraryViewCardField<Item>[] = [
  { key: 'title', render: (item) => item.title },
  { key: 'artist', render: (item) => item.artist },
];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function LocationDisplay() {
  const [location] = useLocation();
  return <div data-testid="location">{location}</div>;
}

function renderView(props: Partial<React.ComponentProps<typeof LibraryView<Item>>> = {}) {
  return render(
    <Router>
      <LocationDisplay />
      <LibraryView<Item>
        title="Test Library"
        data={items}
        columns={columns}
        cardFields={cardFields}
        getId={(item) => item.id}
        getHref={(item) => `/items/${item.id}`}
        {...props}
      />
    </Router>,
  );
}

function getRowByText(text: string): HTMLElement {
  const cell = screen.getByText(text);
  return cell.closest('tr') as HTMLElement;
}

describe('LibraryView', () => {
  it('renders an empty state when data is empty', () => {
    const { container } = renderView({ data: [], emptyMessage: 'Nothing to see here' });
    expect(screen.getByText('Nothing to see here')).toBeTruthy();
    expect(container.querySelector('table')).toBeFalsy();
  });

  it('renders list view by default and toggles to grid view', () => {
    const { container } = renderView();

    expect(container.querySelector('table')).toBeTruthy();
    expect(container.querySelector('.library-view-grid')).toBeFalsy();
    expect(screen.getByText('Alpha')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /grid view/i })[0]);

    expect(container.querySelector('table')).toBeFalsy();
    expect(container.querySelector('.library-view-grid')).toBeTruthy();
    expect(screen.getByText('Beta')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /list view/i })[0]);

    expect(container.querySelector('table')).toBeTruthy();
    expect(container.querySelector('.library-view-grid')).toBeFalsy();
  });

  it('calls onPlay when the row play button is clicked', () => {
    const onPlay = vi.fn();
    renderView({ onPlay });

    const playButton = screen.getAllByRole('button', { name: /play/i })[0];
    fireEvent.click(playButton);
    expect(onPlay).toHaveBeenCalledWith(items[0]);
  });

  it('calls onPlay when the grid card play button is clicked without navigating', () => {
    const onPlay = vi.fn();
    const { container } = renderView({ onPlay });

    fireEvent.click(screen.getAllByRole('button', { name: /grid view/i })[0]);
    const playButton = screen.getAllByRole('button', { name: /play/i })[0];
    fireEvent.click(playButton);
    expect(onPlay).toHaveBeenCalledWith(items[0]);
    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(container.querySelector('.grid')).toBeTruthy();
  });

  it('selects a row on click and deselects others', () => {
    renderView({ onPlaySelection: vi.fn() });
    const alphaRow = getRowByText('Alpha');
    const betaRow = getRowByText('Beta');

    fireEvent.click(alphaRow);
    expect(alphaRow.getAttribute('aria-selected')).toBe('true');
    expect(betaRow.getAttribute('aria-selected')).toBe('false');

    fireEvent.click(betaRow);
    expect(alphaRow.getAttribute('aria-selected')).toBe('false');
    expect(betaRow.getAttribute('aria-selected')).toBe('true');
  });

  it('does not select when clicking the title link, allowing navigation', () => {
    const linkedColumns: LibraryViewColumn<Item>[] = [
      { id: 'title', header: 'Title', render: (item) => <Link href={`/items/${item.id}`}>{item.title}</Link> },
      { id: 'artist', header: 'Artist', render: (item) => item.artist },
    ];
    renderView({ columns: linkedColumns, onPlaySelection: vi.fn() });
    const alphaTitle = screen.getByText('Alpha');
    const alphaRow = alphaTitle.closest('tr') as HTMLElement;

    fireEvent.click(alphaTitle);
    expect(alphaRow.getAttribute('aria-selected')).toBe('false');
  });

  it('toggles row selection with ctrl+click', () => {
    renderView({ onPlaySelection: vi.fn() });
    const alphaRow = getRowByText('Alpha');
    const betaRow = getRowByText('Beta');

    fireEvent.click(alphaRow);
    fireEvent.click(betaRow, { ctrlKey: true });

    expect(alphaRow.getAttribute('aria-selected')).toBe('true');
    expect(betaRow.getAttribute('aria-selected')).toBe('true');

    fireEvent.click(alphaRow, { ctrlKey: true });
    expect(alphaRow.getAttribute('aria-selected')).toBe('false');
    expect(betaRow.getAttribute('aria-selected')).toBe('true');
  });

  it('selects a contiguous range with shift+click', () => {
    renderView({ onPlaySelection: vi.fn() });
    const alphaRow = getRowByText('Alpha');
    const gammaRow = getRowByText('Gamma');
    const deltaRow = getRowByText('Delta');

    fireEvent.click(alphaRow);
    fireEvent.click(deltaRow, { shiftKey: true });

    expect(alphaRow.getAttribute('aria-selected')).toBe('true');
    expect(getRowByText('Beta').getAttribute('aria-selected')).toBe('true');
    expect(gammaRow.getAttribute('aria-selected')).toBe('true');
    expect(deltaRow.getAttribute('aria-selected')).toBe('true');
  });

  it('calls onPlaySelection with selected items on double-click', () => {
    const onPlaySelection = vi.fn();
    renderView({ onPlaySelection });
    const alphaRow = getRowByText('Alpha');
    const betaRow = getRowByText('Beta');

    fireEvent.click(alphaRow);
    fireEvent.click(betaRow, { ctrlKey: true });
    fireEvent.doubleClick(alphaRow);

    expect(onPlaySelection).toHaveBeenCalledWith([items[0], items[1]], 0);
  });

  it('calls onPlaySelection with the activated item alone when nothing is selected', () => {
    const onPlaySelection = vi.fn();
    renderView({ onPlaySelection });
    const betaRow = getRowByText('Beta');

    fireEvent.doubleClick(betaRow);
    expect(onPlaySelection).toHaveBeenCalledWith([items[1]], 0);
  });

  it('calls onPlaySelection when Enter is pressed on a focused row', () => {
    const onPlaySelection = vi.fn();
    renderView({ onPlaySelection });
    const alphaRow = getRowByText('Alpha');

    fireEvent.click(alphaRow);
    fireEvent.keyDown(alphaRow, { key: 'Enter', code: 'Enter' });

    expect(onPlaySelection).toHaveBeenCalledWith([items[0]], 0);
  });

  it('clears selection on Escape', () => {
    renderView({ onPlaySelection: vi.fn() });
    const alphaRow = getRowByText('Alpha');
    const container = screen.getByRole('grid');

    fireEvent.click(alphaRow);
    expect(alphaRow.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(container, { key: 'Escape', code: 'Escape' });
    expect(alphaRow.getAttribute('aria-selected')).toBe('false');
  });

  it('does not select rows when onPlaySelection is absent (F23/F28 dead affordance)', () => {
    renderView();
    const alphaRow = getRowByText('Alpha');

    fireEvent.click(alphaRow);
    expect(alphaRow.getAttribute('aria-selected')).toBeNull();

    fireEvent.click(alphaRow, { ctrlKey: true });
    expect(alphaRow.getAttribute('aria-selected')).toBeNull();
  });

  it('highlights the title cell of the currently playing item', () => {
    renderView({ playingId: '2' });
    const betaTitle = screen.getByText('Beta');
    expect(betaTitle.className).toContain('text-primary');

    const alphaTitle = screen.getByText('Alpha');
    expect(alphaTitle.className).not.toContain('text-primary');
  });

  it('calls onShufflePlay with the full data array when the row play button is held', () => {
    const onPlay = vi.fn();
    const onShufflePlay = vi.fn();
    renderView({ onPlay, onShufflePlay });

    const playButton = screen.getAllByRole('button', { name: /Play \(hold to shuffle\)/, hidden: true })[0];
    fireEvent.pointerDown(playButton);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.pointerUp(playButton);

    expect(onShufflePlay).toHaveBeenCalledTimes(1);
    expect(onShufflePlay).toHaveBeenCalledWith(items);
  });

  it('calls onShufflePlay with the full data array when the grid card play button is held', () => {
    const onPlay = vi.fn();
    const onShufflePlay = vi.fn();
    renderView({ onPlay, onShufflePlay });

    fireEvent.click(screen.getAllByRole('button', { name: /grid view/i })[0]);
    const playButton = screen.getAllByRole('button', { name: /Play \(hold to shuffle\)/, hidden: true })[0];
    fireEvent.pointerDown(playButton);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.pointerUp(playButton);

    expect(onShufflePlay).toHaveBeenCalledTimes(1);
    expect(onShufflePlay).toHaveBeenCalledWith(items);
  });

  it('does not trigger onShufflePlay on row play buttons when disableRowShuffle is set', () => {
    const onPlay = vi.fn();
    const onShufflePlay = vi.fn();
    renderView({ onPlay, onShufflePlay, disableRowShuffle: true });

    const playButton = screen.getAllByRole('button', { name: /Play$/i })[0];
    fireEvent.pointerDown(playButton);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.pointerUp(playButton);

    expect(onShufflePlay).not.toHaveBeenCalled();
  });

  it('does not trigger onShufflePlay on grid card play buttons when disableRowShuffle is set', () => {
    const onPlay = vi.fn();
    const onShufflePlay = vi.fn();
    renderView({ onPlay, onShufflePlay, disableRowShuffle: true });

    fireEvent.click(screen.getAllByRole('button', { name: /grid view/i })[0]);
    const playButton = screen.getAllByRole('button', { name: /Play$/i })[0];
    fireEvent.pointerDown(playButton);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.pointerUp(playButton);

    expect(onShufflePlay).not.toHaveBeenCalled();
  });

  it('renders drag handles when sortable is enabled', () => {
    renderView({ sortable: true, onReorder: vi.fn() });
    const dragHandles = screen.getAllByRole('button', { name: /drag to reorder/i });
    expect(dragHandles).toHaveLength(items.length);
    // WCAG 2.5.8: desktop interactive targets are at least 24x24 (audit F27a).
    expect(dragHandles[0].className).toContain('h-6');
    expect(dragHandles[0].className).toContain('w-6');
  });

  it('does not render drag handles when sortable is disabled', () => {
    renderView();
    const dragHandles = screen.queryAllByRole('button', { name: /drag to reorder/i });
    expect(dragHandles).toHaveLength(0);
  });

  it('still renders row play buttons when sortable is enabled', () => {
    const onPlay = vi.fn();
    renderView({ sortable: true, onReorder: vi.fn(), onPlay });
    const playButtons = screen.getAllByRole('button', { name: /play/i });
    expect(playButtons.length).toBeGreaterThanOrEqual(items.length);
    fireEvent.click(playButtons[0]);
    expect(onPlay).toHaveBeenCalledWith(items[0]);
  });

  it('renders group headers in list view when groupBy is provided', () => {
    renderView({
      groupBy: (item) => (item.id === '1' || item.id === '2' ? 'A' : 'B'),
      renderGroupHeader: (key) => `Group ${key}`,
    });
    expect(screen.getByText('Group A')).toBeTruthy();
    expect(screen.getByText('Group B')).toBeTruthy();
    expect(screen.getByText('Alpha').closest('tr')?.previousElementSibling?.textContent).toBe('Group A');
    expect(screen.getByText('Gamma').closest('tr')?.previousElementSibling?.textContent).toBe('Group B');
  });

  it('renders a layout skeleton while loading instead of a Loading... spinner', () => {
    renderView({ isLoading: true });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(document.querySelector('[role="status"]')).toBeTruthy();
    expect(screen.queryByText('Loading...')).toBeNull();
  });

  it('uses custom index labels when getIndexLabel is provided', () => {
    renderView({
      onPlay: vi.fn(),
      getIndexLabel: (item) => (item.id === '2' ? 5 : undefined),
    });
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('1');
    expect(rows[2].textContent).toContain('5');
    expect(rows[3].textContent).toContain('3');
  });
});

describe('LibraryView view-mode persistence (audit F28)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists the toggle per page key across remounts', () => {
    const first = renderView({ viewModeKey: 'tracks' });
    fireEvent.click(screen.getAllByRole('button', { name: /grid view/i })[0]);
    expect(first.container.querySelector('.library-view-grid')).toBeTruthy();
    expect(window.localStorage.getItem('sonarly-view-mode')).toBe('{"tracks":"grid"}');
    first.unmount();

    const second = renderView({ viewModeKey: 'tracks' });
    expect(second.container.querySelector('.library-view-grid')).toBeTruthy();
    expect(second.container.querySelector('table')).toBeFalsy();
  });

  it('keeps page keys independent', () => {
    window.localStorage.setItem('sonarly-view-mode', JSON.stringify({ albums: 'grid' }));

    const tracks = renderView({ viewModeKey: 'tracks' });
    expect(tracks.container.querySelector('table')).toBeTruthy();

    const albums = renderView({ viewModeKey: 'albums' });
    expect(albums.container.querySelector('.library-view-grid')).toBeTruthy();
  });

  it('falls back to the default when the stored mode is not renderable here', () => {
    window.localStorage.setItem('sonarly-view-mode', JSON.stringify({ queue: 'grid' }));

    const { container } = renderView({ viewModeKey: 'queue', availableViews: ['list'], defaultView: 'list' });
    expect(container.querySelector('table')).toBeTruthy();
  });

  it('falls back to the default when the stored value is malformed', () => {
    window.localStorage.setItem('sonarly-view-mode', '{not json');

    const { container } = renderView({ viewModeKey: 'tracks' });
    expect(container.querySelector('table')).toBeTruthy();
  });

  it('stays ephemeral when no page key is passed', () => {
    const { container } = renderView();
    fireEvent.click(screen.getAllByRole('button', { name: /grid view/i })[0]);
    expect(container.querySelector('.library-view-grid')).toBeTruthy();
    expect(window.localStorage.getItem('sonarly-view-mode')).toBeNull();
  });
});
