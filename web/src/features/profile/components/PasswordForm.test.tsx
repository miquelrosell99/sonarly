import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { PasswordForm } from './PasswordForm.js';
import { api } from '../../../lib/api.js';
import { renderWithQueryClient } from '../../../lib/testing.js';

vi.mock('../../../lib/api.js', () => ({
  api: vi.fn(),
}));

const apiMock = vi.mocked(api);

afterEach(() => {
  cleanup();
});

function fillPasswords(current: string, next: string, confirm: string) {
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: current } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: confirm } });
}

describe('PasswordForm', () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  it('uses password fields with proper autoComplete hints', () => {
    renderWithQueryClient(<PasswordForm />);
    expect(screen.getByLabelText('Current password')).toHaveProperty('type', 'password');
    expect(screen.getByLabelText('Current password')).toHaveProperty('autocomplete', 'current-password');
    expect(screen.getByLabelText('New password')).toHaveProperty('autocomplete', 'new-password');
    expect(screen.getByLabelText('Confirm new password')).toHaveProperty('autocomplete', 'new-password');
  });

  it('blocks mismatched confirmation and short new passwords without calling the API', () => {
    renderWithQueryClient(<PasswordForm />);

    fillPasswords('old-password-1', 'new-password-1', 'different-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getByRole('alert').textContent).toMatch(/do not match/);

    fillPasswords('old-password-1', 'short', 'short');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getByRole('alert').textContent).toMatch(/at least 8 characters/);

    expect(apiMock).not.toHaveBeenCalled();
  });

  it('submits valid rotation, clears the fields, and shows success feedback', async () => {
    apiMock.mockResolvedValue({ ok: true });
    renderWithQueryClient(<PasswordForm />);

    fillPasswords('old-password-1', 'new-password-1', 'new-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/me/password', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ currentPassword: 'old-password-1', newPassword: 'new-password-1' }),
    })));
    expect(await screen.findByText('Password updated.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Current password').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('New password').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('Confirm new password').value).toBe('');
  });

  it('displays server errors without clearing entered passwords', async () => {
    apiMock.mockRejectedValue(new Error('current password is incorrect'));
    renderWithQueryClient(<PasswordForm />);

    fillPasswords('wrong-current', 'new-password-1', 'new-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect((await screen.findByRole('alert')).textContent).toBe('current password is incorrect');
    expect(screen.getByLabelText<HTMLInputElement>('Current password').value).toBe('wrong-current');
  });
});
