import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/kit/Button';
import { Card } from '@/components/ui/kit/Card';
import { ConfirmationModal } from '@/components/ui/kit/ConfirmationModal';
import { TextField } from '@/components/ui/kit/TextField';
import { useToast } from '@/components/ui/kit/Toast';
import { useProfile, useSaveProfile } from '@/features/settings/api/profileQueries';
import { useAppearance } from '@/lib/appearanceContext';
import './Settings.css';

export function AccountSettings() {
  const { data: profile } = useProfile();
  const saveProfile = useSaveProfile();
  const { pushToast } = useToast();
  const { setMode, setAccent } = useAppearance();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [emailError, setEmailError] = useState<string | undefined>();
  const [confirmReset, setConfirmReset] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setEmail(profile.email);
    }
  }, [profile]);

  const dirty = Boolean(profile && (name !== profile.name || email !== profile.email));

  const submit = async () => {
    let firstInvalid: HTMLInputElement | null = null;
    if (name.trim().length < 2) {
      setNameError('Enter a display name of at least 2 characters');
      firstInvalid = nameRef.current;
    } else setNameError(undefined);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError('Enter a valid email address such as name@example.com');
      firstInvalid = firstInvalid ?? emailRef.current;
    } else setEmailError(undefined);

    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    try {
      await saveProfile.mutateAsync({ name: name.trim(), email: email.trim() });
      pushToast({ title: 'Profile saved' });
    } catch {
      pushToast({ tone: 'error', title: 'Could not save profile', description: 'Check your connection and try again.' });
    }
  };

  return (
    <div className="settings-section">
      <Card padding="comfortable" className="settings-card">
        <div className="settings-card__header">
          <h2 className="settings-card__title">Profile</h2>
          <p className="settings-card__desc">Your display name and email used for shares and playlists</p>
        </div>
        <TextField
          label="Display name"
          value={name}
          onChange={(v) => { setName(v); if (nameError) setNameError(undefined); }}
          autoComplete="name"
          inputRef={nameRef}
          errorMessage={nameError}
          isRequired
          onSubmit={() => { if (!saveProfile.isPending) void submit(); }}
        />
        <TextField
          label="Email address"
          value={email}
          onChange={(v) => { setEmail(v); if (emailError) setEmailError(undefined); }}
          type="email"
          autoComplete="email"
          spellCheck={false}
          autoCapitalize="none"
          inputRef={emailRef}
          errorMessage={emailError}
          isRequired
          onSubmit={() => { if (!saveProfile.isPending) void submit(); }}
        />
        <div className="form-actions">
          <Button variant="primary" isLoading={saveProfile.isPending} onPress={() => void submit()}>
            {saveProfile.isPending ? 'Saving…' : 'Save changes'}
          </Button>
          {dirty ? (
            <Button variant="ghost" onPress={() => {
              if (profile) { setName(profile.name); setEmail(profile.email); }
              setNameError(undefined);
              setEmailError(undefined);
            }}>
              Discard changes
            </Button>
          ) : null}
        </div>
      </Card>

      <Card padding="comfortable" className="settings-card">
        <div className="settings-card__header">
          <h2 className="settings-card__title">Appearance defaults</h2>
          <p className="settings-card__desc">Return to automatic theme and Echo Copper on this device</p>
        </div>
        <div className="form-actions">
          <Button variant="outline" onPress={() => setConfirmReset(true)}>Reset appearance</Button>
        </div>
      </Card>

      <ConfirmationModal
        isOpen={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset appearance settings"
        description="This switches your theme to Auto and your accent back to Echo Copper. You can change them again at any time."
        confirmLabel="Reset appearance"
        onConfirm={() => {
          setMode('system');
          setAccent('copper');
          pushToast({ title: 'Appearance reset to defaults' });
        }}
      />
    </div>
  );
}
