import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { PlaylistResolveMode, SmartPlaylistRules } from '../../../types';
import { api } from '../../../lib/api.js';
import { Dialog } from '../../../components/ui/kit/Dialog.js';
import { ConfirmationModal } from '../../../components/ui/kit/ConfirmationModal.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { Textarea } from '../../../components/ui/kit/Textarea.js';
import { cn } from '../../../lib/cn.js';

import { SmartPlaylistBlockEditor } from './SmartPlaylistBlockEditor.js';
import { usePlaylist } from '../../../hooks/usePlaylist.js';

interface CreatePlaylistModalProps {
  open: boolean;
  onClose: () => void;
  editingPlaylistId?: string | null;
}

const DEFAULT_RULES: SmartPlaylistRules = {
  rules: { all: [{ field: 'title', operator: 'contains', value: '' }] },
  sort: [{ field: 'title', direction: 'asc' }],
};

export function CreatePlaylistModal({ open, onClose, editingPlaylistId }: CreatePlaylistModalProps) {
  const queryClient = useQueryClient();
  const isEditing = !!editingPlaylistId;
  const { data: playlist, isLoading: loadingPlaylist, error: playlistError } = usePlaylist(editingPlaylistId ?? undefined);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isSmart, setIsSmart] = useState(false);
  const [resolveMode, setResolveMode] = useState<PlaylistResolveMode>('tracks');
  const [rules, setRules] = useState<SmartPlaylistRules>(DEFAULT_RULES);
  const [pendingMode, setPendingMode] = useState<'standard' | 'smart' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(open);
  const wasEditingRef = useRef(isEditing);

  useEffect(() => {
    if (open && (!wasOpenRef.current || wasEditingRef.current !== isEditing)) {
      if (isEditing && playlist) {
        setName(playlist.name);
        setDescription(playlist.description ?? '');
        setIsSmart(playlist.isSmart ?? false);
        setResolveMode(playlist.resolveMode ?? 'tracks');
        setRules(playlist.rules ?? DEFAULT_RULES);
      } else if (!isEditing) {
        setName('');
        setDescription('');
        setIsSmart(false);
        setResolveMode('tracks');
        setRules(DEFAULT_RULES);
      }
      setError(null);
      setPendingMode(null);
    }
    wasOpenRef.current = open;
    wasEditingRef.current = isEditing;
  }, [open, isEditing, playlist]);

  const requestModeSwitch = (target: 'standard' | 'smart') => {
    if (target === 'smart' ? isSmart : !isSmart) return;
    setPendingMode(target);
  };

  const confirmModeSwitch = () => {
    if (pendingMode === 'smart') {
      setIsSmart(true);
    } else if (pendingMode === 'standard') {
      setIsSmart(false);
      setRules(DEFAULT_RULES);
    }
    setPendingMode(null);
  };

  const save = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = {
        name: name.trim(),
        description: description.trim(),
        isSmart,
      };
      if (isSmart) {
        body.rules = rules;
        body.resolveMode = resolveMode;
      }

      if (isEditing) {
        return api(`/playlists/${editingPlaylistId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
      }

      return api('/playlists', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      if (isEditing && editingPlaylistId) {
        queryClient.invalidateQueries({ queryKey: ['playlist', editingPlaylistId] });
      }
      setName('');
      setDescription('');
      setIsSmart(false);
      setResolveMode('tracks');
      setRules(DEFAULT_RULES);
      setPendingMode(null);
      setError(null);
      onClose();
    },
    onError: (err: unknown) => {
      setError(err instanceof Error ? err.message : `Failed to ${isEditing ? 'update' : 'create'} playlist`);
    },
  });

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!name.trim()) {
      setError('Enter a playlist name.');
      return;
    }
    save.mutate();
  };

  const handleClose = () => {
    if (save.isPending) return;
    setError(null);
    onClose();
  };

  return (
    <Dialog
      
      
      title={isEditing ? 'Edit playlist' : 'Create playlist'}
      className="max-w-4xl"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onPress={handleClose} isDisabled={save.isPending || loadingPlaylist}>
            Cancel
          </Button>
          <Button onPress={() => handleSubmit()} isDisabled={save.isPending || loadingPlaylist} aria-disabled={!name.trim()}>
            {save.isPending ? 'Saving…' : isEditing ? 'Save' : 'Create'}
          </Button>
        </div>
      } isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (handleClose)(); } }} >
      {isEditing && loadingPlaylist && (
        <p className="text-sm text-on-surface-variant">Loading playlist…</p>
      )}
      {isEditing && playlistError && (
        <p className="text-sm text-error">{playlistError instanceof Error ? playlistError.message : 'Failed to load playlist'}</p>
      )}
      {(!isEditing || playlist) && (
        <form id="create-playlist-form" onSubmit={handleSubmit} className="space-y-4">
          {error && <p className="text-sm text-error">{error}</p>}
          <div>
            <label htmlFor="create-playlist-name" className="mb-1.5 block text-sm font-medium text-on-surface-variant">
              Name
            </label>
            <Input
              id="create-playlist-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Playlist name"
              disabled={save.isPending || loadingPlaylist}
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="create-playlist-description" className="mb-1.5 block text-sm font-medium text-on-surface-variant">
              Description
            </label>
            <Textarea
              id="create-playlist-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              rows={3}
              disabled={save.isPending || loadingPlaylist}
              className="min-h-[5rem]"
            />
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-on-surface-variant">Playlist type</span>
            <div role="group" aria-label="Playlist type" className="inline-flex rounded-input bg-surface-container-high p-1">
              {(['standard', 'smart'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={isSmart === (mode === 'smart')}
                  onClick={() => requestModeSwitch(mode)}
                  disabled={save.isPending || loadingPlaylist}
                  className={cn(
                    'rounded-item px-4 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50',
                    isSmart === (mode === 'smart')
                      ? 'bg-primary-container text-on-primary-container'
                      : 'text-on-surface-variant hover:text-on-surface',
                  )}
                >
                  {mode === 'smart' ? 'Smart' : 'Standard'}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-on-surface-variant">
              {isSmart
                ? 'Automatically populated based on rules.'
                : 'You choose which tracks belong to this playlist.'}
            </p>
          </div>
          {isSmart && (
            <div>
              <span className="mb-1.5 block text-sm font-medium text-on-surface-variant">Smart resolution</span>
              <div role="group" aria-label="Smart resolution" className="inline-flex rounded-input border border-outline bg-surface p-1">
                {(['tracks', 'query'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={resolveMode === mode}
                    onClick={() => setResolveMode(mode)}
                    disabled={save.isPending || loadingPlaylist}
                    className={cn(
                      'rounded-input px-4 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50',
                      resolveMode === mode
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface',
                    )}
                  >
                    {mode === 'tracks' ? 'Shared track list' : 'Live query'}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-on-surface-variant">
                {resolveMode === 'tracks'
                  ? 'Everyone sees the same tracks, selected from the owner\'s ratings and listening history.'
                  : 'Each user sees the tracks selected by their own ratings and listening history.'}
              </p>
            </div>
          )}
          {isSmart && <SmartPlaylistBlockEditor initialRules={rules} onChange={setRules} />}
        </form>
      )}
      <ConfirmationModal
        
        
        title={pendingMode === 'smart' ? 'Convert to smart playlist?' : 'Convert to standard playlist?'}
        message={
          pendingMode === 'smart'
            ? 'All current members will be removed and the playlist will be populated automatically from the rules you define.'
            : 'The current tracks will be kept as members and the smart rules will be cleared.'
        }
        confirmLabel={pendingMode === 'smart' ? 'Convert to smart' : 'Convert to standard'}
        danger={pendingMode === 'smart'}
        onConfirm={confirmModeSwitch} isOpen={pendingMode !== null} onOpenChange={(nextOpen) => { if (!nextOpen) { (() => setPendingMode(null))(); } }} />
    </Dialog>
  );
}
