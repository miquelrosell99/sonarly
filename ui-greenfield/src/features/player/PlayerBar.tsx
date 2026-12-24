import { useEffect } from 'react';
import { Button } from '@/components/ui/kit/Button';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { Icon } from '@/components/ui/kit/Icon';
import { Link } from '@/components/ui/kit/Link';
import { ListRow } from '@/components/ui/kit/ListRow';
import { Menu } from '@/components/ui/kit/Menu';
import { Modal } from '@/components/ui/kit/Modal';
import { Slider } from '@/components/ui/kit/Slider';
import { ToggleButton } from '@/components/ui/kit/ToggleButton';
import { useToast } from '@/components/ui/kit/Toast';
import { formatDuration, formatTrackCount } from '@/features/library/domain/format';
import { useCatalog, useFavorites, useToggleFavorite } from '@/features/library/api/catalogQueries';
import { selectCurrentTrack, usePlayerStore } from '@/stores/playerStore';
import './PlayerBar.css';

export function PlayerBar() {
  const { queue, currentIndex, isPlaying, positionSec, volume, isMuted, shuffle, repeat, isQueueOpen } = usePlayerStore();
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const prev = usePlayerStore((s) => s.prev);
  const seek = usePlayerStore((s) => s.seek);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const playAtQueueIndex = usePlayerStore((s) => s.playAtQueueIndex);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const restoreToQueue = usePlayerStore((s) => s.restoreToQueue);
  const clearQueue = usePlayerStore((s) => s.clearQueue);
  const setQueueOpen = usePlayerStore((s) => s.setQueueOpen);

  const currentTrack = usePlayerStore(selectCurrentTrack);
  const { data: catalog } = useCatalog();
  const { favorites } = useFavorites();
  const toggleFavorite = useToggleFavorite();
  const { pushToast } = useToast();

  const hasTrack = Boolean(currentTrack);
  const fallback = catalog ? catalog.albums[0]?.tracks ?? [] : [];

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => usePlayerStore.getState().tick(), 1000);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const isFav = currentTrack ? favorites.includes(currentTrack.id) : false;

  return (
    <section className="playerbar" aria-label="Playback">
      <div className="playerbar__grid">
        <div className="playerbar__now">
          {currentTrack ? (
            <>
              <img className="playerbar__cover" src={currentTrack.coverUrl} alt="" width={48} height={48} />
              <div className="playerbar__now-text">
                <Link href={`/albums/${currentTrack.albumId}`} variant="quiet" className="playerbar__title">{currentTrack.title}</Link>
                <Link href={`/artists/${currentTrack.artistId}`} className="playerbar__artist">{currentTrack.artistName}</Link>
              </div>
              <ToggleButton
                className="playerbar__fav"
                variant="ghost"
                size="icon"
                isSelected={isFav}
                aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                onChange={() => toggleFavorite.mutate(currentTrack.id)}
              >
                <Icon name="heart" size={18} />
              </ToggleButton>
            </>
          ) : (
            <div className="playerbar__idle">
              <span className="playerbar__idle-icon" aria-hidden="true"><Icon name="music" size={20} /></span>
              <div className="playerbar__now-text">
                <span className="playerbar__title">Nothing playing</span>
                <span className="playerbar__artist">Choose an album to start listening</span>
              </div>
            </div>
          )}
        </div>

        <div className="playerbar__center">
          <div className="playerbar__transport">
            <ToggleButton
              className="playerbar__secondary-transport"
              variant="ghost"
              size="icon"
              isSelected={shuffle}
              aria-label={shuffle ? 'Turn shuffle off' : 'Turn shuffle on'}
              onChange={toggleShuffle}
            >
              <Icon name="shuffle" size={18} />
            </ToggleButton>
            <Button variant="ghost" size="icon" isDisabled={!hasTrack} onPress={prev} aria-label="Previous track">
              <Icon name="skipBack" size={20} filled />
            </Button>
            <Button
              variant="primary"
              size="lg"
              className="playerbar__play"
              onPress={() => togglePlay(fallback)}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              <Icon name={isPlaying ? 'pause' : 'play'} size={20} filled />
            </Button>
            <Button variant="ghost" size="icon" isDisabled={!hasTrack} onPress={next} aria-label="Next track">
              <Icon name="skipForward" size={20} filled />
            </Button>
            <ToggleButton
              className="playerbar__secondary-transport"
              variant="ghost"
              size="icon"
              isSelected={repeat !== 'off'}
              aria-label={repeat === 'one' ? 'Repeat one track (click to cycle)' : repeat === 'all' ? 'Repeat all (click to cycle)' : 'Repeat off (click to cycle)'}
              onChange={cycleRepeat}
            >
              <Icon name={repeat === 'one' ? 'repeatOne' : 'repeat'} size={18} />
            </ToggleButton>
          </div>
          <div className="playerbar__seek">
            <span className="playerbar__time">{formatDuration(positionSec)}</span>
            <Slider
              compact
              label="Playback position"
              showLabel={false}
              minValue={0}
              maxValue={currentTrack?.durationSec ?? 100}
              value={hasTrack ? positionSec : 0}
              onChange={seek}
              isDisabled={!hasTrack}
            />
            <span className="playerbar__time">{formatDuration(currentTrack?.durationSec ?? 0)}</span>
          </div>
        </div>

        <div className="playerbar__extras">
          <Button variant="ghost" size="icon" className="playerbar__mute" onPress={toggleMute} aria-label={isMuted ? 'Unmute' : 'Mute'}>
            <Icon name={isMuted || volume === 0 ? 'volumeMuted' : 'volume'} size={18} />
          </Button>
          <Slider
            compact
            label="Volume"
            showLabel={false}
            className="playerbar__volume"
            value={isMuted ? 0 : volume}
            onChange={setVolume}
          />
          <ToggleButton
            variant="ghost"
            size="icon"
            isSelected={isQueueOpen}
            aria-label="Play queue"
            onChange={setQueueOpen}
          >
            <Icon name="listMusic" size={20} />
          </ToggleButton>
        </div>
      </div>

      <Modal
        isOpen={isQueueOpen}
        onOpenChange={setQueueOpen}
        title="Play queue"
        size="lg"
        footer={(
          <>
            <Button variant="ghost" isDisabled={queue.length === 0} onPress={clearQueue}>Clear queue</Button>
            <Button variant="outline" onPress={() => setQueueOpen(false)}>Close</Button>
          </>
        )}
      >
        <p className="playerbar__queue-count">{formatTrackCount(queue.length)}</p>
        {queue.length === 0 ? (
          <EmptyState
            icon="listMusic"
            title="Your queue is empty"
            description="Play an album or add tracks to hear them in order."
            actionLabel="Browse albums"
            onAction={() => setQueueOpen(false)}
          />
        ) : (
          <ol className="playerbar__queue-list">
            {queue.map((item, index) => (
              <li key={item.queueId} className="playerbar__queue-li">
                <ListRow
                  active={index === currentIndex}
                  leading={
                    <Button
                      variant={index === currentIndex && isPlaying ? 'default' : 'ghost'}
                      size="icon"
                      aria-label={`Play ${item.track.title}`}
                      onPress={() => playAtQueueIndex(index)}
                    >
                      <Icon name={index === currentIndex && isPlaying ? 'pause' : 'play'} size={16} />
                    </Button>
                  }
                  title={
                    <span className="playerbar__queue-title">
                      {item.track.title}
                      {index === currentIndex ? <span className="playerbar__queue-now"> · Now playing</span> : null}
                    </span>
                  }
                  metadata={item.track.artistName}
                  trailing={(
                    <>
                      <span className="playerbar__time">{formatDuration(item.track.durationSec)}</span>
                      <Menu
                        label={`Queue options for ${item.track.title}`}
                        trigger={<Button variant="ghost" size="icon" aria-label={`Options for ${item.track.title}`}><Icon name="more" size={18} /></Button>}
                        items={[
                          {
                            id: 'remove',
                            label: 'Remove from queue',
                            icon: 'trash',
                            isDestructive: true,
                            onAction: () => {
                              removeFromQueue(item.queueId);
                              pushToast({
                                title: `Removed “${item.track.title}” from queue`,
                                actionLabel: 'Undo',
                                onAction: () => restoreToQueue(item, index),
                              });
                            },
                          },
                        ]}
                      />
                    </>
                  )}
                />
              </li>
            ))}
          </ol>
        )}
      </Modal>
    </section>
  );
}
