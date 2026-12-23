import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { ProfileForm } from './ProfileForm.js';
import { api } from '../../../lib/api.js';
import type { User } from '../../../types';

vi.mock('../../../lib/api.js', () => ({
  api: vi.fn(),
}));

const apiMock = vi.mocked(api);

const baseUser: User = {
  id: 'u-1',
  username: 'alice',
  isAdmin: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  name: 'Alice',
  surname: 'Smith',
  email: 'alice@example.com',
  hideExplicit: false,
  blurExplicitTitles: false,
  blurExplicitCovers: false,
  storageQuotaGb: 0,
};

describe('ProfileForm', () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('submits PATCH /me with trimmed fields and calls onUserChange with the updated user', async () => {
    const updated: User = { ...baseUser, name: 'Alice Prime' };
    apiMock.mockResolvedValueOnce({ user: updated });
    const onUserChange = vi.fn();

    render(<ProfileForm user={baseUser} onUserChange={onUserChange} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Alice Prime  ' } });
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() => expect(onUserChange).toHaveBeenCalledWith(updated));
    expect(apiMock).toHaveBeenCalledWith('/me', expect.objectContaining({ method: 'PATCH' }));
    const body = JSON.parse(apiMock.mock.calls[0][1]!.body as string);
    expect(body).toEqual({ name: 'Alice Prime', surname: 'Smith', email: 'alice@example.com' });
    expect(await screen.findByText('Profile saved.')).toBeTruthy();
  });

  it('shows the server error message when PATCH /me fails and does not call onUserChange', async () => {
    apiMock.mockRejectedValueOnce(new Error('Email already in use'));
    const onUserChange = vi.fn();

    render(<ProfileForm user={baseUser} onUserChange={onUserChange} />);
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Email already in use'));
    expect(onUserChange).not.toHaveBeenCalled();
    expect(screen.queryByText('Profile saved.')).toBeNull();
  });
});
