import { Card } from '@/components/ui/kit/Card';
import { SegmentedControl } from '@/components/ui/kit/SegmentedControl';
import { SwatchPicker } from '@/components/ui/kit/SwatchPicker';
import { APPEARANCE_ACCENTS } from '@/styles/generated/appearance-meta';
import { useAppearance } from '@/lib/appearanceContext';
import type { AccentId, AppearanceMode } from '@/lib/appearance';
import './Settings.css';

export function AppearanceSettings() {
  const { mode, accent, setMode, setAccent } = useAppearance();

  return (
    <div className="settings-section">
      <Card padding="comfortable" className="settings-card">
        <div className="settings-card__header">
          <h2 className="settings-card__title">Theme</h2>
        </div>
        <SegmentedControl
          label="Theme mode"
          value={mode}
          onChange={(value) => setMode(value as AppearanceMode)}
          options={[
            { id: 'light', label: 'Light' },
            { id: 'dark', label: 'Dark' },
            { id: 'oled', label: 'OLED' },
            { id: 'system', label: 'Auto' },
          ]}
        />
      </Card>

      <Card padding="comfortable" className="settings-card">
        <div className="settings-card__header">
          <h2 className="settings-card__title">Accent</h2>
          <p className="settings-card__desc">One signal color for primary actions and active indicators</p>
        </div>
        <SwatchPicker
          label="Accent color"
          value={accent}
          onChange={(value) => setAccent(value as AccentId)}
          options={APPEARANCE_ACCENTS}
        />
      </Card>
    </div>
  );
}
