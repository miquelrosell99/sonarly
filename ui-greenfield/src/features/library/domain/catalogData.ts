import rawCatalog from './catalog.json';
import type { Album, Artist, CatalogData, Track } from './types';

type RawTrackTuple = [string, number];

function buildLibraryCatalog(): CatalogData {
  const artists: Artist[] = rawCatalog.artists.map((a) => ({ ...a }));
  const artistMap: Record<string, Artist> = Object.fromEntries(artists.map((a) => [a.id, a]));
  const tracks: Track[] = [];
  const albums: Album[] = rawCatalog.albums.map((raw) => {
    const artist = artistMap[raw.artistId];
    if (!artist) throw new Error(`Album ${raw.id} references missing artist ${raw.artistId}`);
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
  return { artists, albums, tracks, trackMap, albumMap, artistMap, genres };
}

export const libraryCatalog: CatalogData = buildLibraryCatalog();
