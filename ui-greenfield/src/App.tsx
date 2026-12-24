import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { ToastProvider } from '@/components/ui/kit/Toast';
import { RouterProvider } from '@/components/ui/kit/RouterProvider';
import { AppearanceProvider } from '@/lib/appearanceContext';
import { PlaylistDialogsProvider } from '@/features/playlists/components/PlaylistDialogs';
import { AppShell } from '@/features/shell/AppShell';
import { HomePage } from '@/features/library/HomePage';
import { AlbumsPage } from '@/features/library/AlbumsPage';
import { AlbumDetailPage } from '@/features/library/AlbumDetailPage';
import { TracksPage } from '@/features/library/TracksPage';
import { ArtistsPage } from '@/features/library/ArtistsPage';
import { ArtistDetailPage } from '@/features/library/ArtistDetailPage';
import { SearchPage } from '@/features/library/SearchPage';
import { PlaylistsPage } from '@/features/playlists/PlaylistsPage';
import { PlaylistDetailPage } from '@/features/playlists/PlaylistDetailPage';
import { SettingsLayout } from '@/features/settings/SettingsLayout';
import { AppearanceSettings } from '@/features/settings/AppearanceSettings';
import { PlaybackSettings } from '@/features/settings/PlaybackSettings';
import { LibrarySettings } from '@/features/settings/LibrarySettings';
import { AccountSettings } from '@/features/settings/AccountSettings';

const BridgeFixturePage = lazy(() =>
  import('@/test/bridgeFixture').then((m) => ({ default: m.BridgeFixture })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function BridgeFixtureRoute() {
  return (
    <Suspense fallback={null}>
      <BridgeFixturePage />
    </Suspense>
  );
}

function NotFoundPage() {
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
            <RouterProvider>
              <PlaylistDialogsProvider>
                <Routes>
                  <Route path="/__design-bridge-fixture" element={<BridgeFixtureRoute />} />
                  <Route element={<AppShell />}>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/albums" element={<AlbumsPage />} />
                    <Route path="/albums/:albumId" element={<AlbumDetailPage />} />
                    <Route path="/tracks" element={<TracksPage />} />
                    <Route path="/artists" element={<ArtistsPage />} />
                    <Route path="/artists/:artistId" element={<ArtistDetailPage />} />
                    <Route path="/playlists" element={<PlaylistsPage />} />
                    <Route path="/playlists/:playlistId" element={<PlaylistDetailPage />} />
                    <Route path="/search" element={<SearchPage />} />
                    <Route path="/settings" element={<SettingsLayout />}>
                      <Route index element={<Navigate to="appearance" replace />} />
                      <Route path="appearance" element={<AppearanceSettings />} />
                      <Route path="playback" element={<PlaybackSettings />} />
                      <Route path="library" element={<LibrarySettings />} />
                      <Route path="account" element={<AccountSettings />} />
                    </Route>
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>
                </Routes>
              </PlaylistDialogsProvider>
            </RouterProvider>
          </BrowserRouter>
        </ToastProvider>
      </AppearanceProvider>
    </QueryClientProvider>
  );
}
