import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { PlaybackReplayGainCard } from './PlaybackReplayGainCard.js';
import { api } from '../../../lib/api.js';
import { renderWithQueryClient, selectRadixOption } from '../../../lib/testing.js';
import type { UserPreferences } from '../../../types';

vi.mock('../../../lib/api.js', () => ({
  api: vi.fn(),
}));

vi.mock('../../../contexts/NotificationContext.js', () => ({
  NotificationProvider: ({ children }: { children: unknown }) => children,
  notify: vi.fn(),
}));

const apiMock = vi.mocked(api);

afterEach(() => {
  cleanup();
});

function setupApi(initial: UserPreferences = { replayGainMode: 'off', replayGainPreampDb: 0 }) {
  let preferences: UserPreferences = { ...initial };
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/me/preferences' && (!init?.method || init.method === 'GET')) {
      return { preferences };
    }
    if (path === '/me/preferences' && init?.method === 'PATCH') {
      const patch = JSON.parse(String(init.body)) as Partial<UserPreferences>;
      preferences = { ...preferences, ...patch };
      return { preferences };
    }
    throw new Error(`Unexpected api call: ${path} ${init?.method ?? 'GET'}`);
  });
}

describe('PlaybackReplayGainCard', () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  it('prefills mode and preamp from GET /me/preferences', async () => {
    setupApi({ replayGainMode: 'album', replayGainPreampDb: -3.5 });
    renderWithQueryClient(<PlaybackReplayGainCard />);

    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Preamp (dB)').value).toBe('-3.5'),
    );
    expect(screen.getByRole('combobox', { name: 'ReplayGain mode' }).textContent).toContain('Album');
  });

  async function waitFormReady() {
    await waitFor(() =>
      expect((screen.getByLabelText('Preamp (dB)') as HTMLInputElement).disabled).toBe(false),
    );
  }

  it('saves track mode and preamp through PATCH /me/preferences', async () => {
    setupApi({ replayGainMode: 'off', replayGainPreampDb: 0 });
    renderWithQueryClient(<PlaybackReplayGainCard />);
    await waitFormReady();

    selectRadixOption(screen.getByRole('combobox', { name: 'ReplayGain mode' }), 'Track');
    fireEvent.change(screen.getByLabelText('Preamp (dB)'), { target: { value: '4.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save ReplayGain settings' }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith(
        '/me/preferences',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ replayGainMode: 'track', replayGainPreampDb: 4.5 }),
        }),
      ),
    );
    expect(await screen.findByText('ReplayGain settings saved.')).toBeTruthy();
  });

  it('blocks out-of-range or non-numeric preamp client-side without PATCH', async () => {
    setupApi();
    renderWithQueryClient(<PlaybackReplayGainCard />);
    await waitFormReady();

    for (const value of ['20', '-20', 'abc']) {
      fireEvent.change(screen.getByLabelText('Preamp (dB)'), { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: 'Save ReplayGain settings' }));
      expect((await screen.findByRole('alert')).textContent).toMatch(/-15 and 15/);
    }
    expect(apiMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });
});
