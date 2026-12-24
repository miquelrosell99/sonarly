import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/kit/Badge';
import { Button } from '@/components/ui/kit/Button';
import { Modal } from '@/components/ui/kit/Modal';
import { Select } from '@/components/ui/kit/Select';
import { TextAreaField, TextField } from '@/components/ui/kit/TextField';
import { useToast } from '@/components/ui/kit/Toast';
import { formatTrackCount } from '@/features/library/domain/format';
import { type Track } from '@/features/library/domain/types';
import { useAddTracksToPlaylist, useCreatePlaylist, usePlaylists, useRemovePlaylistEntry } from '@/features/playlists/api/playlistQueries';

type LibraryDialogsValue = {
  openCreatePlaylist: (initialTrackIds?: string[]) => void;
  openAddToPlaylist: (tracks: readonly Track[]) => void;
};

const PlaylistDialogsContext = createContext<LibraryDialogsValue | null>(null);

import './PlaylistDialogs.css';

export function PlaylistDialogsProvider({ children }: { children: ReactNode }) {
  const [createIds, setCreateIds] = useState<string[] | null>(null);
  const [addTracks, setAddTracks] = useState<Track[] | null>(null);

  const openCreatePlaylist = (initialTrackIds: string[] = []) => {
    setAddTracks(null);
    setCreateIds(initialTrackIds);
  };
  const openAddToPlaylist = (tracks: readonly Track[]) => {
    setCreateIds(null);
    setAddTracks([...tracks]);
  };

  return (
    <PlaylistDialogsContext.Provider value={{ openCreatePlaylist, openAddToPlaylist }}>
      {children}
      <CreatePlaylistDialog
        isOpen={createIds !== null}
        trackIds={createIds ?? []}
        onClose={() => setCreateIds(null)}
      />
      <AddToPlaylistDialog
        isOpen={addTracks !== null}
        tracks={addTracks ?? []}
        onClose={() => setAddTracks(null)}
        onSwitchToCreate={(trackIds) => openCreatePlaylist(trackIds)}
      />
    </PlaylistDialogsContext.Provider>
  );
}

export function usePlaylistDialogs(): LibraryDialogsValue {
  const ctx = useContext(PlaylistDialogsContext);
  if (!ctx) throw new Error('usePlaylistDialogs must be used inside PlaylistDialogsProvider');
  return ctx;
}

function CreatePlaylistDialog({ isOpen, trackIds, onClose }: { isOpen: boolean; trackIds: string[]; onClose: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const nameRef = useRef<HTMLInputElement>(null);
  const createMutation = useCreatePlaylist();
  const navigate = useNavigate();
  const { pushToast } = useToast();

  useEffect(() => {
    if (isOpen) {
      setName('');
      setDescription('');
      setError(undefined);
    }
  }, [isOpen]);

  const submit = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError('Enter a playlist name of at least 2 characters');
      nameRef.current?.focus();
      return;
    }
    setError(undefined);
    try {
      const created = await createMutation.mutateAsync({ name: trimmed, description, trackIds });
      onClose();
      navigate(`/playlists/${created.id}`);
      pushToast({ title: `Created “${created.name}”` });
    } catch {
      pushToast({ tone: 'error', title: 'Could not create playlist', description: 'Try again in a moment.' });
    }
  };

  const isBusy = createMutation.isPending;

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => { if (!open && !isBusy) onClose(); }}
      isDismissable={!isBusy}
      title="Create playlist"
      footer={(
        <>
          <Button variant="outline" isDisabled={isBusy} onPress={onClose}>Cancel</Button>
          <Button variant="primary" isLoading={isBusy} onPress={() => void submit()}>Create playlist</Button>
        </>
      )}
    >
      <TextField
        label="Playlist name"
        value={name}
        onChange={(v) => { setName(v); if (error) setError(undefined); }}
        placeholder="Late night jazz"
        errorMessage={error}
        inputRef={nameRef}
        isRequired
        autoFocus={false}
        onSubmit={() => { if (!isBusy) void submit(); }}
      />
      <TextAreaField
        label="Description (optional)"
        value={description}
        onChange={setDescription}
        placeholder="What belongs on this list?"
        rows={3}
      />
      {trackIds.length > 0 ? (
        <p className="dialog-note">Adds {formatTrackCount(trackIds.length)} from your selection</p>
      ) : null}
    </Modal>
  );
}

function AddToPlaylistDialog({
  isOpen, tracks, onClose, onSwitchToCreate,
}: {
  isOpen: boolean;
  tracks: readonly Track[];
  onClose: () => void;
  onSwitchToCreate: (trackIds: string[]) => void;
}) {
  const { data: playlists = [] } = usePlaylists();
  const [playlistId, setPlaylistId] = useState('');
  const addMutation = useAddTracksToPlaylist();
  const removeMutation = useRemovePlaylistEntry();
  const { pushToast } = useToast();

  useEffect(() => {
    if (isOpen && playlists.length > 0) {
      setPlaylistId((current) => current || playlists[0]?.id || '');
    }
  }, [isOpen, playlists]);

  const selectedPlaylist = playlists.find((p) => p.id === playlistId);
  const preview = tracks.slice(0, 4);

  const submit = async () => {
    if (!selectedPlaylist || tracks.length === 0) return;
    try {
      const added = await addMutation.mutateAsync({ playlistId: selectedPlaylist.id, tracks });
      onClose();
      pushToast({
        title: `Added ${formatTrackCount(tracks.length)} to ${selectedPlaylist.name}`,
        actionLabel: 'Undo',
        onAction: () => {
          void (async () => {
            for (const entry of added) {
              await removeMutation.mutateAsync({ playlistId: selectedPlaylist.id, entryId: entry.entryId });
            }
          })();
        },
      });
    } catch {
      pushToast({ tone: 'error', title: 'Could not add tracks', description: 'Check your connection and try again.' });
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => { if (!open && !addMutation.isPending) onClose(); }}
      isDismissable={!addMutation.isPending}
      title="Add to playlist"
      footer={(
        <>
          <Button variant="outline" isDisabled={addMutation.isPending} onPress={onClose}>Cancel</Button>
          <Button variant="primary" isLoading={addMutation.isPending} isDisabled={!selectedPlaylist} onPress={() => void submit()}>
            Add to playlist
          </Button>
        </>
      )}
    >
      <div className="add-playlist-summary">
        <p className="add-playlist-summary__title">
          {tracks.length === 1 ? tracks[0]?.title : formatTrackCount(tracks.length)}
        </p>
        {tracks.length === 1 && tracks[0] ? <p className="dialog-note">{tracks[0].artistName}</p> : null}
        {tracks.length > 1 ? (
          <div className="add-playlist-preview">
            {preview.map((t) => <Badge key={t.id} tone="neutral">{t.title}</Badge>)}
            {tracks.length > preview.length ? <Badge tone="accent">+{tracks.length - preview.length} more</Badge> : null}
          </div>
        ) : null}
      </div>
      {playlists.length === 0 ? (
        <p className="dialog-note">You have no playlists yet. Create one to start collecting tracks.</p>
      ) : (
        <Select
          label="Playlist"
          value={playlistId}
          onChange={setPlaylistId}
          options={playlists.map((p) => ({ id: p.id, label: `${p.name} (${p.entries.length})` }))}
        />
      )}
      <Button
        variant="ghost"
        size="sm"
        onPress={() => onSwitchToCreate(tracks.map((t) => t.id))}
      >
        Create a new playlist with {tracks.length === 1 ? 'this track' : 'these tracks'}
      </Button>
    </Modal>
  );
}
