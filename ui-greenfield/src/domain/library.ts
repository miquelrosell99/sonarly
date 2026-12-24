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

export type PlaylistEntry = {
  entryId: string;
  trackId: string;
};

export type Playlist = {
  id: string;
  name: string;
  description: string;
  entries: readonly PlaylistEntry[];
  createdAt: string;
};

export type Profile = {
  name: string;
  email: string;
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

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = String(safe % 60).padStart(2, '0');
  return `${minutes}:${rest}`;
}

export function formatDurationLong(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
}

const numberFmt = new Intl.NumberFormat('en-US');
export function formatCount(value: number): string {
  return numberFmt.format(value);
}
export function formatTrackCount(count: number): string {
  return `${numberFmt.format(count)} ${count === 1 ? 'track' : 'tracks'}`;
}

const DIACRITIC_MAP: Record<string, string> = { 'ø': 'o', 'đ': 'd', 'ł': 'l', 'æ': 'ae', 'œ': 'oe', 'ß': 'ss' };
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
    .replace(/[øđłæœß]/g, (ch) => DIACRITIC_MAP[ch] ?? ch);
}

