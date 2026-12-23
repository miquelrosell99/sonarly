import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { UploadModal, isMusicUploadPath } from './UploadModal.js';
import type { Library } from '../../types';

const mockApi = vi.hoisted(() => vi.fn());
const mockNotify = vi.hoisted(() => vi.fn());

vi.mock('../../lib/api.js', () => ({
  api: (...args: unknown[]) => mockApi(...args),
}));

vi.mock('../../contexts/NotificationContext.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children,

  useNotification: () => ({ notify: mockNotify }),
}));

class MockXMLHttpRequest {
  static instances: MockXMLHttpRequest[] = [];

  open = vi.fn();
  setRequestHeader = vi.fn();
  send = vi.fn();
  abort = vi.fn(() => {
    this.onabort?.();
  });
  withCredentials = false;
  status = 200;
  statusText = 'OK';
  responseText = '';
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;

  constructor() {
    MockXMLHttpRequest.instances.push(this);
  }
}

const libraries: Library[] = [
  {
    id: 'lib-1',
    name: 'Music',
    path: '/music',
    organizePattern: '',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

function renderModal(overrides: Partial<Parameters<typeof UploadModal>[0]> = {}) {
  return render(
    <UploadModal
      open
      onClose={vi.fn()}
      libraries={libraries}
      currentLibraryId={null}
      {...overrides}
    />,
  );
}

function addFile() {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([new Uint8Array(10)], 'track.mp3')] } });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  MockXMLHttpRequest.instances = [];
});

describe('UploadModal', () => {
  beforeEach(() => {
    vi.stubGlobal('XMLHttpRequest', MockXMLHttpRequest);
    mockApi.mockImplementation(async (path: string) => {
      if (path === '/settings/media') return { duplicateStrategy: 'skip' };
      if (path === '/upload/sessions') return { sessionId: 'session-1' };
      return {};
    });
  });

  it('renders the drop zone and the library/strategy fields', async () => {
    renderModal();

    expect(screen.getByText('Drop files or folders here')).toBeTruthy();
    expect(screen.getByLabelText(/library/i)).toBeTruthy();
    expect(screen.getByLabelText(/duplicate strategy/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByLabelText(/duplicate strategy/i).textContent).toContain('Skip duplicate');
    });
  });

  it('explains the disabled gate and notifies when upload settings fail to load', async () => {
    mockApi.mockImplementation(async (path: string) => {
      if (path === '/settings/media') throw new Error('boom');
      return {};
    });

    renderModal();

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/upload settings could not be loaded/i);
    });
    expect(mockNotify).toHaveBeenCalledWith('Could not load upload settings', 'error');
    expect(screen.getByRole('button', { name: 'Upload' })).toHaveProperty('disabled', true);
  });

  it('Cancel aborts an in-flight upload and keeps the file list', async () => {
    renderModal();
    await waitFor(() => {
      expect(screen.getByLabelText(/duplicate strategy/i).textContent).toContain('Skip duplicate');
    });

    addFile();
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => expect(MockXMLHttpRequest.instances).toHaveLength(1));
    const xhr = MockXMLHttpRequest.instances[0];

    // Footer shows the batch progress while uploading.
    expect(screen.getByText(/uploading 0 of 1 file/i)).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: /upload progress/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.getByText('Files to upload')).toBeTruthy();
    });
    expect(xhr.abort).toHaveBeenCalledTimes(1);
    // Back to the file list: no error alert, files retained.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('track.mp3')).toBeTruthy();
  });

  it('keeps the dialog open when Close is clicked mid-upload', async () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    await waitFor(() => {
      expect(screen.getByLabelText(/duplicate strategy/i).textContent).toContain('Skip duplicate');
    });

    addFile();
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(MockXMLHttpRequest.instances).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/uploading 0 of 1 file/i)).toBeTruthy();
    // Footer Cancel (not the disabled close button) is the escape hatch.
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });
});

describe('UploadModal personal library owner uploads', () => {
  beforeEach(() => {
    vi.stubGlobal('XMLHttpRequest', MockXMLHttpRequest);
    mockApi.mockImplementation(async (path: string) => {
      if (path === '/upload/sessions') return { sessionId: 'session-owner' };
      return {};
    });
  });

  const ownerLibraries: Library[] = [
    { ...libraries[0], id: 'lib-shared', name: 'Shared Library', isDefault: true, canUpload: false, isUserLibrary: false },
    { ...libraries[0], id: 'lib-private', name: "alice's Library", path: '/media/sonarly_users/u1', isDefault: false, canUpload: true, isUserLibrary: true },
  ];

  it('matches the server music extension and hidden-path rules', () => {
    expect(isMusicUploadPath('Artist/Track.mp3')).toBe(true);
    expect(isMusicUploadPath('a.FLAC')).toBe(true);
    expect(isMusicUploadPath('notes.txt')).toBe(false);
    expect(isMusicUploadPath('song.wav')).toBe(false);
    expect(isMusicUploadPath('.hidden/song.mp3')).toBe(false);
    expect(isMusicUploadPath('../song.mp3')).toBe(false);
  });

  it('targets only the owner-uploadable library and never fetches admin /settings/media', async () => {
    renderModal({ isAdmin: false, libraries: ownerLibraries, currentLibraryId: 'lib-shared' });

    await waitFor(() => {
      expect(screen.getByLabelText(/duplicate strategy/i).textContent).toContain('Keep file, replace metadata');
    });
    addFile();
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => {
      const sessionCalls = mockApi.mock.calls.filter((c) => c[0] === '/upload/sessions');
      expect(sessionCalls).toHaveLength(1);
      expect(JSON.parse((sessionCalls[0][1] as { body: string }).body).libraryId).toBe('lib-private');
    });
    expect(mockApi.mock.calls.some((c) => c[0] === '/settings/media')).toBe(false);
  });

  it('rejects non-music selections client-side with an inline message and disabled Upload button', async () => {
    renderModal({ isAdmin: false, libraries: ownerLibraries });
    await waitFor(() => {
      expect(screen.getByLabelText(/duplicate strategy/i).textContent).toContain('Keep file, replace metadata');
    });

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.getAttribute('accept')).toContain('.mp3');
    fireEvent.change(input, { target: { files: [new File(['hi'], 'notes.txt')] } });

    expect(screen.getByRole('alert').textContent).toContain('Only MP3, FLAC, OGG, and M4A music files are allowed');
    expect(screen.getByRole('button', { name: 'Upload' })).toHaveProperty('disabled', true);
  });

  it('surfaces a server quota error message to the user', async () => {
    mockApi.mockImplementation(async (path: string) => {
      if (path === '/upload/sessions') throw new Error('storage quota exceeded');
      return {};
    });
    renderModal({ isAdmin: false, libraries: ownerLibraries });
    await waitFor(() => {
      expect(screen.getByLabelText(/duplicate strategy/i).textContent).toContain('Keep file, replace metadata');
    });
    addFile();
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('storage quota exceeded');
    });
  });

  it('falls back to the personal library for non-admins when active library lacks explicit canUpload=true', async () => {
    const staleShared = { ...ownerLibraries[0], canUpload: undefined, isDefault: true };
    renderModal({ isAdmin: false, libraries: [staleShared, ownerLibraries[1]], currentLibraryId: 'lib-shared' });

    await waitFor(() => {
      expect(screen.getByLabelText(/duplicate strategy/i).textContent).toContain('Keep file, replace metadata');
    });
    addFile();
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => {
      const sessionCalls = mockApi.mock.calls.filter((c) => c[0] === '/upload/sessions');
      expect(sessionCalls).toHaveLength(1);
      expect(JSON.parse((sessionCalls[0][1] as { body: string }).body).libraryId).toBe('lib-private');
    });
  });

  it('defaults to the currently active library when the user can upload there (even over default library)', async () => {
    mockApi.mockImplementation(async (path: string) => {
      if (path === '/settings/media') return { duplicateStrategy: 'skip' };
      if (path === '/upload/sessions') return { sessionId: 'session-admin' };
      return {};
    });
    const libs: Library[] = [
      { ...libraries[0], id: 'lib-default', name: 'Main', isDefault: true, canUpload: true },
      { ...libraries[0], id: 'lib-active', name: 'Active', path: '/media/active', isDefault: false, canUpload: true },
    ];
    renderModal({ isAdmin: true, libraries: libs, currentLibraryId: 'lib-active' });

    await waitFor(() => {
      expect(screen.getByLabelText(/duplicate strategy/i).textContent).toContain('Skip duplicate');
    });
    addFile();
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => {
      const sessionCalls = mockApi.mock.calls.filter((c) => c[0] === '/upload/sessions');
      expect(sessionCalls).toHaveLength(1);
      expect(JSON.parse((sessionCalls[0][1] as { body: string }).body).libraryId).toBe('lib-active');
    });
  });
});
