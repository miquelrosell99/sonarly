import { libraryCatalog } from './catalogData';
import type { Album, Artist, CatalogData, Track } from './types';

/**
 * Worst-case fixtures (machinery/worst-case.md). Only active in DEV when
 * `?demo=worst-case` is present; tree-shaken from production behavior because
 * repository gates the call behind `import.meta.env.DEV`.
 */
export function buildWorstCaseCatalog(): CatalogData {
  const artists: Artist[] = [
    { id: 'wc-priya', name: '👩🏽‍💻 Priya', genre: 'Experimental', origin: 'Bengaluru' },
    { id: 'wc-dang', name: 'Đặng Thị Ngọc Hân', genre: 'Electronic', origin: 'Hà Nội' },
    { id: 'wc-rtl', name: 'نور الهدى عبد الرحمن', genre: 'Classical', origin: 'القاهرة' },
    { id: 'wc-cjk', name: '王秀英', genre: 'Ambient', origin: '台北' },
    { id: 'wc-long', name: 'Aleksandra Wiśniewska-Kowalczyk Nordwestpassage-Ensemble', genre: 'Post-Rock', origin: 'Gdańsk' },
    ...libraryCatalog.artists,
  ];
  const artistMap: Record<string, Artist> = Object.fromEntries(artists.map((a) => [a.id, a]));

  const hostileSeeds: { id: string; title: string; artistId: string; tracks: [string, number][] }[] = [
    {
      id: 'wc-safety', title: '<img src=x onerror=alert(1)> Live at <script>alert(1)</script>', artistId: 'wc-dang',
      tracks: [
        ['Literal <b>markup</b> & **markdown** must render as text', 245],
        ['Benachrichtigungseinstellungen Paramètres de confidentialité et de sécurité', 198],
      ],
    },
    {
      id: 'wc-unbroken', title: 'Recordings_from_the_Nordwestpassage_2019_2026_Remastered_Complete_Archive_Box_Set', artistId: 'wc-long',
      tracks: [
        ['https://example.com/workspaces/acme/projects/q3/docs/9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f?tab=notes', 321],
        ['بارہ المپیہ کی ریکارڈنگ — نور الهدى عبد الرحمن', 287],
      ],
    },
    {
      id: 'wc-diacritics', title: '王秀英 · Đặng Thị Ngọc Hân · 🦊 Fox', artistId: 'wc-cjk',
      tracks: [
        ['Seán O\'Brien-Ó Súilleabháin at the Ólafur Darri Ólafsson Hall', 222],
        ['', 164],
      ],
    },
  ];

  const extraAlbums: Album[] = hostileSeeds.map((seed, sIndex) => {
    const artist = artistMap[seed.artistId];
    const fallbackAlbum = libraryCatalog.albums[sIndex % libraryCatalog.albums.length];
    if (!artist || !fallbackAlbum) throw new Error(`Worst-case seed ${seed.id} references missing artist or base album`);
    const coverUrl = `/covers/${fallbackAlbum.id}.svg`;
    const tracks: Track[] = seed.tracks.map(([title, durationSec], i) => ({
      id: `${seed.id}-t${i + 1}`,
      title: title.trim() || 'Untitled',
      artistId: seed.artistId,
      artistName: artist.name,
      albumId: seed.id,
      albumTitle: seed.title,
      coverUrl,
      durationSec,
      trackNumber: i + 1,
      genre: artist.genre,
      year: 2026,
    }));
    return {
      id: seed.id, title: seed.title, artistId: seed.artistId, artistName: artist.name,
      year: 2026, genre: artist.genre, addedAt: '2026-12-24', coverUrl,
      durationSec: tracks.reduce((s, t) => s + t.durationSec, 0), tracks,
    };
  });

  const albums = [...extraAlbums, ...libraryCatalog.albums];
  const tracks = [...extraAlbums.flatMap((a) => a.tracks), ...libraryCatalog.tracks];
  return {
    artists,
    albums,
    tracks,
    trackMap: { ...libraryCatalog.trackMap, ...Object.fromEntries(tracks.filter((t) => t.id.startsWith('wc-')).map((t) => [t.id, t])) },
    albumMap: { ...libraryCatalog.albumMap, ...Object.fromEntries(extraAlbums.map((a) => [a.id, a])) },
    artistMap: { ...libraryCatalog.artistMap, ...Object.fromEntries(artists.slice(0, 5).map((a) => [a.id, a])) },
    genres: libraryCatalog.genres,
  };
}
