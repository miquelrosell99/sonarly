import rawCatalog from './catalog.json';
import type { Album, Artist, CatalogData, Playlist, Track } from './library';

type RawTrackTuple = [string, number];

function buildBaseCatalog(): { catalog: CatalogData; initialPlaylists: Playlist[] } {
  const artists: Artist[] = rawCatalog.artists.map((a) => ({ ...a }));
  const artistMap: Record<string, Artist> = Object.fromEntries(artists.map((a) => [a.id, a]));
  const tracks: Track[] = [];
  const albums: Album[] = rawCatalog.albums.map((raw) => {
    const artist = artistMap[raw.artistId];
    const coverUrl = `/covers/${raw.id}.svg`;
    const albumTracks: Track[] = (raw.tracks as RawTrackTuple[]).map(([title, durationSec], i) => {
      const track: Track = {
        id: `${raw.id}-t${i + 1}`,
        title,
        artistId: raw.artistId,
        artistName: artist.name,
        albumId: raw.id,
        albumTitle: raw.title,
        coverUrl,
        durationSec,
        trackNumber: i + 1,
        genre: raw.genre,
        year: raw.year,
      };
      tracks.push(track);
      return track;
    });
    return {
      id: raw.id,
      title: raw.title,
      artistId: raw.artistId,
      artistName: artist.name,
      year: raw.year,
      genre: raw.genre,
      addedAt: raw.addedAt,
      coverUrl,
      durationSec: albumTracks.reduce((sum, t) => sum + t.durationSec, 0),
      tracks: albumTracks,
    };
  });
  const albumMap: Record<string, Album> = Object.fromEntries(albums.map((a) => [a.id, a]));
  const trackMap: Record<string, Track> = Object.fromEntries(tracks.map((t) => [t.id, t]));
  const genres = Array.from(new Set(albums.map((a) => a.genre))).sort((a, b) => a.localeCompare(b));

  const initialPlaylists: Playlist[] = rawCatalog.playlists.map((p, pIndex) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    createdAt: `2026-10-${String(10 + pIndex).padStart(2, '0')}`,
    entries: p.entries.map(([albumId, trackNumber], i) => ({
      entryId: `${p.id}-entry-${i + 1}`,
      trackId: `${albumId}-t${trackNumber}`,
    })),
  }));

  return {
    catalog: { artists, albums, tracks, trackMap, albumMap, artistMap, genres },
    initialPlaylists,
  };
}

export const baseLibrary = buildBaseCatalog();
