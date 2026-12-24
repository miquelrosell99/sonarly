import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Autocomplete, OptionList, type CollectionItem } from '@/components/ui/kit/Collection';
import { Modal } from '@/components/ui/kit/Modal';
import { SearchInput } from '@/components/ui/kit/SearchInput';
import { normalizeSearch } from '@/features/library/domain/format';
import { useCatalog } from '@/features/library/api/catalogQueries';
import { usePlayerStore } from '@/stores/playerStore';
import { useAppearance } from '@/lib/appearanceContext';

type CommandAction =
  | { kind: 'navigate'; href: string }
  | { kind: 'play-shuffle' }
  | { kind: 'theme-dark' }
  | { kind: 'open-queue' };

type PaletteRow = { item: CollectionItem; action: CommandAction };

export function CommandPalette({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  const [query, setQuery] = useState('');
  const { data: catalog } = useCatalog();
  const navigate = useNavigate();
  const playTracks = usePlayerStore((s) => s.playTracks);
  const setQueueOpen = usePlayerStore((s) => s.setQueueOpen);
  const { setMode } = useAppearance();

  useEffect(() => {
    if (isOpen) setQuery('');
  }, [isOpen]);

  const rows = useMemo<PaletteRow[]>(() => {
    const commands: PaletteRow[] = [
      { item: { id: 'cmd-shuffle', label: 'Shuffle library', description: 'Command · Play a random mix' }, action: { kind: 'play-shuffle' } },
      { item: { id: 'cmd-theme-dark', label: 'Switch to dark theme', description: 'Command · Appearance' }, action: { kind: 'theme-dark' } },
      { item: { id: 'cmd-queue', label: 'Open play queue', description: 'Command · Playback' }, action: { kind: 'open-queue' } },
      { item: { id: 'nav-playlists', label: 'Go to Playlists', description: 'Destination' }, action: { kind: 'navigate', href: '/playlists' } },
      { item: { id: 'nav-settings', label: 'Go to Settings', description: 'Destination' }, action: { kind: 'navigate', href: '/settings/appearance' } },
    ];
    if (!catalog) return commands;
    const albumRows: PaletteRow[] = catalog.albums.slice(0, 6).map((album) => ({
      item: { id: `album:${album.id}`, label: album.title, description: `Album · ${album.artistName} · ${album.year}` },
      action: { kind: 'navigate', href: `/albums/${album.id}` },
    }));
    const artistRows: PaletteRow[] = catalog.artists.slice(0, 4).map((artist) => ({
      item: { id: `artist:${artist.id}`, label: artist.name, description: `Artist · ${artist.genre}` },
      action: { kind: 'navigate', href: `/artists/${artist.id}` },
    }));
    const trackRows: PaletteRow[] = catalog.tracks.slice(0, 8).map((track) => ({
      item: { id: `track:${track.id}`, label: track.title, description: `Track · ${track.artistName}` },
      action: { kind: 'navigate', href: `/albums/${track.albumId}` },
    }));
    return [...commands, ...albumRows, ...artistRows, ...trackRows];
  }, [catalog]);

  const itemMap = useMemo(() => new Map(rows.map((r) => [r.item.id, r])), [rows]);

  const handleAction = (id: string) => {
    const row = itemMap.get(id);
    if (!row) return;
    const action = row.action;
    onOpenChange(false);
    if (action.kind === 'navigate') navigate(action.href);
    else if (action.kind === 'play-shuffle' && catalog) {
      const shuffled = [...catalog.tracks].sort(() => Math.random() - 0.5);
      playTracks(shuffled, 0);
    } else if (action.kind === 'theme-dark') {
      setMode('dark');
    } else if (action.kind === 'open-queue') {
      setQueueOpen(true);
    }
  };

  const filter = (textValue: string) => {
    const q = normalizeSearch(query.trim());
    if (!q) return true;
    return normalizeSearch(textValue).includes(q);
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Search and commands"
      size="lg"
      motionStyle="fade"
      className="command-modal"
    >
      <Autocomplete filter={filter}>
        <div className="command-palette">
          <SearchInput
            label="Search library and commands"
            value={query}
            onChange={setQuery}
            placeholder="Search tracks, albums, artists, or commands…"
            name="command-query"
            autoFocus={typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches}
          />
          <OptionList
            label="Search results and commands"
            items={rows.map((r) => r.item)}
            onAction={handleAction}
            emptyMessage={query ? `No results for “${query}”` : 'No commands available'}
          />
          <p className="command-palette__hint">Use ↑ and ↓ to move, Enter to select, Esc to close</p>
        </div>
      </Autocomplete>
    </Modal>
  );
}

import './CommandPalette.css';
