import { useEffect, useRef, useState } from 'react';
import { cn } from '../../../lib/cn.js';
import { Icon, type IconName } from '../../../components/ui/kit/Icon.js';
import { Checkbox } from '../../../components/ui/kit/Checkbox.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { Popover } from '../../../components/ui/kit/Popover.js';
import { usePreferences, useUpdatePreferences } from '../../../hooks/usePreferences.js';
import { AUTO_DJ_EXCLUDE_WINDOWS } from '../../../types/index.js';
import type { AutoDjExcludeWindow, AutoDjMode } from '../../../types/index.js';

interface AutoDjTunePopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
}

const modeOptions: { value: AutoDjMode; label: string; icon: IconName }[] = [
  { value: 'similar', label: 'Similar', icon: 'account-music' },
  { value: 'random', label: 'Random', icon: 'shuffle' },
  { value: 'smart', label: 'Smart', icon: 'brain' },
];

const excludeWindowLabels: Record<AutoDjExcludeWindow, string> = {
  '24h': '24 hours',
  '7d': '7 days',
  '30d': '30 days',
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function AutoDjTunePopover({ anchorRef, open, onClose }: AutoDjTunePopoverProps) {
  const { data: preferences } = usePreferences();
  const updatePreferences = useUpdatePreferences();

  const mode = preferences?.autoDjMode ?? 'smart';
  const batchSize = preferences?.autoDjBatchSize ?? 10;
  const excludeWindow = preferences?.autoDjExcludeWindow ?? '24h';
  const preferFavorites = preferences?.autoDjPreferFavorites ?? false;
  const discovery = preferences?.autoDjDiscovery ?? 50;

  const [batchInput, setBatchInput] = useState(String(batchSize));
  const [discoveryInput, setDiscoveryInput] = useState(discovery);
  const discoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setBatchInput(String(batchSize)), [batchSize]);
  useEffect(() => setDiscoveryInput(discovery), [discovery]);
  useEffect(() => {
    return () => {
      if (discoveryTimerRef.current) clearTimeout(discoveryTimerRef.current);
    };
  }, []);

  const discoveryLabel =
    discoveryInput <= 33 ? 'Familiar' : discoveryInput >= 67 ? 'Adventurous' : 'Balanced';

  const onDiscoveryChange = (value: number) => {
    setDiscoveryInput(value);
    if (discoveryTimerRef.current) clearTimeout(discoveryTimerRef.current);
    discoveryTimerRef.current = setTimeout(() => {
      updatePreferences.mutate({ autoDjDiscovery: value });
    }, 400);
  };

  const commitBatchSize = () => {
    const next = Number(batchInput);
    if (!Number.isFinite(next)) {
      setBatchInput(String(batchSize));
      return;
    }
    const clamped = clamp(Math.round(next), 1, 50);
    setBatchInput(String(clamped));
    if (clamped !== batchSize) updatePreferences.mutate({ autoDjBatchSize: clamped });
  };

  return (
    <Popover
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      triggerRef={anchorRef}
      placement="top end"
      offset={8}
      aria-label="Auto DJ settings"
      className="flex w-[min(19rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-popover bg-popover text-popover-foreground shadow-popover"
    >
      <div className="flex items-center justify-between border-b border-outline px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-on-surface">
          <Icon name="record-player" size={14} className="text-primary" />
          Auto DJ
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Auto DJ settings"
          className="-m-2 inline-flex h-12 w-12 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="max-h-[60vh] space-y-4 overflow-y-auto p-3">
        <div>
          <span className="mb-1.5 block text-xs font-medium text-on-surface-variant">Mode</span>
          <div className="inline-flex w-full overflow-hidden rounded-input border border-outline" role="group" aria-label="Auto DJ mode">
            {modeOptions.map((option) => {
              const selected = mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => updatePreferences.mutate({ autoDjMode: option.value })}
                  aria-pressed={selected}
                  className={cn(
                    'inline-flex min-h-12 flex-1 items-center justify-center gap-1 px-2 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    selected
                      ? 'bg-surface-container-high font-medium text-primary'
                      : 'bg-surface text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
                  )}
                >
                  <Icon name={option.icon} size={13} />
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="autodj-tune-discovery" className="mb-1 block text-xs font-medium text-on-surface-variant">
            Discovery
          </label>
          <input
            id="autodj-tune-discovery"
            type="range"
            min={0}
            max={100}
            step={1}
            value={discoveryInput}
            aria-valuetext={discoveryLabel}
            onChange={(e) => onDiscoveryChange(Number(e.target.value))}
            className="slider w-full cursor-pointer transition"
            style={{ '--slider-fill': `${discoveryInput}%` } as React.CSSProperties}
          />
          <div className="mt-1 flex justify-between text-3xs text-on-surface-variant">
            <span>Familiar</span>
            <span aria-hidden="true">{discoveryLabel}</span>
            <span>Adventurous</span>
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-on-surface-variant">Exclude recently played</span>
          <div className="inline-flex w-full overflow-hidden rounded-input border border-outline" role="group" aria-label="Exclude recently played window">
            {AUTO_DJ_EXCLUDE_WINDOWS.map((window) => {
              const selected = excludeWindow === window;
              return (
                <button
                  key={window}
                  type="button"
                  onClick={() => updatePreferences.mutate({ autoDjExcludeWindow: window })}
                  aria-pressed={selected}
                  className={cn(
                    'inline-flex min-h-12 flex-1 items-center justify-center px-2 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    selected
                      ? 'bg-surface-container-high font-medium text-primary'
                      : 'bg-surface text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
                  )}
                >
                  {excludeWindowLabels[window]}
                </button>
              );
            })}
          </div>
        </div>

        <Checkbox
          id="autodj-tune-favorites"
          isSelected={preferFavorites}
          onChange={(checked) => updatePreferences.mutate({ autoDjPreferFavorites: checked })}
          label="Prefer favorites"
        />

        <div>
          <label htmlFor="autodj-tune-batch" className="mb-1 block text-xs font-medium text-on-surface-variant">
            Batch size
          </label>
          <Input
            id="autodj-tune-batch"
            type="number"
            min={1}
            max={50}
            value={batchInput}
            onChange={(e) => setBatchInput(e.target.value)}
            onBlur={commitBatchSize}
            className="w-full"
          />
          <p className="mt-1 text-3xs text-on-surface-variant">How many tracks each refill adds.</p>
        </div>
      </div>
    </Popover>
  );
}
