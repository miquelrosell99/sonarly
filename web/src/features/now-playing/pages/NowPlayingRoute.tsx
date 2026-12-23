import { useEffect, useMemo, useRef } from 'react';
import { useLocation, useParams } from 'wouter';
import type { User } from '../../../types';
import { getShareToken, withShareToken } from '../../../lib/shareToken.js';
import { songFromPlaylistEntry } from '../../../lib/entityMappers.js';
import { PageState } from '../../shell/PageState.js';
import { EntityDetailSkeleton } from '../../shell/Skeletons.js';
import { usePlaylist } from '../../../hooks/usePlaylist.js';
import { useSongsList } from '../../../hooks/useLibraryLists.js';
import { useAlbumDetail, useSongDetail } from '../../../hooks/useEntityDetails.js';
import { useLibraryStore } from '../../../stores/libraryStore.js';
import { usePlayer, type PlayerSong, type QueueContext } from '../../../stores/playerStore.js';
import { useNowPlaying } from '../stores/nowPlayingStore.js';
import type { UnderlayParams } from '../../../lib/types.js';
import { PlaylistDetail } from '../../playlists/pages/PlaylistDetail.js';
import { GuestPlaylist } from '../../playlists/pages/GuestPlaylist.js';
import { Album } from '../../albums/pages/Album.js';
import { Genre } from '../../genres/pages/Genre.js';
import { Composer } from '../../composers/pages/Composer.js';
import { Label } from '../../labels/pages/Label.js';
import { HomePage } from '../../home/pages/HomePage.js';

const CONTEXTS = ['playlist', 'album', 'genre', 'composer', 'label'] as const;

// Overlay route, Immich-style. Three shapes:
//   /now-playing/<context>/<contextId>/<songId> — context page underneath
//   /now-playing/<songId>                       — lone track, Home underneath
//   /now-playing                                — safety net, Home underneath
// The URL stays while the overlay is open (updated as tracks change) and
// closing the overlay returns to the page the user came from (or the context
// page / home for direct visits).
//
// Context songs resolve through the shared react-query cache — the same
// detail/list keys the underlay pages consume — so a cold deep link fetches
// the context exactly once for both the queue and the underlay (P5/F25), and
// the album branch reads the real `{album, songs}` response shape (F4).
export function NowPlayingRoute({ user }: { user: User | null }) {
  const params = useParams<{ context?: string; contextId?: string; songId?: string }>();
  const context = params.context;
  const contextId = params.contextId ? decodeURIComponent(params.contextId) : '';
  const songId = params.songId;
  const hasContext = context !== undefined && (CONTEXTS as readonly string[]).includes(context);

  const [, setLocation] = useLocation();
  const playQueue = usePlayer((state) => state.playQueue);
  const queue = usePlayer((state) => state.queue);
  const queueContext = usePlayer((state) => state.queueContext);
  const currentSong = usePlayer((state) => state.currentSong);
  const isOpen = useNowPlaying((state) => state.isOpen);
  const openNowPlaying = useNowPlaying((state) => state.open);
  const returnPath = useNowPlaying((state) => state.returnPath);
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  const wasOpenRef = useRef(false);
  const shareToken = getShareToken();
  const isGuest = Boolean(shareToken);

  const encodedId = encodeURIComponent(contextId);
  const contextPath =
    context === 'album' ? `/albums/${contextId}`
    : context === 'genre' ? `/genres/${encodedId}`
    : context === 'composer' ? `/composers/${encodedId}`
    : context === 'label' ? `/labels/${encodedId}`
    : `/playlists/${contextId}`;

  // FF5: the player store already materializes the queue (persisted across
  // refresh). When it covers this URL, refreshing the overlay must not
  // re-download the whole context (up to 2×500 rows) to rebuild it — derive
  // the queue from the store instead. Only a queue that cannot resolve the
  // URL (cold deep link, or the referenced song is gone) lazily resolves the
  // single referenced context.
  const storeQueueCoversUrl = hasContext
    ? queueContext?.type === context &&
      queueContext.id === contextId &&
      queue.length > 0 &&
      (songId === undefined || queue.some((song) => song.id === songId))
    : false;

  // The underlay pages read their :id from wouter params, which only exist on
  // their own routes — mounted under /now-playing/... they arrived
  // param-starved and rendered "not found" forever (guests saw exactly
  // that). Thread the raw contextId explicitly; `fetchEnabled` mirrors the
  // disabled-while-covered logic above: while the player store covers the
  // URL the covered page stays silent (zero-request refresh), and guests —
  // who never get an overlay covering the page — always fetch.
  const underlay: UnderlayParams | undefined = hasContext
    ? { id: params.contextId ?? '', fetchEnabled: !storeQueueCoversUrl || isGuest }
    : undefined;

  // Resolve the context through the same queries the underlay pages use. All
  // of them are disabled while the store covers the URL (zero requests) and
  // outside their context type (id undefined / enabled false).
  const needsResolution = hasContext && !storeQueueCoversUrl;
  const filterKey =
    context === 'genre' ? 'genre'
    : context === 'composer' ? 'composer'
    : context === 'label' ? 'label'
    : undefined;
  const playlistQuery = usePlaylist(context === 'playlist' && needsResolution ? contextId : undefined);
  const albumQuery = useAlbumDetail(context === 'album' && needsResolution ? contextId : undefined);
  const filterSongsQuery = useSongsList(
    { libraryId: selectedLibraryId, ...(filterKey ? { [filterKey]: contextId } : {}) },
    needsResolution && filterKey !== undefined,
  );
  // Lone-track deep link: only fetched when the store queue cannot serve it.
  const loneSongStoreIndex = hasContext || !songId ? -1 : queue.findIndex((song) => song.id === songId);
  const songQuery = useSongDetail(!hasContext && loneSongStoreIndex < 0 ? songId : undefined);

  const contextSongs: PlayerSong[] | null = useMemo(() => {
    if (!needsResolution) return null;
    if (context === 'playlist') {
      const playlist = playlistQuery.data;
      if (!playlist) return null;
      // Row-level entries widen to full Songs via the shared mapper; Song is
      // directly assignable to PlayerSong (audit F17 — no more casts).
      return playlist.entries.map(songFromPlaylistEntry);
    }
    if (context === 'album') {
      // F4: the wire shape is {album, songs}; the songs ride the top level.
      return albumQuery.data ? albumQuery.data.songs : null;
    }
    // keepPreviousData would hand us the previous context's songs while the
    // new key loads — never build a queue from placeholder data.
    if (filterSongsQuery.isPlaceholderData) return null;
    return filterSongsQuery.data ? filterSongsQuery.data.songs : null;
  }, [needsResolution, context, playlistQuery.data, albumQuery.data, filterSongsQuery.data, filterSongsQuery.isPlaceholderData]);

  const resolutionError = needsResolution
    ? context === 'playlist'
      ? playlistQuery.error
      : context === 'album'
        ? albumQuery.error
        : filterSongsQuery.error
    : null;

  const resolvedSongs: PlayerSong[] | null = hasContext
    ? storeQueueCoversUrl
      ? queue
      : contextSongs
    : null;

  // The overlay may drive side effects (playback start, URL sync, close
  // hand-back) only once the context is resolved — or immediately when the
  // store already covers the URL / there is no context at all.
  const ready = hasContext
    ? storeQueueCoversUrl || resolvedSongs !== null || resolutionError !== null
    : true;

  // Start playback when the URL targets something the store doesn't already
  // hold, then open the overlay (the guest shell has no overlay — playback
  // shows in the player bar).
  //
  // Repositioning is gated on the URL TARGET changing (deep link, back/
  // forward navigation), not on currentSong differing from it: under an
  // already-handled target, a currentSong drift is playback progression
  // (track end, skip, error-advance) that the URL-sync effect below adopts.
  // Re-queueing on every drift made those two effects ping-pong
  // playQueue/setLocation with stale closures until React aborted the tree
  // with "Maximum update depth exceeded" (error #185) on any track change
  // while /now-playing/<songId> was open.
  const handledTargetRef = useRef<string | null>(null);
  useEffect(() => {
    const targetKey = hasContext ? `${context}|${contextId}|${songId ?? ''}` : (songId ?? null);
    const targetChanged = handledTargetRef.current !== targetKey;
    if (hasContext) {
      if (!resolvedSongs) return;
      if (resolvedSongs.length === 0) return;
      // Adopt the URL target on every pass, including when no reposition is
      // needed: a drift of currentSong under an adopted target is playback
      // progression (track end, skip, error-advance) that the URL-sync effect
      // below adopts. Repositioning on every drift made those two effects
      // ping-pong playQueue/setLocation with stale closures until React
      // aborted the tree with "Maximum update depth exceeded" (error #185)
      // on any track change while /now-playing was open.
      handledTargetRef.current = targetKey;
      const startIndex = Math.max(0, resolvedSongs.findIndex((song) => song.id === songId));
      // Settled means "playing the song this URL resolves to under this
      // context" — not "playing songId": a bad deep link (songId absent from
      // the context) falls back to the first song, and comparing against the
      // raw songId would keep re-triggering playQueue forever, resetting
      // playback each pass (P7 deferral).
      const alreadyPlaying =
        currentSong?.id === resolvedSongs[startIndex]?.id &&
        queueContext?.type === context &&
        queueContext.id === contextId;
      if (!alreadyPlaying && targetChanged) {
        playQueue(resolvedSongs, startIndex, false, { type: context as QueueContext['type'], id: contextId });
      }
    } else if (songId) {
      // Lone-track link: adopt the URL target whenever it changes; play just
      // that song, repositioning within the persisted queue if the store
      // already holds it instead of re-fetching it.
      if (targetChanged) {
        handledTargetRef.current = targetKey;
        if (currentSong?.id !== songId) {
          if (loneSongStoreIndex >= 0) {
            playQueue(queue, loneSongStoreIndex, false, undefined);
          } else if (songQuery.data) {
            playQueue([songQuery.data.song], 0, false, undefined);
          } else {
            handledTargetRef.current = null;
            return;
          }
        }
      }
    }
    if (currentSong && !isGuest) openNowPlaying();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasContext, context, contextId, songId, storeQueueCoversUrl, resolvedSongs, loneSongStoreIndex, songQuery.data, queue, queueContext, currentSong?.id]);

  // Keep the URL in sync as tracks change while the overlay is open.
  useEffect(() => {
    if (!ready || !isOpen) return;
    if (hasContext) {
      if (!currentSong || currentSong.id === songId) return;
      if (queueContext?.type !== context || queueContext.id !== contextId) return;
      setLocation(`/now-playing/${context}/${encodedId}/${currentSong.id}`, { replace: true });
    } else if (songId && currentSong && currentSong.id !== songId) {
      setLocation(`/now-playing/${currentSong.id}`, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSong?.id]);

  // Closing the overlay returns to where the user came from (or the context
  // page / home for direct visits). The hand-back is a push navigation that
  // must restore the underlying page's scroll position, not reset it — the
  // one-shot flag tells the scroll-restoration hook to treat it like a pop
  // (audit F8).
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      return;
    }
    if (ready && wasOpenRef.current) {
      const fallback = hasContext ? withShareToken(contextPath) : '/home';
      useNowPlaying.getState().setSuppressNextReset(true);
      setLocation(returnPath ?? fallback);
      useNowPlaying.getState().setReturnPath(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, ready]);

  const nothingToPlay =
    hasContext && !storeQueueCoversUrl && contextSongs !== null && contextSongs.length === 0;
  const routeError = resolutionError?.message ?? songQuery.error?.message ?? (nothingToPlay ? 'Nothing to play here.' : null);
  const resolutionPending = hasContext && !ready;

  if (routeError) {
    return <PageState error={routeError}>{null}</PageState>;
  }

  if (resolutionPending) {
    return <PageState loading loadingSkeleton={<EntityDetailSkeleton />}>{null}</PageState>;
  }

  if (hasContext) {
    if (context === 'playlist') {
      return isGuest ? <GuestPlaylist underlay={underlay} /> : <PlaylistDetail user={user} underlay={underlay} />;
    }
    if (context === 'genre') return <Genre user={user} underlay={underlay} />;
    if (context === 'composer') return <Composer underlay={underlay} />;
    if (context === 'label') return <Label underlay={underlay} />;
    return user ? <Album user={user} underlay={underlay} /> : <PageState error="Sign in to view this album">{null}</PageState>;
  }
  return user ? <HomePage user={user} /> : <PageState error="Sign in to play tracks">{null}</PageState>;
}
