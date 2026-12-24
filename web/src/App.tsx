import { Router, Route, Switch, useLocation } from 'wouter';
import { Suspense, lazy, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAddToPlaylistStore } from './stores/addToPlaylistStore.js';
import type { User } from './types';
import { Layout } from './features/shell/Layout.js';
import { Login } from './features/auth/pages/Login.js';
import { Signup } from './features/auth/pages/Signup.js';
import { Setup } from './features/setup/pages/Setup.js';
import {
  EntityDetailSkeleton,
  GridPageSkeleton,
  ListPageSkeleton,
  PageSkeleton,
} from './features/shell/Skeletons.js';
import { AdminRefreshProvider } from './features/admin/contexts/AdminRefreshContext.js';
import { useServerEvents } from './hooks/useServerEvents.js';
import { ErrorBoundary, reportClientError } from './features/shell/ErrorBoundary.js';
import { Button } from './components/ui/kit/Button.js';
import { useDelayedVisible } from './hooks/useDelayedVisible.js';
const AddToPlaylistModal = lazy(() => import('./features/playlists/components/AddToPlaylistModal.js').then((m) => ({ default: m.AddToPlaylistModal })));
import { api } from './lib/api.js';
import { getShareToken } from './lib/shareToken.js';
// Lazy so the design bridge fixture stays out of the entry
// chunk (bundle budget) — the route is a CI/visual-QA surface, not user chrome.
const DesignBridgeFixture = lazy(() =>
  import('./test/fixtures/DesignBridgeFixture.js').then((m) => ({ default: m.default })),
);

// FF2: every route is lazy so first paint only downloads the shell + the
// current page. Login/Setup stay static — they are the first paint for
// unauthenticated visitors and are small. Shared chrome (Layout, TopBar,
// PlayerBar, AudioController, NowPlaying overlay) stays in the entry chunk.
function lazyRoute<P extends object>(
  factory: () => Promise<{ default: ComponentType<P> }>,
  fallback: ReactNode,
) {
  // A lazy exotic component IS the component type; the double cast only
  // exists because TS cannot prove it for an unresolved generic P.
  const Component = lazy(factory) as unknown as ComponentType<P>;
  const LazyRoute = (props: P) => (
    <Suspense fallback={<DelayedFallback>{fallback}</DelayedFallback>}>
      <Component {...props} />
    </Suspense>
  );
  return LazyRoute;
}

// Loading choreography: fast chunk loads must not flash a skeleton. The
// fallback stays empty for the first 300 ms and only then paints.
function DelayedFallback({ children }: { children: ReactNode }) {
  const show = useDelayedVisible(true, 300);
  return (
    <div className={show ? undefined : 'invisible'} aria-hidden={!show ? true : undefined} aria-busy={!show ? true : undefined}>
      {children}
    </div>
  );
}

const HomePage = lazyRoute<{ user: User }>(
  () => import('./features/home/pages/HomePage.js').then((m) => ({ default: m.HomePage })),
  <PageSkeleton />,
);
const Tracks = lazyRoute<{ user: User }>(
  () => import('./features/tracks/pages/Tracks.js').then((m) => ({ default: m.Tracks })),
  <ListPageSkeleton />,
);
const Track = lazyRoute<{ user: User }>(
  () => import('./features/tracks/pages/Track.js').then((m) => ({ default: m.Track })),
  <EntityDetailSkeleton />,
);
const SearchResults = lazyRoute<{ user: User }>(
  () => import('./features/search/pages/SearchResults.js').then((m) => ({ default: m.SearchResults })),
  <ListPageSkeleton />,
);
const Playlists = lazyRoute<{}>(
  () => import('./features/playlists/pages/Playlists.js').then((m) => ({ default: m.Playlists })),
  <GridPageSkeleton />,
);
const PlaylistDetail = lazyRoute<{ user: User }>(
  () => import('./features/playlists/pages/PlaylistDetail.js').then((m) => ({ default: m.PlaylistDetail })),
  <EntityDetailSkeleton />,
);
const GuestPlaylist = lazyRoute<{}>(
  () => import('./features/playlists/pages/GuestPlaylist.js').then((m) => ({ default: m.GuestPlaylist })),
  <EntityDetailSkeleton />,
);
const NowPlayingRoute = lazyRoute<{ user: User | null }>(
  () => import('./features/now-playing/pages/NowPlayingRoute.js').then((m) => ({ default: m.NowPlayingRoute })),
  <EntityDetailSkeleton />,
);
const Organize = lazyRoute<{}>(
  () => import('./features/organize/pages/Organize.js').then((m) => ({ default: m.Organize })),
  <PageSkeleton />,
);
const AdminStatus = lazyRoute<{ user: User }>(
  () => import('./features/admin/pages/AdminStatus.js').then((m) => ({ default: m.AdminStatus })),
  <PageSkeleton />,
);
const AdminMedia = lazyRoute<{ user: User }>(
  () => import('./features/admin/pages/AdminMedia.js').then((m) => ({ default: m.AdminMedia })),
  <PageSkeleton />,
);
const AdminUsers = lazyRoute<{ user: User }>(
  () => import('./features/admin/pages/AdminUsers.js').then((m) => ({ default: m.AdminUsers })),
  <PageSkeleton />,
);
const AdminSystemTasks = lazyRoute<{ user: User }>(
  () => import('./features/admin/pages/AdminSystemTasks.js').then((m) => ({ default: m.AdminSystemTasks })),
  <PageSkeleton />,
);
const AdminGenres = lazyRoute<{ user: User }>(
  () => import('./features/admin/pages/AdminGenres.js').then((m) => ({ default: m.AdminGenres })),
  <PageSkeleton />,
);
const AdminLibraries = lazyRoute<{ user: User }>(
  () => import('./features/admin/pages/AdminLibraries.js').then((m) => ({ default: m.AdminLibraries })),
  <PageSkeleton />,
);
const SettingsProfile = lazyRoute<{ user: User; onUserChange: (user: User) => void }>(
  () => import('./features/settings/pages/SettingsProfile.js').then((m) => ({ default: m.SettingsProfile })),
  <PageSkeleton />,
);
const SettingsAppearance = lazyRoute<{}>(
  () => import('./features/settings/pages/SettingsAppearance.js').then((m) => ({ default: m.SettingsAppearance })),
  <PageSkeleton />,
);
const SettingsLibrary = lazyRoute<{}>(
  () => import('./features/settings/pages/SettingsLibrary.js').then((m) => ({ default: m.SettingsLibrary })),
  <PageSkeleton />,
);
const SettingsPlayback = lazyRoute<{}>(
  () => import('./features/settings/pages/SettingsPlayback.js').then((m) => ({ default: m.SettingsPlayback })),
  <PageSkeleton />,
);
const SettingsSidebar = lazyRoute<{}>(
  () => import('./features/settings/pages/SettingsSidebar.js').then((m) => ({ default: m.SettingsSidebar })),
  <PageSkeleton />,
);
const SettingsAbout = lazyRoute<{}>(
  () => import('./features/settings/pages/SettingsAbout.js').then((m) => ({ default: m.SettingsAbout })),
  <PageSkeleton />,
);
const Artists = lazyRoute<{}>(
  () => import('./features/artists/pages/Artists.js').then((m) => ({ default: m.Artists })),
  <GridPageSkeleton />,
);
const Artist = lazyRoute<{ user: User }>(
  () => import('./features/artists/pages/Artist.js').then((m) => ({ default: m.Artist })),
  <EntityDetailSkeleton />,
);
const Albums = lazyRoute<{ user: User }>(
  () => import('./features/albums/pages/Albums.js').then((m) => ({ default: m.Albums })),
  <GridPageSkeleton />,
);
const Album = lazyRoute<{ user: User }>(
  () => import('./features/albums/pages/Album.js').then((m) => ({ default: m.Album })),
  <EntityDetailSkeleton />,
);
const AlbumArtists = lazyRoute<{}>(
  () => import('./features/album-artists/pages/AlbumArtists.js').then((m) => ({ default: m.AlbumArtists })),
  <GridPageSkeleton />,
);
const Genres = lazyRoute<{}>(
  () => import('./features/genres/pages/Genres.js').then((m) => ({ default: m.Genres })),
  <GridPageSkeleton />,
);
const Genre = lazyRoute<{ user: User }>(
  () => import('./features/genres/pages/Genre.js').then((m) => ({ default: m.Genre })),
  <EntityDetailSkeleton />,
);
const Years = lazyRoute<{}>(
  () => import('./features/years/pages/Years.js').then((m) => ({ default: m.Years })),
  <GridPageSkeleton />,
);
const Year = lazyRoute<{}>(
  () => import('./features/years/pages/Year.js').then((m) => ({ default: m.Year })),
  <EntityDetailSkeleton />,
);
const Composers = lazyRoute<{}>(
  () => import('./features/composers/pages/Composers.js').then((m) => ({ default: m.Composers })),
  <ListPageSkeleton />,
);
const Composer = lazyRoute<{}>(
  () => import('./features/composers/pages/Composer.js').then((m) => ({ default: m.Composer })),
  <EntityDetailSkeleton />,
);
const Labels = lazyRoute<{}>(
  () => import('./features/labels/pages/Labels.js').then((m) => ({ default: m.Labels })),
  <ListPageSkeleton />,
);
const Label = lazyRoute<{}>(
  () => import('./features/labels/pages/Label.js').then((m) => ({ default: m.Label })),
  <EntityDetailSkeleton />,
);
const StatisticsPage = lazyRoute<{}>(
  () => import('./features/statistics/pages/StatisticsPage.js').then((m) => ({ default: m.StatisticsPage })),
  <PageSkeleton />,
);

function Redirect({ to }: { to: string }) {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation(to);
  }, [setLocation, to]);
  return null;
}

// Design-bridge fixture (components/shadcn-bridge.md "CI fixture"): mounted
// BEFORE the boot/auth gates so the Playwright computed-style spec can run
// without credentials — and without the API, since an unreachable backend
// otherwise parks the app on the boot-error screen. The branch lives in this
// wrapper so the full app's hooks never run conditionally.
function LazyAddToPlaylistModal() {
  const hasTarget = useAddToPlaylistStore((s) => s.target !== null);
  if (!hasTarget) return null;
  return (
    <Suspense fallback={null}>
      <AddToPlaylistModal />
    </Suspense>
  );
}

export default function App() {
  if (typeof window !== 'undefined' && window.location.pathname === '/__design-bridge-fixture') {
    return (
      <Router>
        <Suspense fallback={null}>
          <Route path="/__design-bridge-fixture" component={DesignBridgeFixture} />
        </Suspense>
      </Router>
    );
  }
  return <AppInner />;
}

function AppInner() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [needsSetup, setNeedsSetup] = useState<boolean | undefined>(undefined);
  const [signupEnabled, setSignupEnabled] = useState(false);
  const [bootError, setBootError] = useState(false);
  const [bootAttempt, setBootAttempt] = useState(0);
  const queryClient = useQueryClient();

  useServerEvents({ enabled: Boolean(user) });

  const AdminRoute = (Component: React.ComponentType<{ user: User }>) => () => (
    <AdminRefreshProvider>
      <Component user={user as User} />
    </AdminRefreshProvider>
  );

  useEffect(() => {
    let cancelled = false;
    setBootError(false);
    Promise.all([
      api<{ needsSetup: boolean; signupEnabled: boolean }>('/setup').catch(() => ({ needsSetup: false, signupEnabled: false })),
      // Use fetch directly so a 401 (logged out) can be told apart from
      // network/server errors, which should not bounce the user to login.
      fetch('/api/me', { credentials: 'include' }).then(async (res) => {
        if (res.status === 401) return null;
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { user: User };
        return data.user;
      }),
    ])
      .then(([setup, me]) => {
        if (cancelled) return;
        setNeedsSetup(setup.needsSetup);
        setSignupEnabled(setup.signupEnabled);
        setUser(me);
      })
      .catch(() => {
        if (!cancelled) setBootError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [bootAttempt]);

  useEffect(() => {
    // A 401 means the session is gone (expiry, logout elsewhere): drop the
    // whole query cache so the next account on this browser profile never
    // sees the previous account's starred flags, ratings, or preferences.
    const handler = () => {
      // Anonymous share-link guests have no session: stray 401s must not clear
      // or strand in-flight public playlist queries.
      if (!user && getShareToken()) return;
      queryClient.clear();
      setUser(null);
    };
    window.addEventListener('sonarly:unauthorized', handler);
    return () => window.removeEventListener('sonarly:unauthorized', handler);
  }, [queryClient, user]);

  useEffect(() => {
    // Log unhandled promise rejections (e.g. fire-and-forget fetches) without
    // surfacing noisy UI for them; render crashes are handled by ErrorBoundary.
    // Both are reported to the server so production-only crashes are visible
    // in the container logs.
    const rejectionHandler = (event: PromiseRejectionEvent) => {
      console.error('Unhandled promise rejection', event.reason);
      const reason = event.reason instanceof Error ? event.reason : new Error(String(event.reason));
      reportClientError(`unhandledrejection: ${reason.message}`, reason.stack);
    };
    const errorHandler = (event: ErrorEvent) => {
      reportClientError(`onerror: ${event.message}`, `${event.filename}:${event.lineno}:${event.colno}`);
    };
    window.addEventListener('unhandledrejection', rejectionHandler);
    window.addEventListener('error', errorHandler);
    return () => {
      window.removeEventListener('unhandledrejection', rejectionHandler);
      window.removeEventListener('error', errorHandler);
    };
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target.isContentEditable ||
        target instanceof HTMLImageElement ||
        target.getAttribute('role') === 'img' ||
        target.closest('a') !== null
      ) {
        return;
      }
      e.preventDefault();
    };
    document.addEventListener('contextmenu', handler);
    return () => document.removeEventListener('contextmenu', handler);
  }, []);

  useEffect(() => {
    const isInsideDropZone = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return target.closest('[data-upload-drop-zone]') !== null;
    };

    const preventDefault = (e: DragEvent) => {
      if (isInsideDropZone(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    };

    document.addEventListener('dragover', preventDefault);
    document.addEventListener('drop', preventDefault);
    return () => {
      document.removeEventListener('dragover', preventDefault);
      document.removeEventListener('drop', preventDefault);
    };
  }, []);

  if (bootError) {
    return (
      <div
        role="alert"
        className="flex h-screen items-center justify-center bg-background text-on-surface-variant"
      >
        <div className="flex flex-col items-center gap-3">
          <span className="font-display text-xl font-semibold text-on-surface">Sonarly</span>
          <span className="text-sm">Could not reach the server.</span>
          <Button type="button" onPress={() => setBootAttempt((n) => n + 1)}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (user === undefined || needsSetup === undefined) {
    return (
      <div
        role="status"
        className="flex h-screen items-center justify-center bg-background text-on-surface-variant"
      >
        <div className="flex items-center gap-3">
          <span className="font-display text-xl font-semibold text-on-surface">Sonarly</span>
          <span className="text-sm">Loading…</span>
        </div>
      </div>
    );
  }

  if (needsSetup) {
    return (
      <Router>
        <ErrorBoundary>
          <Switch>
            <Route path="/setup" component={() => <Setup onSetup={(u) => { setUser(u); setNeedsSetup(false); }} />} />
            <Route path="*" component={() => <Redirect to="/setup" />} />
          </Switch>
        </ErrorBoundary>
      </Router>
    );
  }

  if (!user) {
    return (
      <Router>
        <ErrorBoundary>
          <Switch>
            <Route path="/login" component={() => <Login onLogin={(u) => { queryClient.clear(); setUser(u); }} signupEnabled={signupEnabled} />} />
            <Route path="/signup" component={() => <Signup onSignup={(u) => { queryClient.clear(); setUser(u); }} />} />
            {/* Anonymous share-link visitors get a guest view of the linked
                playlist; every other route still requires an account. */}
            <Route
              path="/playlists/:id"
              component={() => (getShareToken() ? <GuestPlaylist /> : <Redirect to="/login" />)}
            />
            <Route
              path="/now-playing/playlist/:contextId/:songId"
              component={() => (getShareToken() ? <NowPlayingRoute user={null} /> : <Redirect to="/login" />)}
            />
            <Route path="*" component={() => <Redirect to="/login" />} />
          </Switch>
        </ErrorBoundary>
      </Router>
    );
  }

  return (
    <Router>
      <Layout user={user} onUserChange={setUser}>
        <ErrorBoundary>
          <Switch>
            <Route path="/" component={() => <Redirect to="/home" />} />
            <Route path="/home" component={() => <HomePage user={user} />} />
            <Route path="/tracks" component={() => <Tracks user={user} />} />
            <Route path="/tracks/:id" component={() => <Track user={user} />} />
            <Route path="/search" component={() => <SearchResults user={user} />} />
            <Route path="/playlists" component={Playlists} />
            <Route path="/playlists/:id" component={() => <PlaylistDetail user={user} />} />
            <Route path="/now-playing/:context/:contextId/:songId" component={() => <NowPlayingRoute user={user} />} />
            <Route path="/now-playing/:songId" component={() => <NowPlayingRoute user={user} />} />
            <Route path="/now-playing" component={() => <NowPlayingRoute user={user} />} />
            <Route path="/albums" component={() => <Albums user={user} />} />
            <Route path="/albums/:id" component={() => <Album user={user} />} />
            <Route path="/artists" component={Artists} />
            <Route path="/artists/:id" component={() => <Artist user={user} />} />
            <Route path="/album-artists" component={AlbumArtists} />
            <Route path="/album-artists/:id" component={() => <Artist user={user} />} />
            <Route path="/genres" component={Genres} />
            <Route path="/genres/:genre" component={() => <Genre user={user} />} />
            <Route path="/years" component={Years} />
            <Route path="/years/:year" component={Year} />
            <Route path="/composers" component={Composers} />
            <Route path="/composers/:name" component={Composer} />
            <Route path="/labels" component={Labels} />
            <Route path="/labels/:name" component={Label} />
            <Route path="/organize" component={Organize} />
            <Route path="/admin" component={() => <Redirect to="/admin/status" />} />
            <Route path="/admin/status" component={AdminRoute(AdminStatus)} />
            <Route path="/admin/libraries" component={AdminRoute(AdminLibraries)} />
            <Route path="/admin/media" component={AdminRoute(AdminMedia)} />
            <Route path="/admin/users" component={AdminRoute(AdminUsers)} />
            <Route path="/admin/system-tasks" component={AdminRoute(AdminSystemTasks)} />
            <Route path="/admin/genres" component={AdminRoute(AdminGenres)} />
            <Route path="/statistics" component={StatisticsPage} />
            <Route path="/settings" component={() => <Redirect to="/settings/profile" />} />
            <Route path="/settings/profile" component={() => <SettingsProfile user={user} onUserChange={setUser} />} />
            <Route path="/settings/appearance" component={SettingsAppearance} />
            <Route path="/settings/library" component={SettingsLibrary} />
            <Route path="/settings/playback" component={SettingsPlayback} />
            <Route path="/settings/sidebar" component={SettingsSidebar} />
            <Route path="/settings/about" component={SettingsAbout} />
            <Route path="/users" component={() => <Redirect to="/admin/users" />} />
            <Route path="*" component={() => <Redirect to="/" />} />
          </Switch>
        </ErrorBoundary>
      </Layout>
      <LazyAddToPlaylistModal />
    </Router>
  );
}
