import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { User } from '../../../types';
import { cn } from '../../../lib/cn.js';
import { Icon } from '../../../components/ui/kit/Icon.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { api } from '../../../lib/api.js';
import { usePlayer } from '../../../stores/playerStore.js';
import { FetchLyricsModal } from '../../edit-entity/FetchLyricsModal.js';
import { normalizeSyncedLyrics } from '../../../lib/syncedLyrics.js';
import type { NowPlayingTab } from '../stores/nowPlayingStore.js';

// Audit F29 (plan P8 step 5): the editor (~600 LOC, owns an audio preview)
// sat in the entry chunk because this panel is always mounted with the
// overlay. Lazy-loading keeps it out of first paint; the chunk only loads
// when an admin first opens the editor.
const SyncedLyricsEditor = lazy(() =>
  import('../../songs/components/SyncedLyricsEditor.js').then((m) => ({ default: m.SyncedLyricsEditor })),
);

interface LyricsPanelProps {
  user: User;
  activeTab?: NowPlayingTab;
}

function findActiveLine(lines: { time: number; text: string }[], currentTime: number): number {
  if (lines.length === 0 || lines[0].time > currentTime) return -1;
  let index = 0;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].time <= currentTime) {
      index = i;
    } else {
      break;
    }
  }
  return index;
}

export function LyricsPanel({ user, activeTab = 'lyrics' }: LyricsPanelProps) {
  const currentSong = usePlayer((state) => state.currentSong);
  const currentTime = usePlayer((state) => state.currentTime);
  const seek = usePlayer((state) => state.seek);
  const [mode, setMode] = useState<'dynamic' | 'static'>('dynamic');
  const [autoScroll, setAutoScroll] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [fetchOpen, setFetchOpen] = useState(false);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const songId = currentSong?.id;
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['lyrics', songId],
    queryFn: async () => {
      const res = await api<{
        lyrics?: { lyrics?: string; syncedLyrics?: { time: number; text: string }[] | string };
      }>(`/songs/${songId}/lyrics`);
      return res.lyrics ?? {};
    },
    enabled: activeTab === 'lyrics' && !!songId,
    staleTime: 60_000,
  });

  // v2 can deliver syncedLyrics as a raw string; normalize before rendering.
  const syncedLyrics = normalizeSyncedLyrics(data?.syncedLyrics);
  const plainLyrics = data?.lyrics;

  const editorModal = editorOpen && currentSong ? (
    <Suspense fallback={null}>
      <SyncedLyricsEditor
        songId={currentSong.id}
        title={currentSong.title}
        artistName={currentSong.artistName}
        duration={currentSong.duration}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          setEditorOpen(false);
          if (songId) {
            queryClient.invalidateQueries({ queryKey: ['lyrics', songId] });
          }
        }}
      />
    </Suspense>
  ) : null;

  const fetchModal = currentSong ? (
    <FetchLyricsModal
      open={fetchOpen}
      songId={currentSong.id}
      title={currentSong.title}
      artistName={currentSong.artistName}
      albumName={currentSong.albumName}
      duration={currentSong.duration}
      currentLyrics={plainLyrics}
      currentSyncedLyrics={syncedLyrics}
      onClose={() => setFetchOpen(false)}
      onApply={async (patch) => {
        if (!songId) return;
        await api(`/songs/${songId}/lyrics`, {
          method: 'PUT',
          body: JSON.stringify({
            lyrics: patch.lyrics,
            syncedLyrics: patch.syncedLyrics,
          }),
        });
        queryClient.setQueryData<{ lyrics?: string; syncedLyrics?: { time: number; text: string }[] }>(
          ['lyrics', songId],
          (old) => ({ ...old, lyrics: patch.lyrics, syncedLyrics: patch.syncedLyrics }),
        );
        await refetch();
        setFetchOpen(false);
      }}
    />
  ) : null;

  const lyricsMaskStyle = {
    maskImage: 'linear-gradient(to bottom, transparent, black 1rem, black calc(100% - 1rem), transparent)',
    WebkitMaskImage: 'linear-gradient(to bottom, transparent, black 1rem, black calc(100% - 1rem), transparent)',
  };

  const activeIndex = useMemo(() => {
    if (!syncedLyrics || mode !== 'dynamic') return -1;
    return findActiveLine(syncedLyrics, currentTime);
  }, [syncedLyrics, currentTime, mode]);

  const scrollActiveLineToCenter = () => {
    if (mode !== 'dynamic' || activeIndex < 0) return;
    const line = lineRefs.current[activeIndex];
    const container = containerRef.current;
    if (line && container) {
      const containerRect = container.getBoundingClientRect();
      const lineRect = line.getBoundingClientRect();
      const desired = container.scrollTop + lineRect.top - containerRect.top - containerRect.height / 2 + lineRect.height / 2;
      if (typeof container.scrollTo === 'function') {
        const prefersReducedMotion =
          typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        container.scrollTo({ top: desired, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      }
    }
  };

  useEffect(() => {
    if (!autoScroll) return;
    scrollActiveLineToCenter();
  }, [activeIndex, mode, autoScroll]);

  useEffect(() => {
    if (!autoScroll) return;
    scrollActiveLineToCenter();
  }, [autoScroll]);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-on-surface-variant">
        <Icon name="loading" size={24} className="animate-spin motion-reduce:animate-none" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-on-surface-variant">
        <p className="text-sm">Could not load lyrics.</p>
        <Button variant="ghost" className="text-xs" onPress={() => refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  const hasLyrics = !!(syncedLyrics?.length || plainLyrics);

  if (!hasLyrics) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-on-surface-variant">
        <Icon name="text" size={48} />
        <p className="text-sm">No lyrics for this track.</p>
        <p className="max-w-xs text-xs text-on-surface-variant/70">
          Once added, synced lyrics highlight in time with the music.
        </p>
        {user.isAdmin && (
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => setEditorOpen(true)} className="text-sm text-primary hover:underline">
              Add lyrics
            </button>
            <button type="button" onClick={() => setFetchOpen(true)} className="text-sm text-primary hover:underline">
              Fetch lyrics
            </button>
          </div>
        )}
        {editorModal}
        {fetchModal}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {user.isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setEditorOpen(true)}
                aria-label="Edit lyrics"
                className="inline-flex h-12 items-center gap-1 rounded-full px-3 text-xs font-medium text-on-surface-variant transition hover:bg-surface-container-high"
              >
                <Icon name="pencil" size={14} />
                Edit lyrics
              </button>
              <button
                type="button"
                onClick={() => setFetchOpen(true)}
                aria-label="Fetch lyrics"
                className="inline-flex h-12 items-center gap-1 rounded-full px-3 text-xs font-medium text-on-surface-variant transition hover:bg-surface-container-high"
              >
                <Icon name="cloud-download-outline" size={14} />
                Fetch lyrics
              </button>
            </>
          )}
          {mode === 'dynamic' && (
            <button
              type="button"
              onClick={() => setAutoScroll((prev) => !prev)}
              aria-label="Auto-scroll lyrics"
              aria-pressed={autoScroll}
              className={cn(
                'inline-flex h-12 w-12 items-center justify-center rounded-full transition',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                autoScroll
                  ? 'bg-primary-container text-on-primary-container'
                  : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              )}
            >
              <Icon name="arrow-collapse-vertical" size={14} />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 rounded-full border border-outline p-1">
          <button
            type="button"
            onClick={() => setMode('dynamic')}
            aria-label="Dynamic lyrics"
            aria-pressed={mode === 'dynamic'}
            className={cn(
              'inline-flex min-h-12 items-center gap-1 rounded-full px-3 text-xs font-medium transition',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              mode === 'dynamic' ? 'bg-primary-container text-on-primary-container' : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
            )}
          >
            <Icon name="sync" size={14} />
            Dynamic
          </button>
          <button
            type="button"
            onClick={() => setMode('static')}
            aria-label="Static lyrics"
            aria-pressed={mode === 'static'}
            className={cn(
              'inline-flex min-h-12 items-center gap-1 rounded-full px-3 text-xs font-medium transition',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              mode === 'static' ? 'bg-primary-container text-on-primary-container' : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
            )}
          >
            <Icon name="text" size={14} />
            Static
          </button>
        </div>
      </div>

      {mode === 'dynamic' && syncedLyrics && syncedLyrics.length > 0 ? (
        <div ref={containerRef} className="flex-1 overflow-y-auto overflow-x-hidden pr-2" style={lyricsMaskStyle}>
          <div className="space-y-4 py-8">
            {syncedLyrics.map((line, index) => {
              const isActive = index === activeIndex;
              const distance = activeIndex < 0 ? 0 : Math.abs(index - activeIndex);
              return (
                <button
                  key={index}
                  ref={(el) => { lineRefs.current[index] = el; }}
                  type="button"
                  onClick={() => seek(line.time)}
                  title="Seek to this line"
                  className={cn(
                    'mx-auto block w-full max-w-prose break-words px-2 text-center text-lg leading-relaxed transition duration-300',
                    'cursor-pointer hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                    isActive
                      ? 'scale-105 font-semibold text-primary'
                      : activeIndex < 0
                        ? 'text-on-surface-variant'
                        : distance === 1
                          ? 'text-on-surface-variant/80'
                          : distance === 2
                            ? 'text-on-surface-variant/60'
                            : 'text-on-surface-variant/40'
                  )}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
        </div>
      ) : mode === 'dynamic' && plainLyrics ? (
        <div className="flex h-full flex-col">
          <div className="flex flex-col items-center gap-1 px-4 pb-2 pt-1 text-center text-on-surface-variant">
            <p className="text-xs">Plain lyrics — not time-synced</p>
            {user.isAdmin && (
              <button type="button" onClick={() => setEditorOpen(true)} className="text-sm text-primary hover:underline">
                Sync lyrics to enable dynamic mode
              </button>
            )}
          </div>
          <div ref={containerRef} className="flex-1 overflow-y-auto overflow-x-hidden px-2" style={lyricsMaskStyle}>
            <p className="mx-auto max-w-prose whitespace-pre-wrap break-words py-4 text-center leading-relaxed text-on-surface">
              {plainLyrics}
            </p>
          </div>
          {editorModal}
          {fetchModal}
        </div>
      ) : (
        <div ref={containerRef} className="flex-1 overflow-y-auto overflow-x-hidden px-2" style={lyricsMaskStyle}>
          <p className="mx-auto max-w-prose whitespace-pre-wrap break-words py-4 text-center leading-relaxed text-on-surface">
            {syncedLyrics ? syncedLyrics.map((line) => line.text).join('\n') : plainLyrics}
          </p>
        </div>
      )}
      {editorModal}
      {fetchModal}
    </div>
  );
}
