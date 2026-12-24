import { Card } from '@/components/ui/kit/Card';
import { Select } from '@/components/ui/kit/Select';
import { Slider } from '@/components/ui/kit/Slider';
import { Switch } from '@/components/ui/kit/Switch';
import { useLocalStorage } from '@/lib/useLocalStorage';
import './Settings.css';

type PlaybackPrefs = {
  gapless: boolean;
  normalizeVolume: boolean;
  crossfadeEnabled: boolean;
  crossfadeSeconds: number;
  quality: string;
};

const DEFAULTS: PlaybackPrefs = {
  gapless: true,
  normalizeVolume: true,
  crossfadeEnabled: false,
  crossfadeSeconds: 5,
  quality: 'flac',
};

export function PlaybackSettings() {
  const [prefs, setPrefs] = useLocalStorage<PlaybackPrefs>('sonarly-playback-prefs:v1', DEFAULTS);
  const update = (patch: Partial<PlaybackPrefs>) => setPrefs((prev) => ({ ...prev, ...patch }));

  return (
    <div className="settings-section">
      <Card padding="comfortable" className="settings-card">
        <div className="settings-card__header">
          <h2 className="settings-card__title">Transitions and loudness</h2>
        </div>
        <Switch
          label="Gapless playback"
          description="Play consecutive album tracks without silence between them"
          isSelected={prefs.gapless}
          onChange={(v) => update({ gapless: v })}
        />
        <hr className="settings-divider" />
        <Switch
          label="Normalize volume"
          description="Balance perceived loudness across tracks from different masters"
          isSelected={prefs.normalizeVolume}
          onChange={(v) => update({ normalizeVolume: v })}
        />
        <hr className="settings-divider" />
        <Switch
          label="Crossfade"
          description="Blend the end of one song into the beginning of the next"
          isSelected={prefs.crossfadeEnabled}
          onChange={(v) => update({ crossfadeEnabled: v })}
        />
        <Slider
          label="Crossfade duration"
          value={prefs.crossfadeSeconds}
          minValue={1}
          maxValue={12}
          isDisabled={!prefs.crossfadeEnabled}
          onChange={(v) => update({ crossfadeSeconds: v })}
          formatValue={(v) => `${v} s`}
        />
      </Card>

      <Card padding="comfortable" className="settings-card">
        <div className="settings-card__header">
          <h2 className="settings-card__title">Audio quality</h2>
        </div>
        <Select
          label="Streaming quality"
          value={prefs.quality}
          onChange={(v) => update({ quality: v })}
          options={[
            { id: 'flac', label: 'Lossless FLAC (original file)' },
            { id: 'aac', label: 'High quality AAC 256 kbps' },
            { id: 'opus', label: 'Data saver Opus 192 kbps' },
          ]}
        />
      </Card>
    </div>
  );
}
