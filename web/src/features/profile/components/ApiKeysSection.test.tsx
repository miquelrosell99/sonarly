import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { ApiKeysSection } from './ApiKeysSection.js';
import { api } from '../../../lib/api.js';
import { renderWithQueryClient } from '../../../lib/testing.js';

vi.mock('../../../lib/api.js', () => ({
  api: vi.fn(),
}));

const apiMock = vi.mocked(api);

afterEach(() => {
  cleanup();
});

type KeyRow = { id: string; name: string; createdAt: string; lastUsedAt: string | null };

const initialKey: KeyRow = {
  id: 'k1',
  name: 'Laptop player',
  createdAt: '2026-12-20T12:00:00.000Z',
  lastUsedAt: null,
};

function setupServer(initial: KeyRow[] = [initialKey]) {
  let rows = [...initial];
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (path === '/me/api-keys' && method === 'GET') {
      return { apiKeys: rows };
    }
    if (path === '/me/api-keys' && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as { name: string };
      if (body.name === 'Dup') throw new Error('name already exists');
      const created = {
        id: 'k2',
        name: body.name,
        createdAt: '2026-12-23T12:00:00.000Z',
        lastUsedAt: null,
        apiKey: 'snk_plaintext_secret_token_1234567890',
      };
      rows = [created, ...rows];
      return created;
    }
    if (path === '/me/api-keys/k1' && method === 'DELETE') {
      rows = rows.filter((k) => k.id !== 'k1');
      return { ok: true };
    }
    throw new Error(`Unexpected api call: ${method} ${path}`);
  });
}

describe('ApiKeysSection', () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  it('renders key names and dates without ever exposing stored hashes or plaintext tokens', async () => {
    setupServer();
    renderWithQueryClient(<ApiKeysSection />);

    expect(await screen.findByText('Laptop player')).toBeTruthy();
    expect(screen.getByText(/Last used Never/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('key_hash');
    expect(document.body.textContent).not.toContain('snk_');
  });

  it('creates a key, reveals plaintext once with copy-to-clipboard, and hides it after dismiss', async () => {
    setupServer();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    renderWithQueryClient(<ApiKeysSection />);
    await screen.findByText('Laptop player');

    fireEvent.change(screen.getByLabelText('Key name'), { target: { value: 'Feishin desktop' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create API key' }));

    expect(await screen.findByText('snk_plaintext_secret_token_1234567890')).toBeTruthy();
    expect(screen.getByText(/will not be shown again/i)).toBeTruthy();
    // List refreshed via query invalidation and now shows the new key.
    expect(await screen.findByText('Feishin desktop')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Copy key' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('snk_plaintext_secret_token_1234567890'));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('snk_plaintext_secret_token_1234567890')).toBeNull();
  });

  it('confirms before revoking and deletes the key on confirm, but not on cancel', async () => {
    setupServer();
    renderWithQueryClient(<ApiKeysSection />);
    await screen.findByText('Laptop player');

    fireEvent.click(screen.getByRole('button', { name: 'Revoke Laptop player' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Revoke API key?')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(apiMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Revoke Laptop player' }));
    const dialog2 = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Revoke' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/me/api-keys/k1', expect.objectContaining({ method: 'DELETE' })),
    );
    await waitFor(() => expect(screen.queryByText('Laptop player')).toBeNull());
  });

  it('surfaces server validation errors inline on create', async () => {
    setupServer([]);
    renderWithQueryClient(<ApiKeysSection />);
    await screen.findByText(/No API keys yet/);

    fireEvent.change(screen.getByLabelText('Key name'), { target: { value: 'Dup' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create API key' }));

    expect((await screen.findByRole('alert')).textContent).toBe('name already exists');
  });
});
