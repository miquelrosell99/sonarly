import { LinkButton } from '../../components/ui/kit/LinkButton.js';
import { useState } from 'react';
import { cn } from '../../lib/cn.js';
import { Icon } from '../../components/ui/kit/Icon.js';
import { Button } from '../../components/ui/kit/Button.js';
import { Dialog } from '../../components/ui/kit/Dialog.js';
import { usePreferences, useUpdatePreferences } from '../../hooks/usePreferences.js';

const SPONSOR_URL = 'https://github.com/sponsors/miquelrosell99';

// Same key name as the server preferences document; the guest fallback
// (pre-login / share-token visitors, or the window before the preferences
// query resolves) mirrors it in localStorage.
const SUPPORT_HIDDEN_KEY = 'supportHidden';

// Validated read in the themeStore idiom: only the exact 'true' spelling
// counts — corrupt or stale values fall back to "shown".
function readLocalSupportHidden(): boolean {
  try {
    return window.localStorage.getItem(SUPPORT_HIDDEN_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeLocalSupportHidden(hidden: boolean) {
  try {
    window.localStorage.setItem(SUPPORT_HIDDEN_KEY, String(hidden));
  } catch {
    // storage unavailable (private mode etc.): the dismissal just won't persist
  }
}

export function SponsorButton() {
  const [open, setOpen] = useState(false);
  const { data: preferences } = usePreferences();
  const updatePreferences = useUpdatePreferences();

  // Owner of the dismissal state: the server preference once the preferences
  // document has loaded (logged in), otherwise the guest localStorage snapshot.
  const hidden = preferences
    ? Boolean(preferences.supportHidden)
    : readLocalSupportHidden();

  if (hidden) return null;

  const handleDontShowAgain = () => {
    if (preferences) {
      updatePreferences.mutate({ supportHidden: true });
    } else {
      writeLocalSupportHidden(true);
    }
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Support Sonarly"
        aria-label="Support Sonarly"
        className={cn(
          'flex h-9 w-9 items-center justify-center rounded-full text-primary transition',
          'hover:bg-surface-container-high',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          'touch-48',
        )}
      >
        <Icon name="heart" size={20} />
      </button>

      <Dialog
        
        
        title="Support Sonarly"
        className="max-w-md"
        footer={
          <div className="flex items-center justify-between gap-3">
            <LinkButton href={SPONSOR_URL} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap">
              Open sponsors
            </LinkButton>
            <div className="flex items-center gap-2">
              <Button variant="ghost" className="whitespace-nowrap" onPress={handleDontShowAgain}>
                Don&apos;t show again
              </Button>
              <Button variant="ghost" className="whitespace-nowrap" onPress={() => setOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        } isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (() => setOpen(false))(); } }} >
        <p className="text-sm text-on-surface-variant">
          If Sonarly is useful to you, consider sponsoring the project on GitHub.
          Your support helps keep development going.
        </p>
      </Dialog>
    </>
  );
}
