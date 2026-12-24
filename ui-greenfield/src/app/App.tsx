import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { RouterProvider as AriaRouterProvider } from 'react-aria-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EmptyState, ToastProvider } from '@/components/ui/kit';
import { AppearanceProvider } from '@/features/appearance/AppearanceContext';
import { LibraryDialogsProvider } from './LibraryDialogsContext';
import { AppShell } from '@/features/shell/AppShell';
import { HomeView } from '@/features/catalog/HomeView';
import { AlbumsView } from '@/features/catalog/AlbumsView';
import { AlbumDetailView } from '@/features/catalog/AlbumDetailView';
import { TracksView } from '@/features/catalog/TracksView';
import { ArtistDetailView, ArtistsView } from '@/features/catalog/Artists';
import { SearchView } from '@/features/catalog/SearchView';
import { PlaylistDetailView, PlaylistsView } from '@/features/playlists/Playlists';
import { SettingsLayout } from '@/features/settings/SettingsLayout';
import { AppearanceSettings } from '@/features/settings/AppearanceSettings';
import { PlaybackSettings } from '@/features/settings/PlaybackSettings';
import { LibrarySettings } from '@/features/settings/LibrarySettings';
import { AccountSettings } from '@/features/settings/AccountSettings';
const BridgeFixture = lazy(() => import('./BridgeFixture').then((m) => ({ default: m.BridgeFixture })));
function BridgeFixtureRoute() {
  return <Suspense fallback={null}><BridgeFixture /></Suspense>;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function AriaRouterBridge({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  return <AriaRouterProvider navigate={(to) => navigate(to)}>{children}</AriaRouterProvider>;
}

function NotFoundView() {
  const navigate = useNavigate();
  return (
    <div className="catalog-page">
      <EmptyState
        title="Page not found"
        description="That destination does not exist in Sonarly."
        actionLabel="Go home"
        onAction={() => navigate('/')}
      />
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppearanceProvider>
        <ToastProvider>
          <BrowserRouter>
            <AriaRouterBridge>
              <LibraryDialogsProvider>
                <Routes>
                  <Route path="/__design-bridge-fixture" element={<BridgeFixtureRoute />} />
                  <Route element={<AppShell />}>
                    <Route path="/" element={<HomeView />} />
                    <Route path="/albums" element={<AlbumsView />} />
                    <Route path="/albums/:albumId" element={<AlbumDetailView />} />
                    <Route path="/tracks" element={<TracksView />} />
                    <Route path="/artists" element={<ArtistsView />} />
                    <Route path="/artists/:artistId" element={<ArtistDetailView />} />
                    <Route path="/playlists" element={<PlaylistsView />} />
                    <Route path="/playlists/:playlistId" element={<PlaylistDetailView />} />
                    <Route path="/search" element={<SearchView />} />
                    <Route path="/settings" element={<SettingsLayout />}>
                      <Route index element={<Navigate to="appearance" replace />} />
                      <Route path="appearance" element={<AppearanceSettings />} />
                      <Route path="playback" element={<PlaybackSettings />} />
                      <Route path="library" element={<LibrarySettings />} />
                      <Route path="account" element={<AccountSettings />} />
                    </Route>
                    <Route path="*" element={<NotFoundView />} />
                  </Route>
                </Routes>
              </LibraryDialogsProvider>
            </AriaRouterBridge>
          </BrowserRouter>
        </ToastProvider>
      </AppearanceProvider>
    </QueryClientProvider>
  );
}
