import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api.js';
import { Dialog } from '../../../components/ui/kit/Dialog.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { useNotification } from '../../../contexts/NotificationContext.js';
import { formatDateShortMonth } from '../../../lib/formatDate.js';

interface SaveQueueAsPlaylistModalProps {
  open: boolean;
  onClose: () => void;
  // Song ids in the underlying queue order (not the shuffled display order).
  songIds: string[];
}

function defaultName(): string {
  const date = formatDateShortMonth(new Date());
  return `Queue — ${date}`;
}

export function SaveQueueAsPlaylistModal({ open, onClose, songIds }: SaveQueueAsPlaylistModalProps) {
  const queryClient = useQueryClient();
  const { notify } = useNotification();
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(open);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setName(defaultName());
      setError(null);
    }
    wasOpenRef.current = open;
  }, [open]);

  const save = useMutation({
    mutationFn: () =>
      api('/playlists', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), songIds }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      notify('Queue saved as playlist', 'success');
      onClose();
    },
    onError: (err: unknown) => {
      setError(err instanceof Error ? err.message : 'Failed to save playlist');
    },
  });

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!name.trim() || songIds.length === 0) return;
    save.mutate();
  };

  const handleClose = () => {
    if (save.isPending) return;
    setError(null);
    onClose();
  };

  return (
    <Dialog
      
      
      title="Save queue as playlist"
      className="max-w-md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onPress={handleClose} isDisabled={save.isPending}>
            Cancel
          </Button>
          <Button onPress={() => handleSubmit()} isDisabled={save.isPending || !name.trim()}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      } isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (handleClose)(); } }} >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <p className="text-sm text-error">{error}</p>}
        <div>
          <label htmlFor="save-queue-playlist-name" className="mb-1.5 block text-sm font-medium text-on-surface-variant">
            Name
          </label>
          <Input
            id="save-queue-playlist-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Playlist name"
            disabled={save.isPending}
            autoFocus
          />
        </div>
        <p className="text-xs text-on-surface-variant">
          {songIds.length} {songIds.length === 1 ? 'track' : 'tracks'} will be added in queue order.
        </p>
      </form>
    </Dialog>
  );
}
