import { useEffect, useState } from 'react';
import type { components } from '../../../contract/schema.js';
import { api } from '../../../lib/api.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Dialog } from '../../../components/ui/kit/Dialog.js';
import { Table, TableColumn } from '../../../components/ui/Table.js';
import { ConfirmationModal } from '../../../components/ui/kit/ConfirmationModal.js';
import { useNotification } from '../../../contexts/NotificationContext.js';
import { useAdminRefresh } from '../contexts/AdminRefreshContext.js';
import { Tabs, TabList, Tab, TabPanel } from '../../../components/ui/kit/Tabs.js';

// Wire shapes come straight from the generated schema (plan 10d): the
// missing endpoints return their own trimmed DTOs, not full Songs.
type MissingSong = components['schemas']['MissingSong'];
type MissingAlbum = components['schemas']['MissingAlbum'];
type MissingArtist = components['schemas']['MissingArtist'];

interface MissingData {
  songs: MissingSong[];
  albums: MissingAlbum[];
  artists: MissingArtist[];
}

type Tab = 'songs' | 'albums' | 'artists';
type Kind = keyof MissingData;

interface MissingModalProps {
  open: boolean;
  onClose: () => void;
}

export function MissingModal({ open, onClose }: MissingModalProps) {
  const { refresh } = useAdminRefresh();
  const { notify } = useNotification();
  const [data, setData] = useState<MissingData>({ songs: [], albums: [], artists: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('songs');
  const [purging, setPurging] = useState<Record<string, boolean>>({});
  const [confirmPurgeAll, setConfirmPurgeAll] = useState<Kind | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<MissingData>('/admin/missing');
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load missing items');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      load();
    }
  }, [open]);

  const purge = async (kind: Kind, id: string) => {
    setPurging((prev) => ({ ...prev, [`${kind}-${id}`]: true }));
    try {
      await api(`/admin/missing/${kind}/${id}`, { method: 'DELETE' });
      setData((prev) => ({ ...prev, [kind]: prev[kind].filter((item) => item.id !== id) }));
      refresh();
      notify('Item removed.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove item', 'error');
    } finally {
      setPurging((prev) => ({ ...prev, [`${kind}-${id}`]: false }));
    }
  };

  const purgeAll = async (kind: Kind) => {
    setPurging((prev) => ({ ...prev, [`${kind}-all`]: true }));
    try {
      await api(`/admin/missing/${kind}`, { method: 'DELETE' });
      setData((prev) => ({ ...prev, [kind]: [] }));
      refresh();
      notify(`All missing ${kind} removed.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : `Failed to remove missing ${kind}`, 'error');
    } finally {
      setPurging((prev) => ({ ...prev, [`${kind}-all`]: false }));
      setConfirmPurgeAll(null);
    }
  };

  const songColumns: TableColumn<MissingSong>[] = [
    { key: 'title', header: 'Title', render: (s) => s.title },
    { key: 'artist', header: 'Artist', render: (s) => s.artistName || '-' },
    { key: 'album', header: 'Album', render: (s) => s.albumName || '-' },
    { key: 'path', header: 'Last known path', render: (s) => <code className="text-xs break-all">{s.filePath}</code> },
    {
      key: 'actions',
      header: '',
      className: 'w-24 text-right',
      render: (s) => (
        <Button
          variant="ghost"
          onPress={() => purge('songs', s.id)}
          isDisabled={purging[`songs-${s.id}`]}
          className="text-error"
        >
          {purging[`songs-${s.id}`] ? '...' : 'Purge'}
        </Button>
      ),
    },
  ];

  const albumColumns: TableColumn<MissingAlbum>[] = [
    { key: 'name', header: 'Name', render: (a) => a.name },
    { key: 'artist', header: 'Artist', render: (a) => a.artistName || '-' },
    {
      key: 'actions',
      header: '',
      className: 'w-24 text-right',
      render: (a) => (
        <Button
          variant="ghost"
          onPress={() => purge('albums', a.id)}
          isDisabled={purging[`albums-${a.id}`]}
          className="text-error"
        >
          {purging[`albums-${a.id}`] ? '...' : 'Purge'}
        </Button>
      ),
    },
  ];

  const artistColumns: TableColumn<MissingArtist>[] = [
    { key: 'name', header: 'Name', render: (a) => a.name },
    {
      key: 'actions',
      header: '',
      className: 'w-24 text-right',
      render: (a) => (
        <Button
          variant="ghost"
          onPress={() => purge('artists', a.id)}
          isDisabled={purging[`artists-${a.id}`]}
          className="text-error"
        >
          {purging[`artists-${a.id}`] ? '...' : 'Purge'}
        </Button>
      ),
    },
  ];

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'songs', label: 'Songs', count: data.songs.length },
    { key: 'albums', label: 'Albums', count: data.albums.length },
    { key: 'artists', label: 'Artists', count: data.artists.length },
  ];

  const purgeAllLabel: Record<Kind, string> = {
    songs: 'Purge all songs',
    albums: 'Purge all albums',
    artists: 'Purge all artists',
  };

  return (
    <>
      <Dialog   title="Missing items" className="max-w-5xl" isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (onClose)(); } }} >
        <div className="space-y-4">
          <p className="text-sm text-on-surface-variant">
            These songs, albums, or artists no longer have a matching file on disk. They are hidden from the rest of the app. You can purge them permanently here.
          </p>

          {error && <p className="text-sm text-error" role="alert">{error}</p>}
          {loading && <p className="text-sm text-on-surface-variant">Loading...</p>}

          {!loading && (
            <>
              <Tabs
                selectedKey={tab}
                onSelectionChange={(key) => setTab(key as Tab)}
              >
              <div className="flex items-center justify-between gap-2 border-b border-outline">
                <TabList aria-label="Missing item types">
                  {tabs.map(({ key, label, count }) => (
                    <Tab key={key} id={key}>{`${label} (${count})`}</Tab>
                  ))}
                </TabList>
                <Button
                  variant="danger"
                  onPress={() => setConfirmPurgeAll(tab)}
                  isDisabled={data[tab].length === 0 || purging[`${tab}-all`]}
                >
                  {purging[`${tab}-all`] ? '...' : purgeAllLabel[tab]}
                </Button>
              </div>
              <TabPanel id={tab}>

              {tab === 'songs' && (
                <Table<MissingSong>
                  columns={songColumns}
                  rows={data.songs}
                  rowKey={(s) => s.id}
                  empty="No missing songs."
                />
              )}
              {tab === 'albums' && (
                <Table<MissingAlbum>
                  columns={albumColumns}
                  rows={data.albums}
                  rowKey={(a) => a.id}
                  empty="No missing albums."
                />
              )}
              {tab === 'artists' && (
                <Table<MissingArtist>
                  columns={artistColumns}
                  rows={data.artists}
                  rowKey={(a) => a.id}
                  empty="No missing artists."
                />
              )}
                </TabPanel>
              </Tabs>
          </>
          )}
        </div>
      </Dialog>

      <ConfirmationModal
        
        
        title={confirmPurgeAll ? purgeAllLabel[confirmPurgeAll] : 'Purge all'}
        message={`This will permanently delete all missing ${confirmPurgeAll}. This action cannot be undone.`}
        confirmLabel="Purge all"
        danger
        onConfirm={() => confirmPurgeAll && purgeAll(confirmPurgeAll)} isOpen={confirmPurgeAll !== null} onOpenChange={(nextOpen) => { if (!nextOpen) { (() => setConfirmPurgeAll(null))(); } }} />
    </>
  );
}
