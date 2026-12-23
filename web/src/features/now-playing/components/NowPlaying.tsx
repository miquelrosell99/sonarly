import { lazy, Suspense } from 'react';
import { Link } from 'wouter';
import type { User } from '../../../types';
import { Icon } from '../../../components/ui/kit/Icon.js';
import { Dialog } from '../../../components/ui/kit/Dialog.js';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '../../../components/ui/kit/Tabs.js';
import { ExplicitTitle } from '../../entities/ExplicitTitle.js';
import { FavoriteRatingGroup } from '../../entities/FavoriteRatingGroup.js';
import { QueuePanelSkeleton } from '../../shell/Skeletons.js';
import { useNowPlaying, type NowPlayingTab } from '../stores/nowPlayingStore.js';
import { usePlayer } from '../../../stores/playerStore.js';
import { useDominantColor } from '../../../hooks/useDominantColor.js';
import { useSongInteraction } from '../../../hooks/useSongInteraction.js';
import { NowPlayingCover } from './NowPlayingCover.js';
import { TransportControls } from './TransportControls.js';
import { LyricsPanel } from './LyricsPanel.js';

// Audit F19 (plan P8): QueuePanel → QueueList → LibraryView → @dnd-kit, and
// this overlay is always mounted — so the static import put drag-and-drop in
// the entry chunk. Lazy-loading the panel keeps dnd-kit (and the whole queue
// list) out of first paint; it only loads when the queue tab is shown.
const QueuePanel = lazy(() =>
  import('./QueuePanel.js').then((m) => ({ default: m.QueuePanel })),
);

interface NowPlayingProps {
  user: User;
}

function GradientBackground({ coverArtUrl }: { coverArtUrl?: string }) {
  const dominantColor = useDominantColor(coverArtUrl);
  return (
    <div
      className="absolute inset-0 transition-colors duration-700"
      style={{
        background: dominantColor
          ? `radial-gradient(circle at 30% 40%, ${dominantColor} 0%, transparent 50%), radial-gradient(circle at 80% 20%, ${dominantColor} 0%, transparent 40%), hsl(var(--md-sys-color-background))`
          : 'hsl(var(--md-sys-color-background))',
      }}
    />
  );
}

export function NowPlaying({ user }: NowPlayingProps) {
  const isOpen = useNowPlaying((state) => state.isOpen);
  const activeTab = useNowPlaying((state) => state.activeTab);
  const close = useNowPlaying((state) => state.close);
  const setActiveTab = useNowPlaying((state) => state.setActiveTab);

  const currentSong = usePlayer((state) => state.currentSong);
  const coverArtUrl = currentSong?.coverArt ? `/api/cover-art/${currentSong.coverArt}` : undefined;
  const updateCurrentSong = usePlayer((state) => state.updateCurrentSong);

  const { starred, rating, setFavorite, setRating } = useSongInteraction(
    currentSong?.id,
    { starred: currentSong?.starred, rating: currentSong?.rating },
  );

  const handleFavorite = async (nextStarred: boolean) => {
    await setFavorite(nextStarred);
    updateCurrentSong({ starred: nextStarred });
  };

  const handleRate = async (nextRating?: number) => {
    await setRating(nextRating);
    updateCurrentSong({ rating: nextRating });
  };

  if (!isOpen) return null;
  if (!currentSong) return null;

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(next) => { if (!next) close(); }}
      title="Now Playing"
      variant="bare"
      aria-label="Now Playing"
      className="now-playing-enter flex"
    >
      <GradientBackground coverArtUrl={coverArtUrl} />
      <div className="absolute inset-0 bg-background/90 backdrop-blur-xl" />

      <button
        type="button"
        onClick={close}
        aria-label="Close Now Playing"
        className="absolute left-6 top-6 z-10 inline-flex h-12 w-12 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Icon name="chevron-down" size={24} />
      </button>

      <div className="now-playing-content relative z-0 h-full min-h-0 w-full overflow-y-auto pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid w-full max-w-xl grid-cols-1 gap-6 px-4 pb-8 pt-20 sm:gap-8 sm:px-6 md:h-full md:min-h-0 md:max-w-7xl md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:items-center md:gap-12 md:p-12">
          {/* Left: cover + metadata */}
          <div className="flex min-w-0 flex-col items-center gap-5 text-center md:justify-center md:gap-6">
            <NowPlayingCover
              coverArt={currentSong.albumCoverArt ?? currentSong.coverArt}
              alt={`Cover art for ${currentSong.title}`}
              className="max-w-[min(62vw,240px)] sm:max-w-[300px] md:max-w-[min(420px,44vh)]"
            />
            <div className="w-full min-w-0 space-y-1.5">
              <h2
                className="line-clamp-2 break-words font-display text-2xl font-semibold leading-tight text-on-surface sm:text-3xl"
                title={currentSong.title}
              >
                <ExplicitTitle
                  explicit={currentSong.explicit}
                  blur={user.blurExplicitTitles === true}
                >
                  <Link
                    href={`/tracks/${currentSong.id}`}
                    onClick={() => close()}
                    className="transition hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {currentSong.title}
                  </Link>
                </ExplicitTitle>
              </h2>
              <p className="truncate text-lg text-on-surface-variant" title={currentSong.artistName || 'Unknown artist'}>
                {currentSong.artistId ? (
                  <Link
                    href={`/artists/${currentSong.artistId}`}
                    onClick={() => close()}
                    className="transition hover:text-on-surface hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {currentSong.artistName || 'Unknown artist'}
                  </Link>
                ) : (
                  currentSong.artistName || 'Unknown artist'
                )}
              </p>
              {(currentSong.albumName || currentSong.year) && (
                <p
                  className="truncate text-sm text-on-surface-variant/70"
                  title={[currentSong.albumName, currentSong.year].filter(Boolean).join(' · ')}
                >
                  {currentSong.albumId && currentSong.albumName ? (
                    <Link
                      href={`/albums/${currentSong.albumId}`}
                      onClick={() => close()}
                      className="transition hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {currentSong.albumName}
                    </Link>
                  ) : (
                    currentSong.albumName
                  )}
                  {currentSong.albumName && currentSong.year && (
                    <span aria-hidden="true" className="mx-1.5">
                      ·
                    </span>
                  )}
                  {currentSong.year && (
                    <Link
                      href={`/years/${currentSong.year}`}
                      onClick={() => close()}
                      className="transition hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {currentSong.year}
                    </Link>
                  )}
                </p>
              )}
            </div>
            <FavoriteRatingGroup
              starred={starred}
              onToggleFavorite={() => handleFavorite(!starred)}
              rating={rating}
              onRate={handleRate}
            />
            <TransportControls />
          </div>

          <div className="flex h-[58vh] min-h-[320px] min-w-0 flex-col overflow-hidden rounded-card border border-outline/50 bg-surface/80 backdrop-blur-xl md:h-full md:min-h-0">
            <Tabs
              selectedKey={activeTab}
              onSelectionChange={(key) => setActiveTab(key as NowPlayingTab)}
              className="flex h-full min-h-0 flex-col"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline/50 px-3 py-2.5 sm:px-4">
                <TabList aria-label="Now playing panels" className="max-w-full flex-wrap gap-1 rounded-input border border-outline/50 bg-background/60 p-1">
                  <Tab id="queue" className="min-h-12 gap-2 rounded-input px-4">
                    <Icon name="playlist-music" size={16} />
                    Queue
                  </Tab>
                  <Tab id="lyrics" className="min-h-12 gap-2 rounded-input px-4">
                    <Icon name="text" size={16} />
                    Lyrics
                  </Tab>
                </TabList>
              </div>
              <TabPanels className="min-h-0 flex-1 pt-0">
                <TabPanel id={activeTab} className="h-full min-h-0 overflow-y-auto overflow-x-hidden p-4">
                  {activeTab === 'queue' ? (
                    <Suspense fallback={<QueuePanelSkeleton />}>
                      <QueuePanel user={user} />
                    </Suspense>
                  ) : (
                    <LyricsPanel user={user} activeTab={activeTab} />
                  )}
                </TabPanel>
              </TabPanels>
            </Tabs>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
