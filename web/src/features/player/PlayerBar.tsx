import { lazy, memo, Suspense, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import type { AutoDjMode, User } from '../../types';
import { Icon } from '../../components/ui/Icon.js';
import { CoverArt } from '../../features/entities/CoverArt.js';
import { FavoriteButton, StarRating } from '../../features/entities/ActionButtons.js';
import { ItemContextMenu } from '../../features/entities/ItemContextMenu.js';
import { ControlButton, PlayPauseButton, Slider } from './PlayerControls.js';
import { ExplicitTitle } from '../../features/entities/ExplicitTitle.js';
import { TrackActionsMenu } from '../../features/entities/TrackActionsMenu.js';
import { usePlayer, type PlayerSong } from '../../stores/playerStore.js';
import { useSongInteraction } from '../../hooks/useSongInteraction.js';
import { usePreferences, useUpdatePreferences } from '../../hooks/usePreferences.js';
import { useNowPlaying } from '../../features/now-playing/stores/nowPlayingStore.js';
import { getShareToken } from '../../lib/shareToken.js';
import { PLAYER_BAR_HEIGHT } from '../../lib/playerBarHeight.js';
import { AutoDjTunePopover } from '../../features/now-playing/components/AutoDjTunePopover.js';

// Audit F19 (plan P8): importing QueueModal through the now-playing barrel
// drags QueueList → LibraryView → @dnd-kit into the entry chunk (first paint,
// /login included). The lazy import keeps dnd-kit behind a dynamic import
// that only fires when the footer renders for a signed-in user; the
// chunk-graph check in scripts/bundle-budget.mjs fails the build if the
// eager edge ever comes back.
const QueueModal = lazy(() =>
  import('../now-playing/components/QueueModal.js').then((m) => ({ default: m.QueueModal })),
);

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Opens the Now Playing overlay through the /now-playing/... route so the URL
// carries the queue context (back-button/refresh/share friendly).
function useOpenNowPlaying(song: PlayerSong | null) {
  const queueContext = usePlayer((state) => state.queueContext);
  const [location, setLocation] = useLocation();

  return () => {
    // Share-link guests carry ?shareToken= in the URL; every in-app
    // navigation must preserve it or the guest route gate bounces to /login.
    const token = getShareToken();
    const shareSuffix = token ? `?shareToken=${encodeURIComponent(token)}` : '';
    // Remember where the user is so closing the overlay can return there.
    useNowPlaying.getState().setReturnPath(location);
    // The overlay covers the page without unmounting it: the URL swap must
    // not reset the underlying page's scroll position (audit F8) — the
    // one-shot flag makes the scroll-restoration hook treat this push like
    // a pop.
    useNowPlaying.getState().setSuppressNextReset(true);
    if (queueContext && song) {
      setLocation(`/now-playing/${queueContext.type}/${encodeURIComponent(queueContext.id)}/${song.id}${shareSuffix}`);
    } else if (song) {
      setLocation(`/now-playing/${song.id}${shareSuffix}`);
    } else {
      setLocation(`/now-playing${shareSuffix}`);
    }
  };
}

interface TrackInfoProps {
  song: PlayerSong | null;
  blur: boolean;
}

// Audit F20 (plan P8): memoized cover/metadata leaf. Its props only change
// when the track (or the explicit-title blur preference) changes, so the
// per-tick progress reconcile and every other PlayerBar re-render skip it.
const TrackInfo = memo(function TrackInfo({ song, blur }: TrackInfoProps) {
  const handleOpenNowPlaying = useOpenNowPlaying(song);

  return (
    <div className="flex w-full min-w-0 items-center gap-3 md:w-auto">
      {song ? (
        <>
          <button
            type="button"
            onClick={handleOpenNowPlaying}
            aria-label="Open Now Playing"
            className="h-14 w-14 shrink-0 overflow-hidden rounded-item transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <CoverArt
              coverArt={song.albumCoverArt ?? song.coverArt}
              alt={`Cover art for ${song.title}`}
              iconSize={20}
            />
          </button>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-on-surface">
              <ExplicitTitle
                explicit={song.explicit}
                blur={blur}
                className="truncate"
              >
                {song.title}
              </ExplicitTitle>
              {song.addedByAutoDj && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary/70">
                  <Icon name="mdi-robot" size={12} />
                  Auto DJ
                </span>
              )}
            </div>
            {(song.albumName || song.year) && (
              <div className="truncate text-xs text-on-surface-variant">
                {song.albumName && (
                  song.albumId ? (
                    <Link
                      href={`/albums/${song.albumId}`}
                      className="transition hover:opacity-70"
                    >
                      {song.albumName}
                    </Link>
                  ) : (
                    <span>{song.albumName}</span>
                  )
                )}
                {song.albumName && song.year && (
                  <span aria-hidden="true" className="mx-1">
                    ·
                  </span>
                )}
                {song.year && (
                  <Link
                    href={`/years/${song.year}`}
                    className="transition hover:opacity-70"
                  >
                    {song.year}
                  </Link>
                )}
              </div>
            )}
            <div className="truncate text-xs text-on-surface-variant">
              {song.artistEntries && song.artistEntries.length > 0 ? (
                song.artistEntries.map((artist, index) => (
                  <span key={artist.id}>
                    <Link
                      href={`/artists/${artist.id}`}
                      className="transition hover:opacity-70"
                    >
                      {artist.name}
                    </Link>
                    {index < song.artistEntries!.length - 1 && ', '}
                  </span>
                ))
              ) : song.artistId ? (
                <Link
                  href={`/artists/${song.artistId}`}
                  className="transition hover:opacity-70"
                >
                  {song.artistName || 'Unknown artist'}
                </Link>
              ) : (
                song.artistName || 'Unknown artist'
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-item bg-surface-container-high">
            <Icon name="mdi-music" size={20} className="text-on-surface-variant" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-on-surface">Not playing</div>
            <div className="text-xs text-on-surface-variant">Select a track to start</div>
          </div>
        </>
      )}
    </div>
  );
});

// Audit F20 (plan P8): <audio> timeupdate fires ~4×/s during playback.
// Subscribing in this leaf row confines each per-tick reconcile to the
// progress subtree instead of the whole footer.
function SeekProgress({ disabled }: { disabled: boolean }) {
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const currentSong = usePlayer((state) => state.currentSong);
  const seek = usePlayer((state) => state.seek);

  const displayDuration = duration || currentSong?.duration || 0;
  const displayTime = Math.min(currentTime, displayDuration);

  return (
    <div className="flex w-full max-w-md items-center gap-2">
      <span className="w-9 text-right font-mono text-xs text-on-surface-variant">
        {formatTime(displayTime)}
      </span>
      <Slider
        min={0}
        max={displayDuration || 1}
        step={0.1}
        value={displayTime}
        onChange={seek}
        disabled={disabled}
        ariaLabel="Seek"
        ariaValueText={`${formatTime(displayTime)} of ${formatTime(displayDuration)}`}
      />
      <span className="w-9 font-mono text-xs text-on-surface-variant">
        {formatTime(displayDuration)}
      </span>
    </div>
  );
}

interface PlayerBarProps {
  user?: User;
}

export function PlayerBar({ user }: PlayerBarProps) {
  const currentSong = usePlayer((state) => state.currentSong);
  const status = usePlayer((state) => state.status);
  const volume = usePlayer((state) => state.volume);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const updateCurrentSong = usePlayer((state) => state.updateCurrentSong);

  const togglePlay = usePlayer((state) => state.togglePlay);
  const previous = usePlayer((state) => state.previous);
  const next = usePlayer((state) => state.next);
  const setVolume = usePlayer((state) => state.setVolume);
  const toggleShuffle = usePlayer((state) => state.toggleShuffle);
  const cycleRepeat = usePlayer((state) => state.cycleRepeat);

  const { starred, rating, setFavorite, setRating } = useSongInteraction(
    currentSong?.id,
    { starred: currentSong?.starred, rating: currentSong?.rating },
  );

  const { data: preferences } = usePreferences();
  const autoDjEnabled = preferences?.autoDjEnabled ?? false;
  const autoDjMode = preferences?.autoDjMode ?? 'smart';
  const updatePreferences = useUpdatePreferences();

  const isPlaying = status === 'playing';
  const hasTrack = currentSong !== null;

  const handleFavorite = async (nextStarred: boolean) => {
    await setFavorite(nextStarred);
    updateCurrentSong({ starred: nextStarred });
  };

  const handleRate = async (nextRating?: number) => {
    await setRating(nextRating);
    updateCurrentSong({ rating: nextRating });
  };

  const handleToggleAutoDj = () => {
    updatePreferences.mutate({ autoDjEnabled: !autoDjEnabled });
  };

  const djModeItems: { id: AutoDjMode; label: string; icon: string }[] = [
    { id: 'similar', label: 'Similar', icon: 'mdi-account-music' },
    { id: 'random', label: 'Random', icon: 'mdi-shuffle' },
    { id: 'smart', label: 'Smart', icon: 'mdi-brain' },
  ];

  const [autoDjTuneOpen, setAutoDjTuneOpen] = useState(false);
  const autoDjAnchorRef = useRef<HTMLButtonElement>(null);

  return (
    <footer className="relative shrink-0 select-none overflow-hidden border-t border-outline bg-background pb-[env(safe-area-inset-bottom)]">
      {/* Ambient wash from the currently playing cover art */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          background:
            'linear-gradient(to top, var(--now-playing-color, transparent) 0%, transparent 70%)',
        }}
      />

      <div
        className="relative z-10 flex flex-col gap-3 px-4 py-3 md:grid md:grid-cols-3 md:items-center md:gap-4"
        style={{ minHeight: PLAYER_BAR_HEIGHT }}
      >
        {/* Left: cover + metadata */}
        <TrackInfo song={currentSong} blur={user?.blurExplicitTitles === true} />

        {/* Center: transport controls + progress */}
        <div className="flex w-full min-w-0 flex-col items-center gap-1 md:w-auto">
          <div className="flex flex-wrap items-center justify-center gap-1">
            <ControlButton onClick={toggleShuffle} label="Shuffle" active={shuffle}>
              <Icon name="mdi-shuffle" size={18} />
            </ControlButton>

            <ControlButton onClick={previous} label="Previous" disabled={!hasTrack}>
              <Icon name="mdi-skip-previous" size={22} />
            </ControlButton>

            <PlayPauseButton isPlaying={isPlaying} disabled={!hasTrack} onClick={togglePlay} />

            <ControlButton onClick={next} label="Next" disabled={!hasTrack}>
              <Icon name="mdi-skip-next" size={22} />
            </ControlButton>

            <ControlButton onClick={cycleRepeat} label={`Repeat: ${repeat}`} active={repeat !== 'off'}>
              <Icon name={repeat === 'one' ? 'mdi-repeat-once' : 'mdi-repeat'} size={18} />
            </ControlButton>
          </div>

          <SeekProgress disabled={!hasTrack} />
        </div>

        {/* Right: favorite + rating paired on one row; DJ + queue beside them; more + volume below */}
        <div className="flex w-full min-w-0 flex-row flex-wrap items-center justify-between gap-2 md:w-auto md:flex-col md:items-end md:justify-center md:gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <FavoriteButton
              starred={starred}
              onClick={() => handleFavorite(!starred)}
              label={starred ? 'Remove favorite' : 'Add favorite'}
              disabled={!hasTrack}
            />
            <fieldset disabled={!hasTrack} aria-label="Rating" className="m-0 hidden border-0 p-0 disabled:cursor-not-allowed disabled:opacity-40 lg:block">
              <StarRating
                rating={rating}
                onRate={hasTrack ? handleRate : () => {}}
              />
            </fieldset>
            <ItemContextMenu
              sections={[
                {
                  items: djModeItems.map((mode) => ({
                    id: mode.id,
                    label: mode.label,
                    icon: mode.icon,
                    active: autoDjMode === mode.id,
                    onClick: () => updatePreferences.mutate({ autoDjMode: mode.id }),
                  })),
                },
                {
                  items: [
                    {
                      id: 'tune',
                      label: 'Tune Auto DJ…',
                      icon: 'mdi-cog',
                      onClick: () => setAutoDjTuneOpen(true),
                    },
                  ],
                },
              ]}
              anchorToTrigger
              placement="top-end"
            >
              <ControlButton
                ref={autoDjAnchorRef}
                onClick={handleToggleAutoDj}
                label={`Auto DJ: ${autoDjEnabled ? 'on' : 'off'}`}
                active={autoDjEnabled}
              >
                <Icon name="mdi-record-player" size={18} />
              </ControlButton>
            </ItemContextMenu>
            <AutoDjTunePopover
              anchorRef={autoDjAnchorRef}
              open={autoDjTuneOpen}
              onClose={() => setAutoDjTuneOpen(false)}
            />
            {user && (
              <Suspense fallback={null}>
                <QueueModal user={user} />
              </Suspense>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TrackActionsMenu song={currentSong} />
            <ControlButton
              onClick={() => setVolume(volume > 0 ? 0 : 1)}
              label={volume > 0 ? 'Mute' : 'Unmute'}
            >
              <Icon name={volume > 0 ? 'mdi-volume-high' : 'mdi-volume-mute'} size={18} />
            </ControlButton>
            <Slider
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={setVolume}
              ariaLabel="Volume"
              className="hidden w-14 lg:block"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
