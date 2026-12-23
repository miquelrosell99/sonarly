import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { PlaybackTranscodeCard } from './PlaybackTranscodeCard.js';
import { api } from '../../../lib/api.js';
import { renderWithQueryClient, selectRadixOption } from '../../../lib/testing.js';
import type { User } from '../../../types';

vi.mock('../../../lib/api.js', () => ({
  api: vi.fn(),
}));

const apiMock = vi.mocked(api);

afterEach(() => {
  cleanup();
});

const baseUser = {
  id: 'u1',
  username: 'alice',
  isAdmin: false,
  createdAt: '2026-12-01T12:00:00.000Z',
  hideExplicit: false,
  blurExplicitTitles: false,
  blurExplicitCovers: false,
  maxBitrateKbps: 192,
  transcodeFormat: 'mp3' as const,
};

function setupApi(overrides: Partial<User> = {}) {
  let user: User = { ...baseUser, ...overrides };
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/me' && (!init?.method || init.method === 'GET')) {
      return { user };
    }
    if (path === '/me/playback' && init?.method === 'PATCH') {
      const patch = JSON.parse(String(init.body)) as { transcodeFormat: 'mp3' | 'aac' | 'opus' | null; maxBitrateKbps: number | null };
      user = {
        ...user,
        transcodeFormat: patch.transcodeFormat ?? undefined,
        maxBitrateKbps: patch.maxBitrateKbps ?? undefined,
      };
      return { user };
    }
    throw new Error(`Unexpected api call: ${path} ${init?.method ?? 'GET'}`);
  });
}

describe('PlaybackTranscodeCard', () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  it('prefills current format and bitrate from GET /api/me', async () => {
    setupApi();
    renderWithQueryClient(<PlaybackTranscodeCard />);

    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Max bitrate (kbps)').value).toBe('192'),
    );
    expect(screen.getByRole('combobox', { name: 'Transcode format' }).textContent).toContain('MP3');
  });

  it('submits selected format and bitrate via PATCH /api/me/playback', async () => {
    setupApi();
    renderWithQueryClient(<PlaybackTranscodeCard />);
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Max bitrate (kbps)').value).toBe('192'),
    );

    selectRadixOption(screen.getByRole('combobox', { name: 'Transcode format' }), 'Opus');
    fireEvent.change(screen.getByLabelText('Max bitrate (kbps)'), { target: { value: '128' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save streaming quality' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith(
        '/me/playback',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ transcodeFormat: 'opus', maxBitrateKbps: 128 }),
        }),
      ),
    );
    expect(await screen.findByText('Playback settings saved.')).toBeTruthy();
  });

  it('clears both values to null when left at default/blank', async () => {
    setupApi();
    renderWithQueryClient(<PlaybackTranscodeCard />);
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Max bitrate (kbps)').value).toBe('192'),
    );

    selectRadixOption(screen.getByRole('combobox', { name: 'Transcode format' }), 'Server default');
    fireEvent.change(screen.getByLabelText('Max bitrate (kbps)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save streaming quality' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith(
        '/me/playback',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ transcodeFormat: null, maxBitrateKbps: null }),
        }),
      ),
    );
  });

  it('rejects out-of-range bitrates client-side without calling PATCH', async () => {
    setupApi();
    renderWithQueryClient(<PlaybackTranscodeCard />);
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Max bitrate (kbps)').value).toBe('192'),
    );

    fireEvent.change(screen.getByLabelText('Max bitrate (kbps)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save streaming quality' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/64 and 320/);
    expect(apiMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });
});
