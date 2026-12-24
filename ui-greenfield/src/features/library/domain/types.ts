export type Artist = {
  id: string;
  name: string;
  genre: string;
  origin: string;
};

export type Track = {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  albumId: string;
  albumTitle: string;
  coverUrl: string;
  durationSec: number;
  trackNumber: number;
  genre: string;
  year: number;
};

export type Album = {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  year: number;
  genre: string;
  addedAt: string;
  coverUrl: string;
  durationSec: number;
  tracks: readonly Track[];
};

export type CatalogData = {
  artists: readonly Artist[];
  albums: readonly Album[];
  tracks: readonly Track[];
  trackMap: Readonly<Record<string, Track>>;
  albumMap: Readonly<Record<string, Album>>;
  artistMap: Readonly<Record<string, Artist>>;
  genres: readonly string[];
};

