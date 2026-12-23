import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Library, User } from '../../../types';
import { api } from '../../../lib/api.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Input } from '../../../components/ui/kit/Input.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../components/ui/select.js';
import { Modal } from '../../../components/ui/Modal.js';
import { Icon } from '../../../components/ui/kit/Icon.js';
import { ConfirmModal } from '../../../components/ui/ConfirmModal.js';
import { Checkbox } from '../../../components/ui/kit/Checkbox.js';
import { Table, TableColumn } from '../../../components/ui/Table.js';
import { useNotification } from '../../../contexts/NotificationContext.js';
import { AdminShell } from '../components/AdminShell.js';

interface AdminLibrariesProps {
  user: User;
}

interface CreateForm {
  name: string;
  path: string;
  isDefault: boolean;
}

interface EditForm {
  name: string;
  path: string;
  organizePattern: string;
  isDefault: boolean;
}

const templates = [
  {
    label: 'Album Artist / (Year) Album / Disc Number Track Number - Title',
    value: '{albumArtist}/({year}) {album}/{disc:00}{track:00} - {title}',
  },
  { label: 'Artist / Album / Track - Title', value: '{artist}/{album}/{track:00} - {title}' },
  { label: 'Artist / Album / Track - Title (no zero pad)', value: '{artist}/{album}/{track} - {title}' },
  { label: 'Album Artist / Album / Track - Title', value: '{albumArtist}/{album}/{track:00} - {title}' },
  { label: 'Artist / Year - Album / Track - Title', value: '{artist}/{year} - {album}/{track:00} - {title}' },
  { label: 'Artist / Title', value: '{artist}/{title}' },
];

const sampleTags: Record<string, string> = {
  artist: 'The Beatles',
  albumArtist: 'The Beatles',
  album: 'Abbey Road',
  title: 'Come Together',
  track: '3',
  'track:00': '03',
  disc: '1',
  'disc:00': '01',
  year: '1969',
  genre: 'Rock',
  codec: 'FLAC',
  atmos: ' (Dolby Atmos)',
};

function sanitize(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.$/, '') || '_';
}

function buildPreviewPath(pattern: string): string {
  const patternWithoutExt = pattern.replace(/\{ext\}/g, '');
  const relativePath = patternWithoutExt.replace(/\{([a-zA-Z0-9:]+)\}/g, (_, token) => {
    return sampleTags[token] ?? '';
  });
  const sanitized = relativePath.split('/').map(sanitize).join('/');
  return `/library/${sanitized}.mp3`;
}

function validatePattern(pattern: string): string | undefined {
  if (!pattern.trim()) return 'Pattern is required';
  if (pattern.startsWith('/')) return 'Pattern must be relative';
  if (pattern.split('/').some((segment) => segment === '..' || segment.includes('\0'))) {
    return 'Pattern contains invalid path segments';
  }
  return undefined;
}

export function AdminLibraries({ user }: AdminLibrariesProps) {
  const { notify } = useNotification();
  const queryClient = useQueryClient();
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<CreateForm>({ name: '', path: '', isDefault: false });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingLibrary, setEditingLibrary] = useState<Library | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ name: '', path: '', organizePattern: '', isDefault: false });
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [libraryToDelete, setLibraryToDelete] = useState<string | null>(null);

  const updateForm = (patch: Partial<CreateForm>) => {
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const load = async () => {
    try {
      const { libraries: list } = await api<{ libraries: Library[] }>('/admin/libraries');
      setLibraries(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load libraries');
    }
  };

  useEffect(() => {
    if (!user.isAdmin) return;
    load();
  }, [user.isAdmin]);

  const openCreate = () => {
    setForm({ name: '', path: '', isDefault: libraries.length === 0 });
    setError(null);
    setCreateOpen(true);
  };

  const closeCreate = () => {
    if (creating) return;
    setCreateOpen(false);
  };

  const create = async () => {
    if (!form.name.trim() || !form.path.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await api('/admin/libraries', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          path: form.path.trim(),
          isDefault: form.isDefault,
        }),
      });
      setCreateOpen(false);
      setForm({ name: '', path: '', isDefault: false });
      notify('Library created.', 'success');
      // The sidebar/TopBar selector reads the ['libraries'] query — drop it so
      // the new library shows up without a reload.
      queryClient.invalidateQueries({ queryKey: ['libraries'] });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create library');
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (library: Library) => {
    setEditingLibrary(library);
    setEditForm({
      name: library.name,
      path: library.path,
      organizePattern: library.organizePattern,
      isDefault: library.isDefault,
    });
    setError(null);
  };

  const closeEdit = () => {
    if (saving) return;
    setEditingLibrary(null);
  };

  const saveEdit = async () => {
    if (!editingLibrary) return;
    if (!editForm.name.trim() || !editForm.path.trim()) return;
    const patternError = validatePattern(editForm.organizePattern);
    if (patternError) {
      setError(patternError);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api(`/admin/libraries/${editingLibrary.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editForm.name.trim(),
          path: editForm.path.trim(),
          organizePattern: editForm.organizePattern.trim(),
          isDefault: editForm.isDefault,
        }),
      });
      notify('Library updated.', 'success');
      setEditingLibrary(null);
      queryClient.invalidateQueries({ queryKey: ['libraries'] });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update library');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await api(`/admin/libraries/${id}`, { method: 'DELETE' });
      setLibraryToDelete(null);
      notify('Library deleted.', 'success');
      queryClient.invalidateQueries({ queryKey: ['libraries'] });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete library');
    } finally {
      setDeletingId(null);
    }
  };

  const previewPath = useMemo(() => buildPreviewPath(editForm.organizePattern), [editForm.organizePattern]);
  const selectedTemplate = templates.find((t) => t.value === editForm.organizePattern)?.value ?? '';

  const columns: TableColumn<Library>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (library) => (
        <span className="inline-flex items-center gap-1.5 font-medium text-on-surface">
          {library.ownerUserId && <Icon name="lock" size={14} className="shrink-0 text-on-surface-variant" />}
          {library.name}
        </span>
      ),
    },
    {
      key: 'path',
      header: 'Path',
      render: (library) => <span className="font-mono text-xs text-on-surface-variant">{library.path}</span>,
    },
    {
      key: 'default',
      header: 'Default',
      render: (library) =>
        library.isDefault ? (
          <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            Default
          </span>
        ) : null,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (library) => (
        <div className="flex items-center gap-2">
          <Button variant="ghost" onPress={() => openEdit(library)}>
            Edit
          </Button>
          <Button
            variant="danger"
            onPress={() => setLibraryToDelete(library.id)}
            isDisabled={deletingId === library.id}
          >
            Delete
          </Button>
        </div>
      ),
    },
  ];

  const createFooter = (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" onPress={closeCreate} isDisabled={creating}>
        Cancel
      </Button>
      <Button onPress={create} isDisabled={creating || !form.name.trim() || !form.path.trim()}>
        Create Library
      </Button>
    </div>
  );

  const editFooter = (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" onPress={closeEdit} isDisabled={saving}>
        Cancel
      </Button>
      <Button onPress={saveEdit} isDisabled={saving || !editForm.name.trim() || !editForm.path.trim()}>
        {saving ? 'Saving…' : 'Save'}
      </Button>
    </div>
  );

  return (
    <AdminShell user={user}>
      <div className="space-y-4">
        {error && !createOpen && !editingLibrary && <p className="text-sm text-error" role="alert">{error}</p>}

        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-on-surface-variant">
            {libraries.length} library{libraries.length === 1 ? '' : 'ies'}
          </h2>
          <Button onPress={openCreate}>Add Library</Button>
        </div>

        <Modal open={createOpen} onClose={closeCreate} title="Add Library" footer={createFooter}>
          <div className="space-y-4">
            {error && <p className="text-sm text-error" role="alert">{error}</p>}
            <div className="space-y-1">
              <label htmlFor="lib-name" className="block text-sm font-medium text-on-surface-variant">Name</label>
              <Input
                id="lib-name"
                placeholder="Library name"
                value={form.name}
                onChange={(e) => updateForm({ name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="lib-path" className="block text-sm font-medium text-on-surface-variant">Path</label>
              <Input
                id="lib-path"
                placeholder="Path inside container (e.g. /media/music)"
                value={form.path}
                onChange={(e) => updateForm({ path: e.target.value })}
              />
            </div>
            <Checkbox
              id="lib-is-default"
              isSelected={form.isDefault}
              onChange={(checked) => updateForm({ isDefault: checked })}
              label="Default library"
              description="Used when no library is selected for ingest or upload."
            />
          </div>
        </Modal>

        <Modal open={!!editingLibrary} onClose={closeEdit} title="Library Settings" footer={editFooter}>
          <div className="space-y-4">
            {error && <p className="text-sm text-error" role="alert">{error}</p>}
            <div className="space-y-1">
              <label htmlFor="edit-lib-name" className="block text-sm font-medium text-on-surface-variant">Name</label>
              <Input
                id="edit-lib-name"
                placeholder="Library name"
                value={editForm.name}
                onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-lib-path" className="block text-sm font-medium text-on-surface-variant">Path</label>
              <Input
                id="edit-lib-path"
                placeholder="Path inside container (e.g. /media/music)"
                value={editForm.path}
                onChange={(e) => setEditForm((prev) => ({ ...prev, path: e.target.value }))}
                disabled={Boolean(editingLibrary?.ownerUserId)}
              />
              {editingLibrary?.ownerUserId && (
                <p className="text-xs text-on-surface-variant">
                  Personal library folder managed by Sonarly; its path and default flag are locked.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label htmlFor="edit-lib-template" className="block text-sm font-medium text-on-surface-variant">
                Organization template
              </label>
              /* Radix Select items can't carry an empty value, so "Custom"
                 rides the '__custom' sentinel and maps to ''. */
              <Select
                value={selectedTemplate || '__custom'}
                onValueChange={(value) => setEditForm((prev) => ({ ...prev, organizePattern: value === '__custom' ? '' : value }))}
              >
                <SelectTrigger id="edit-lib-template" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__custom">Custom</SelectItem>
                  {templates.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="edit-lib-pattern" className="block text-sm font-medium text-on-surface-variant">
                Organization pattern
              </label>
              <Input
                id="edit-lib-pattern"
                value={editForm.organizePattern}
                onChange={(e) => setEditForm((prev) => ({ ...prev, organizePattern: e.target.value }))}
                placeholder="{albumArtist}/({year}) {album}/{disc:00}{track:00} - {title}"
              />
              <p className="text-xs text-on-surface-variant">
                Available variables: artist, albumArtist, album, title, track, track:00, disc, disc:00, year, genre, codec (the probed stream codec), atmos (" (Dolby Atmos)" on Atmos streams, else empty). The file extension is always appended.
              </p>
            </div>

            <div className="rounded-item border border-outline bg-surface p-3">
              <p className="text-xs font-medium text-on-surface-variant">Preview</p>
              <code className="mt-1 block break-all text-sm text-on-surface">{previewPath}</code>
            </div>
            <Checkbox
              id="edit-lib-is-default"
              isSelected={editForm.isDefault}
              onChange={(checked) => setEditForm((prev) => ({ ...prev, isDefault: checked }))}
              isDisabled={Boolean(editingLibrary?.ownerUserId)}
              label="Default library"
              description="Used when no library is selected for ingest or upload."
            />

            {editingLibrary && <LibraryUsersSection libraryId={editingLibrary.id} />}
          </div>
        </Modal>

        <div className="rounded-item border border-outline">
          <Table
            columns={columns}
            rows={libraries}
            rowKey={(library) => library.id}
            empty="No libraries configured yet."
          />
        </div>
      </div>

      <ConfirmModal
        open={libraryToDelete !== null}
        onClose={() => setLibraryToDelete(null)}
        title="Delete library"
        message="Delete this library? Songs in this library will no longer be scanned. This action cannot be undone."
        confirmLabel="Delete"
        danger
        onConfirm={() => libraryToDelete && remove(libraryToDelete)}
      />
    </AdminShell>
  );
}

function LibraryUsersSection({ libraryId }: { libraryId: string }) {
  const qc = useQueryClient();
  const { notify } = useNotification();

  const { data: users } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await api<{ users: User[] }>('/admin/users')).users,
  });

  const { data: assigned } = useQuery({
    queryKey: ['admin-library-users', libraryId],
    queryFn: async () => (await api<{ users: string[] }>(`/admin/libraries/${libraryId}/users`)).users,
    enabled: !!libraryId,
  });

  const assign = useMutation({
    mutationFn: async (userIds: string[]) =>
      api(`/admin/libraries/${libraryId}/users`, { method: 'POST', body: JSON.stringify({ userIds }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-library-users', libraryId] }),
    onError: (err) => notify(err instanceof Error ? err.message : 'Failed to assign user', 'error'),
  });

  const remove = useMutation({
    mutationFn: async (userId: string) =>
      api(`/admin/libraries/${libraryId}/users/${userId}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-library-users', libraryId] }),
    onError: (err) => notify(err instanceof Error ? err.message : 'Failed to remove user', 'error'),
  });

  const assignedSet = new Set(assigned ?? []);
  const busy = assign.isPending || remove.isPending;

  const toggle = (userId: string, checked: boolean) => {
    if (checked) {
      assign.mutate([userId]);
    } else {
      remove.mutate(userId);
    }
  };

  const sortedUsers = useMemo(() => {
    return [...(users ?? [])].sort((a, b) => a.username.localeCompare(b.username));
  }, [users]);

  return (
    <div className="space-y-3 border-t border-outline pt-4">
      <h3 className="text-sm font-medium text-on-surface-variant">Users</h3>
      {!users || users.length === 0 ? (
        <p className="text-sm text-on-surface-variant">No users found.</p>
      ) : (
        <ul className="space-y-2">
          {sortedUsers.map((u) => (
            <li
              key={u.id}
              className="flex items-center justify-between rounded-item border border-outline bg-background px-4 py-3"
            >
              <Checkbox
                id={`edit-library-user-${libraryId}-${u.id}`}
                label={u.username}
                description={u.isAdmin ? 'Administrator' : 'User'}
                isSelected={assignedSet.has(u.id)}
                onChange={(checked) => toggle(u.id, checked)}
                isDisabled={busy}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
