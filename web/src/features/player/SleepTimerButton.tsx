import { useEffect, useState } from 'react';
import { Icon } from '../../components/ui/kit/Icon.js';
import { Button } from '../../components/ui/kit/Button.js';
import { Menu, MenuTrigger, MenuPopover, type MenuActionSection } from '../../components/ui/kit/Menu.js';
import { cn } from '../../lib/cn.js';
import { usePlayer } from '../../stores/playerStore.js';

const MINUTE_OPTIONS = [5, 10, 15, 30, 45, 60];

function formatRemaining(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function SleepTimerButton() {
  const sleepTimer = usePlayer((state) => state.sleepTimer);
  const setSleepTimer = usePlayer((state) => state.setSleepTimer);
  const clearSleepTimer = usePlayer((state) => state.clearSleepTimer);

  const [now, setNow] = useState(() => Date.now());

  const active = sleepTimer.mode !== 'off';

  useEffect(() => {
    if (sleepTimer.mode !== 'minutes') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sleepTimer.mode]);

  const remainingSeconds = sleepTimer.mode === 'minutes'
    ? Math.max(0, Math.ceil((sleepTimer.endsAt - now) / 1000))
    : null;

  const label = sleepTimer.mode === 'minutes'
    ? `Sleep timer: ${formatRemaining(remainingSeconds ?? 0)} remaining`
    : sleepTimer.mode === 'endOfTrack'
      ? 'Sleep timer: end of track'
      : 'Sleep timer';

  const sections: MenuActionSection[] = [
    {
      items: [
        { id: 'off', label: 'Off', isActive: sleepTimer.mode === 'off', onAction: clearSleepTimer },
        ...MINUTE_OPTIONS.map((minutes) => ({
          id: `${minutes}`,
          label: `${minutes} minutes`,
          onAction: () => setSleepTimer(minutes),
        })),
        {
          id: 'endOfTrack',
          label: 'End of track',
          isActive: sleepTimer.mode === 'endOfTrack',
          onAction: () => setSleepTimer('endOfTrack'),
        },
      ],
    },
  ];

  return (
    <MenuTrigger>
      <Button
        variant="ghost"
        aria-label={label}
        className={cn(
          'h-10 min-w-10 gap-1 rounded-full px-2',
          active
            ? 'bg-primary-container text-on-primary-container hover:bg-primary-container'
            : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
        )}
      >
        <Icon
          name={sleepTimer.mode === 'endOfTrack' ? 'timer-sand' : 'timer-outline'}
          size={18}
        />
        {remainingSeconds !== null && (
          <span className="font-mono text-xs">{formatRemaining(remainingSeconds)}</span>
        )}
      </Button>
      <MenuPopover placement="top end" aria-label="Sleep timer" className="w-44">
        <Menu aria-label="Sleep timer" sections={sections} />
      </MenuPopover>
    </MenuTrigger>
  );
}
