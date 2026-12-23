import { useEffect, useState } from 'react';
import { notify } from '../../../contexts/NotificationContext.js';
import type { ReplayGainMode } from '../../../types';
import { usePreferences, useUpdatePreferences } from '../../../hooks/usePreferences.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { Label } from '../../../components/ui/kit/Label.js';
import { Select } from '../../../components/ui/kit/Select.js';
import { SettingsCard } from './SettingsCard.js';

export function PlaybackReplayGainCard() {
  const { data: preferences, isLoading, isError, error } = usePreferences();
  const updatePreferences = useUpdatePreferences();

  const [mode, setMode] = useState<ReplayGainMode>('off');
  const [preamp, setPreamp] = useState('0');
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!preferences) return;
    setMode(preferences.replayGainMode ?? 'off');
    setPreamp(String(preferences.replayGainPreampDb ?? 0));
  }, [preferences?.replayGainMode, preferences?.replayGainPreampDb]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaved(false);
    const trimmed = preamp.trim();
    const parsed = trimmed === '' ? NaN : Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < -15 || parsed > 15) {
      setFormError('Preamp must be a number between -15 and 15 dB.');
      return;
    }
    try {
      await updatePreferences.mutateAsync({ replayGainMode: mode, replayGainPreampDb: parsed });
      setSaved(true);
      notify('ReplayGain settings saved.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save ReplayGain settings');
    }
  };

  return (
    <SettingsCard
      icon="volume-high"
      title="ReplayGain"
      description="Even out loudness differences between tracks and albums."
    >
      <form onSubmit={handleSubmit} className="@container space-y-6" noValidate>
        <p className="text-sm text-on-surface-variant">
          Uses ReplayGain tags written into your files; Sonarly never edits tags on disk. Track mode keeps
          individual songs at a consistent level, album mode keeps each album&apos;s relative dynamics. Takes
          effect immediately on the current song and follows your account on other browsers.
        </p>
        {isLoading && <p className="text-sm text-on-surface-variant" role="status">Loading ReplayGain settings…</p>}
        {isError && (
          <p className="text-sm text-error" role="alert">
            {error instanceof Error ? error.message : 'Failed to load ReplayGain settings'}
          </p>
        )}
        <div className="grid grid-cols-1 gap-6 @md:grid-cols-2">
          <div className="space-y-2">
            <Select
              label="ReplayGain mode"
              options={[{ value: 'off', label: 'Off' }, { value: 'track', label: 'Track' }, { value: 'album', label: 'Album' }]}
              selectedKey={mode}
              onSelectionChange={(value) => {
                setMode(value as ReplayGainMode);
                setSaved(false);
              }}
              isDisabled={isLoading || updatePreferences.isPending}
              id="replay-gain-mode-select"
              className="h-12"
              placeholder="Off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="replay-gain-preamp" className="text-on-surface">Preamp (dB)</Label>
            <Input
              id="replay-gain-preamp"
              variant="boxed"
              type="number"
              min={-15}
              max={15}
              step={0.1}
              inputMode="decimal"
              value={preamp}
              onChange={(e) => {
                setPreamp(e.target.value);
                setFormError(null);
                setSaved(false);
              }}
              disabled={isLoading || updatePreferences.isPending}
              className="h-12"
            />
            <p className="text-xs text-on-surface-variant">-15 to +15 dB. Total adjustment is limited to -30 to +15 dB.</p>
          </div>
        </div>

        {formError && <p className="text-sm text-error" role="alert">{formError}</p>}
        {saved && <p className="text-sm text-on-surface" role="status">ReplayGain settings saved.</p>}

        <Button type="submit" isPending={updatePreferences.isPending} isDisabled={isLoading}>
          Save ReplayGain settings
        </Button>
      </form>
    </SettingsCard>
  );
}
