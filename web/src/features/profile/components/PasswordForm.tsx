import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../../../lib/api.js';
import { notify } from '../../../contexts/NotificationContext.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { Label } from '../../../components/ui/kit/Label.js';

export function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const changeMutation = useMutation({
    mutationFn: (payload: { currentPassword: string; newPassword: string }) =>
      api<{ ok: true }>('/me/password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  });

  const updateField = (setter: (value: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setter(e.target.value);
    setError(null);
    setSuccess(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    try {
      await changeMutation.mutateAsync({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(true);
      notify('Password updated.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="@container space-y-4" noValidate>
      <p className="text-sm text-on-surface-variant">
        Changing your password signs out your other devices. This session and your API keys stay active,
        and your Subsonic clients use the new password.
      </p>
      <div className="space-y-2">
        <Label htmlFor="current-password" className="text-on-surface">Current password</Label>
        <Input
          id="current-password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={updateField(setCurrentPassword)}
          disabled={changeMutation.isPending}
          required
        />
      </div>
      <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="new-password" className="text-on-surface">New password</Label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={updateField(setNewPassword)}
            disabled={changeMutation.isPending}
            minLength={8}
            required
          />
          <p className="text-xs text-on-surface-variant">At least 8 characters.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password" className="text-on-surface">Confirm new password</Label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={updateField(setConfirmPassword)}
            disabled={changeMutation.isPending}
            minLength={8}
            required
          />
        </div>
      </div>

      {error && <p className="text-sm text-error" role="alert">{error}</p>}
      {success && (
        <p className="text-sm text-on-surface" role="status">Password updated.</p>
      )}

      <Button type="submit" isPending={changeMutation.isPending}>
        Change password
      </Button>
    </form>
  );
}
