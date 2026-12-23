import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Icon, type IconName } from '../../components/ui/kit/Icon.js';
import { Button } from '../../components/ui/kit/Button.js';
import { Menu, MenuItem, MenuTrigger, MenuPopover, MenuSeparator, SubmenuTrigger } from '../../components/ui/kit/Menu.js';
import { api } from '../../lib/api.js';
import { cn } from '../../lib/cn.js';
import { usePlayer, type PlayerSong } from '../../stores/playerStore.js';
import { useNotification } from '../../contexts/NotificationContext.js';
import { formatDateShortMonth } from '../../lib/formatDate.js';

interface TrackActionsMenuProps {
  song: PlayerSong | null;
}

interface ActionEntry {
  id: string;
  label: string;
  icon: IconName;
  isActive?: boolean;
  onAction: () => void;
}

const SLEEP_MINUTE_OPTIONS = [5, 10, 15, 30, 45, 60];

export function TrackActionsMenu({ song }: TrackActionsMenuProps) {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { notify } = useNotification();
  const sleepTimer = usePlayer((state) => state.sleepTimer);
  const setSleepTimer = usePlayer((state) => state.setSleepTimer);
  const clearSleepTimer = usePlayer((state) => state.clearSleepTimer);

  const timerActive = sleepTimer.mode !== 'off';

  const saveQueueAsPlaylist = async () => {
    const { queue } = usePlayer.getState();
    if (queue.length === 0) return;
    const name = `Queue — ${formatDateShortMonth(new Date())}`;
    try {
      await api('/playlists', {
        method: 'POST',
        body: JSON.stringify({ name, songIds: queue.map((track) => track.id) }),
      });
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      notify(`Saved queue as "${name}"`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save queue', 'error');
    }
  };

  const navigationItems: ActionEntry[] = !song
    ? []
    : [
        ...(song.albumId
          ? [{ id: 'album', label: 'Go to album', icon: 'album' as IconName, onAction: () => setLocation(`/albums/${song.albumId}`) }]
          : []),
        ...(song.artistEntries && song.artistEntries.length > 0
          ? song.artistEntries.map((artist) => ({
              id: `artist-${artist.id}`,
              label: `Go to ${artist.name}`,
              icon: 'account-music' as IconName,
              onAction: () => setLocation(`/artists/${artist.id}`),
            }))
          : song.artistId
            ? [{ id: 'artist', label: 'Go to artist', icon: 'account-music' as IconName, onAction: () => setLocation(`/artists/${song.artistId}`) }]
            : []),
      ];

  const mainItems: ActionEntry[] = [
    ...navigationItems,
    { id: 'save-queue', label: 'Save queue as playlist', icon: 'playlist-plus', onAction: () => { void saveQueueAsPlaylist(); } },
  ];

  const timerItems: ActionEntry[] = [
    { id: 'off', label: 'Off', icon: 'close', isActive: sleepTimer.mode === 'off', onAction: clearSleepTimer },
    ...SLEEP_MINUTE_OPTIONS.map((minutes): ActionEntry => ({
      id: `${minutes}`,
      label: `${minutes} minutes`,
      icon: 'timer-outline',
      onAction: () => setSleepTimer(minutes),
    })),
    {
      id: 'endOfTrack',
      label: 'End of track',
      icon: 'timer-sand',
      isActive: sleepTimer.mode === 'endOfTrack',
      onAction: () => setSleepTimer('endOfTrack'),
    },
  ];

  const label = timerActive ? 'More actions (sleep timer active)' : 'More actions';

  return (
    <MenuTrigger>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        isDisabled={!song}
        className={cn('h-10 w-10 rounded-full', timerActive ? 'text-primary' : 'text-on-surface-variant')}
      >
        <Icon name={timerActive ? 'timer-outline' : 'dots-horizontal'} size={18} />
      </Button>
      <MenuPopover placement="top end" aria-label="Track actions" className="w-56">
        <Menu aria-label="Track actions">
          {mainItems.map((item) => (
            <MenuItem key={item.id} id={item.id} onAction={item.onAction}>
              <Icon name={item.icon} size={18} className="text-on-surface-variant" />
              {item.label}
            </MenuItem>
          ))}
          <MenuSeparator />
          <SubmenuTrigger>
            <MenuItem id="sleep-timer" textValue="Sleep timer">
              <Icon name="timer-outline" size={18} className="text-on-surface-variant" />
              Sleep timer
            </MenuItem>
            <MenuPopover placement="right top" aria-label="Sleep timer" className="w-48">
              <Menu aria-label="Sleep timer">
                {timerItems.map((item) => (
                  <MenuItem
                    key={item.id}
                    id={item.id}
                    onAction={item.onAction}
                    className={cn(item.isActive && 'text-primary')}
                  >
                    <Icon name={item.icon} size={18} className={cn('text-on-surface-variant', item.isActive && 'text-primary')} />
                    {item.label}
                    {item.isActive && <Icon name="check" size={16} className="ml-auto text-primary" />}
                  </MenuItem>
                ))}
              </Menu>
            </MenuPopover>
          </SubmenuTrigger>
        </Menu>
      </MenuPopover>
    </MenuTrigger>
  );
}
