import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Router } from 'wouter';
import { LibraryView } from './LibraryView.js';
import { type LibraryViewColumn, type LibraryViewCardField } from './types.js';
import { COLUMN_CONFIG_STORAGE_KEY } from '../../hooks/useColumnConfig.js';

interface Item {
  id: string;
  title: string;
  artist: string;
  duration: string;
  starred?: boolean;
  rating?: number;
}

const items: Item[] = [
  { id: '1', title: 'Alpha', artist: 'Artist A', duration: '3:00', starred: true, rating: 3 },
  { id: '2', title: 'Beta', artist: 'Artist B', duration: '4:00' },
];

const columns: LibraryViewColumn<Item>[] = [
  { id: 'title', header: 'Title', render: (item) => item.title },
  { id: 'artist', header: 'Artist', render: (item) => item.artist },
  { id: 'duration', header: 'Duration', render: (item) => item.duration },
];

const cardFields: LibraryViewCardField<Item>[] = [
  { key: 'title', render: (item) => item.title },
  { key: 'artist', render: (item) => item.artist },
];

function renderView(props: Partial<React.ComponentProps<typeof LibraryView<Item>>> = {}) {
  return render(
    <Router>
      <LibraryView<Item>
        data={items}
        columns={columns}
        cardFields={cardFields}
        getId={(item) => item.id}
        getHref={(item) => `/items/${item.id}`}
        columnConfigKey="lv-test"
        {...props}
      />
    </Router>,
  );
}

function headerTexts(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('thead th')).map((th) => th.textContent ?? '');
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('LibraryView column configurator', () => {
  it('renders the natural column set with a gear affordance', () => {
    const { container } = renderView();

    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration']);
    expect(container.querySelector('table')?.className).toContain('min-w-[640px]');
    expect(screen.getByText('Title').className).toContain('truncate');
    expect(screen.getByRole('button', { name: 'Configure columns' })).toBeTruthy();
  });

  it('hides a column from the header and the rows via the modal toggle', () => {
    const { container } = renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));
    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration']);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist']);
    expect(screen.queryByText('3:00')).toBeNull();
    expect(screen.getByText('Artist A')).toBeTruthy();
  });

  it('shows a hidden column again when its toggle is clicked twice', () => {
    const { container } = renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration']);
  });

  it('reorders columns via the move buttons and the table follows', () => {
    const { container } = renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Duration up' }));
    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration']);

    fireEvent.click(screen.getByRole('button', { name: 'Move Duration up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(headerTexts(container)).toEqual(['#', 'Duration', 'Title', 'Artist']);
  });

  it('never hides the locked title column: toggle disabled, poisoned storage ignored', () => {
    renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    expect(screen.getByRole('checkbox', { name: 'Title column' })).toHaveProperty('disabled', true);

    window.localStorage.setItem(
      COLUMN_CONFIG_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        views: { 'lv-test': { order: ['title', 'artist', 'duration'], hidden: ['title'] } },
      }),
    );
    cleanup();
    const second = renderView();
    expect(headerTexts(second.container)).toEqual(['#', 'Title', 'Artist', 'Duration']);
  });

  it('leaves fixed row actions out of the configurable column list', () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));

    expect(screen.queryByRole('checkbox', { name: 'Row actions column' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move Row actions up' })).toBeNull();
  });

  it('persists the configuration across remounts (round-trip)', () => {
    const first = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Artist up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    first.unmount();

    const second = renderView();
    expect(headerTexts(second.container)).toEqual(['#', 'Artist', 'Title']);
  });

  it('keeps views with different keys isolated', () => {
    const first = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    first.unmount();

    const second = renderView({ columnConfigKey: 'lv-other' });
    expect(headerTexts(second.container)).toEqual(['#', 'Title', 'Artist', 'Duration']);
  });

  it('renders no configurator without a columnConfigKey', () => {
    const { container } = renderView({ columnConfigKey: undefined });
    expect(screen.queryByRole('button', { name: 'Configure columns' })).toBeNull();
    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration']);
  });

  it('offers favorite and rating as visible columns and keeps their controls interactive', () => {
    const onFavorite = vi.fn();
    const onRate = vi.fn();
    const { container } = renderView({
      onFavorite,
      onRate,
      getFavorite: (item) => item.starred,
      getRating: (item) => item.rating,
    });

    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration', 'Favorite', 'Rating']);
    expect(screen.getByText('Favorite').closest('th')?.className).toContain('lg:table-cell');
    expect(screen.getByText('Rating').closest('th')?.className).toContain('lg:table-cell');
    expect(container.querySelector('tbody tr td:nth-last-child(2)')?.className).toContain('lg:table-cell');
    expect(container.querySelector('tbody tr td:last-child')?.className).toContain('lg:table-cell');
    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    expect(screen.getByRole('checkbox', { name: 'Favorite column' })).toHaveProperty('disabled', false);
    expect(screen.getByRole('checkbox', { name: 'Rating column' })).toHaveProperty('disabled', false);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add favorite' }));
    expect(onFavorite).toHaveBeenCalledWith(items[1], true);

    fireEvent.click(screen.getAllByRole('button', { name: 'Rate 4 stars' })[0]);
    expect(onRate).toHaveBeenCalledWith(items[0], 4);
  });

  it('hides and reorders favorite and rating like data columns', () => {
    const { container } = renderView({
      onFavorite: vi.fn(),
      onRate: vi.fn(),
      getFavorite: (item) => item.starred,
      getRating: (item) => item.rating,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Favorite up' }));
    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration', 'Favorite', 'Rating']);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Favorite', 'Duration', 'Rating']);

    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Rating column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Favorite', 'Duration']);
    expect(screen.queryByRole('group', { name: 'Rating' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Configure columns' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Favorite column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration']);
    expect(screen.queryByRole('button', { name: 'Add favorite' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove favorite' })).toBeNull();
  });

  it('keeps fixed trailing favorite and rating controls when configuration is disabled', () => {
    const { container } = renderView({
      columnConfigKey: undefined,
      onFavorite: vi.fn(),
      onRate: vi.fn(),
      getFavorite: (item) => item.starred,
      getRating: (item) => item.rating,
    });

    expect(headerTexts(container)).toEqual(['#', 'Title', 'Artist', 'Duration', '', '']);
    expect(screen.getByRole('button', { name: 'Add favorite' })).toBeTruthy();
    expect(screen.getAllByRole('group', { name: 'Rating' })).toHaveLength(items.length);
  });
});
