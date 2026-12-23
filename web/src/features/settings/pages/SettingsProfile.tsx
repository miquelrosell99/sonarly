import type { User } from '../../../types';
import { Settings } from '../components/Settings.js';
import { SettingsCard } from '../components/SettingsCard.js';
import { ApiKeysSection } from '../../profile/components/ApiKeysSection.js';
import { PasswordForm } from '../../profile/components/PasswordForm.js';
import { ProfileForm } from '../../profile/components/ProfileForm.js';

interface SettingsProfileProps {
  user: User;
  onUserChange: (user: User) => void;
}

export function SettingsProfile({ user, onUserChange }: SettingsProfileProps) {
  return (
    <Settings>
      <div className="w-full space-y-6">
        <SettingsCard
          icon="account"
          title="Profile"
          description="Your name, email address and avatar."
        >
          <ProfileForm user={user} onUserChange={onUserChange} />
        </SettingsCard>

        <SettingsCard
          icon="lock"
          title="Password"
          description="Change your account password and manage signed-in sessions."
        >
          <PasswordForm />
        </SettingsCard>

        <SettingsCard
          icon="lock"
          title="API keys"
          description="Tokens for API and OpenSubsonic clients that authenticate with X-API-Key."
        >
          <ApiKeysSection />
        </SettingsCard>
      </div>
    </Settings>
  );
}
