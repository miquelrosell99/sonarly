import { useEffect, useMemo, useState } from 'react';
import { Dialog } from '../../../components/ui/kit/Dialog.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Checkbox } from '../../../components/ui/kit/Checkbox.js';
import { EmptyState } from '../../../components/ui/kit/EmptyState.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { usePlaylists } from '../../../hooks/usePlaylists.js';
import { useAddSongsToPlaylist } from '../../../hooks/useAddSongsToPlaylist.js';
import { useCreatePlaylistModal } from '../../../hooks/useCreatePlaylistModal.js';
import { useDelayedVisible } from '../../../hooks/useDelayedVisible.js';
import { useAddToPlaylistStore } from '../../../stores/addToPlaylistStore.js';

/**
 * The global "Add to playlist" picker: one modal, opened from any context
 * menu via the addToPlaylist store. Multi-select — the picked playlists each
 * get the union-append POST. Smart playlists are excluded (the server
 * rejects manual membership edits for them).
 */
export function AddToPlaylistModal() {
  const target = useAddToPlaylistStore((s) => s.target);
  const close = useAddToPlaylistStore((s) => s.close);
  const addSongs = useAddSongsToPlaylist();
  const { data: playlists, isLoading, isError } = usePlaylists({ enabled: target !== null });
  const { open: openCreatePlaylist } = useCreatePlaylistModal();
  const showLoading = useDelayedVisible(isLoading, 300);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Fresh pick per open; the previous selection must not leak into the
  // next "Add to playlist".
  useEffect(() => {
    if (target) {
      setSelected(new Set());
      setFilter('');
    }
  }, [target]);

  const staticPlaylists = useMemo(
    () => (playlists ?? []).filter((playlist) => !playlist.isSmart),
    [playlists],
  );
  const visible = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return staticPlaylists;
    return staticPlaylists.filter((playlist) => playlist.name.toLowerCase().includes(query));
  }, [staticPlaylists, filter]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleAdd = async () => {
    if (!target || selected.size === 0) return;
    const chosen = staticPlaylists.filter((playlist) => selected.has(playlist.id));
    setSubmitting(true);
    try {
      const ok = await addSongs(chosen, target.songs.map((song) => song.id));
      if (ok) close();
    } finally {
      setSubmitting(false);
    }
  };

  const addLabel =
    selected.size === 0
      ? 'Add to playlist'
      : selected.size === 1
        ? 'Add to 1 playlist'
        : `Add to ${selected.size} playlists`;

  return (
    <Dialog   title="Add to playlist" className="max-w-md" isOpen={target !== null} onOpenChange={(nextOpen) => { if (!nextOpen) { (close)(); } }} >
      {target && (
        <div className="space-y-4">
          <p className="text-sm text-on-surface-variant">
            Adding <span className="font-medium text-on-surface">{target.label}</span> to:
          </p>

          {staticPlaylists.length > 5 && (
            <Input
              type="search"
              variant="boxed"
              aria-label="Filter playlists"
              placeholder="Filter playlists…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}

          {isLoading ? (
            showLoading ? (
              <p className="py-6 text-center text-sm text-on-surface-variant">Loading playlists…</p>
            ) : (
              <div className="py-6" aria-hidden="true" />
            )
          ) : isError ? (
            <p className="py-6 text-center text-sm text-error" role="alert">
              Could not load playlists.
            </p>
          ) : staticPlaylists.length === 0 ? (
            <EmptyState
              icon="playlist-music"
              title="No playlists yet"
              description="Create a playlist to start collecting songs."
              actionLabel="Create playlist"
              onAction={openCreatePlaylist}
            />
          ) : visible.length === 0 ? (
            <p className="py-6 text-center text-sm text-on-surface-variant">No playlists match "{filter.trim()}".</p>
          ) : (
            <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
              {visible.map((playlist) => (
                <Checkbox
                  key={playlist.id}
                  id={`add-to-playlist-${playlist.id}`}
                  className="rounded-item hover:bg-surface-container-high"
                  label={playlist.name}
                  description={
                    playlist.songCount > 0
                      ? `${playlist.songCount} track${playlist.songCount === 1 ? '' : 's'}`
                      : undefined
                  }
                  isSelected={selected.has(playlist.id)}
                  onChange={() => toggle(playlist.id)}
                  isDisabled={submitting}
                />
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onPress={close} isDisabled={submitting}>
              Cancel
            </Button>
            <Button onPress={() => void handleAdd()} isDisabled={selected.size === 0} isPending={submitting}>
              {addLabel}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
