import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Router, useLocation, useSearch } from 'wouter';
import { SearchBox } from './SearchBox.js';
import * as apiModule from '../../lib/api.js';

function LocationProbe() {
  const [path] = useLocation();
  const search = useSearch();
  return (
    <>
      <div data-testid="path">{path}</div>
      <div data-testid="search">{search}</div>
    </>
  );
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function renderSearchBox() {
  return render(
    <QueryClientProvider client={queryClient}>
      <Router>
        <SearchBox />
        <LocationProbe />
      </Router>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('renders at most 5 items per category and a More link when more exist', async () => {
  vi.spyOn(apiModule, 'api').mockResolvedValue({
    songs: Array.from({ length: 6 }, (_, i) => ({
      id: `song-${i}`,
      title: `Song ${i}`,
      filePath: `/song${i}.mp3`,
      mtime: 0,
      checksum: '',
    })),
    albums: [],
    artists: [],
    playlists: [],
  });

  renderSearchBox();
  const input = screen.getByLabelText('Search');
  fireEvent.change(input, { target: { value: 'test' } });
  fireEvent.focus(input);

  await waitFor(() => {
    expect(screen.getByText('Song 0')).toBeTruthy();
  });

  expect(screen.queryAllByText(/Song \d/).length).toBe(5);
  expect(screen.getByText('More songs')).toBeTruthy();
});

it('navigates to full results on Enter with no highlighted suggestion', async () => {
  vi.spyOn(apiModule, 'api').mockResolvedValue({ songs: [], albums: [], artists: [], playlists: [] });

  renderSearchBox();
  const input = screen.getByLabelText('Search');
  fireEvent.change(input, { target: { value: 'velvet' } });
  fireEvent.keyDown(input, { key: 'Enter' });

  expect(screen.getByTestId('path').textContent).toBe('/search');
  const params = new URLSearchParams(screen.getByTestId('search').textContent ?? '');
  expect(params.get('q')).toBe('velvet');
  expect(params.get('type')).toBe('songs');
});

it('links the combobox input to its listbox and uses aria-activedescendant without tabbable options', async () => {
  vi.spyOn(apiModule, 'api').mockResolvedValue({
    songs: [{ id: 'song-1', title: 'Song 1', filePath: '/song1.mp3', mtime: 0, checksum: '' }],
    albums: [],
    artists: [],
    playlists: [],
  });

  renderSearchBox();
  const input = screen.getByLabelText('Search') as HTMLInputElement;

  fireEvent.change(input, { target: { value: 'unique-f27d' } });
  fireEvent.focusIn(input);

  const listbox = await screen.findByRole('listbox');
  await waitFor(() => expect(input.getAttribute('aria-expanded')).toBe('true'));
  expect(input.getAttribute('aria-controls')).toBe(listbox.id);

  fireEvent.keyDown(input, { key: 'ArrowDown' });
  await waitFor(() => {
    const activeId = input.getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    const activeOpt = document.getElementById(activeId!);
    expect(activeOpt?.getAttribute('role')).toBe('option');
    expect(Number(activeOpt?.getAttribute('tabindex') ?? '-1')).toBeLessThanOrEqual(0);
  });
});

it('keeps Escape scoped to the combobox popup and preserves input focus', async () => {
  vi.spyOn(apiModule, 'api').mockResolvedValue({
    songs: [{ id: 'song-1', title: 'Song 1', filePath: '/song1.mp3', mtime: 0, checksum: '' }],
    albums: [],
    artists: [],
    playlists: [],
  });
  renderSearchBox();
  const input = screen.getByLabelText('Search') as HTMLInputElement;

  input.focus();
  fireEvent.change(input, { target: { value: 'abc' } });
  await screen.findByRole('listbox');

  // Escape elsewhere in the app does not touch the open combobox.
  const other = document.createElement('button');
  document.body.appendChild(other);
  fireEvent.keyDown(other, { key: 'Escape', bubbles: true });
  expect(document.activeElement).toBe(input);
  expect(screen.getByRole('listbox')).toBeTruthy();
  other.remove();

  // Escape on the combobox closes only its popup, focus stays in input.
  input.focus();
  fireEvent.keyDown(input, { key: 'Escape', bubbles: true });
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  expect(document.activeElement).toBe(input);
});
