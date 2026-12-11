import { Link } from 'wouter';
import type { Song } from '../../../types';
import { TrackCover } from '../../entities/TrackCover.js';
import { ExplicitTitle } from '../../entities/ExplicitTitle.js';
import type { LibraryViewColumn } from '../../library-view/index.js';
import { formatDuration } from '../../../lib/format.js';
import { formatDate } from '../../../lib/formatDate.js';

interface SongColumnsOptions {
  blurExplicitTitles?: boolean;
  defaultVisible: string[];
}

function text(value: string | number | null | undefined): string | number {
  return value === undefined || value === null || value === '' ? '-' : value;
}

function list(values: string[] | undefined): string {
  return values && values.length > 0 ? values.join(', ') : '-';
}

function artistName(song: Song): string {
  return song.artistName || list(song.artists);
}

export function createSongColumns<T extends Song>({
  blurExplicitTitles = false,
  defaultVisible,
}: SongColumnsOptions): LibraryViewColumn<T>[] {
  const visible = (key: string) => defaultVisible.includes(key);
  const column = (
    key: string,
    header: string,
    render: (song: T, index: number) => React.ReactNode,
    className?: string,
  ): LibraryViewColumn<T> => ({
    key,
    header,
    render,
    className,
    defaultVisible: visible(key),
  });

  return [
    column('title', 'Title', (song) => (
      <div className="flex min-w-0 items-center gap-3">
        <TrackCover coverArt={song.coverArt} albumCoverArt={song.albumCoverArt} />
        <ExplicitTitle title={song.title} explicit={song.explicit} blur={blurExplicitTitles} className="block min-w-0 truncate">
          <Link href={`/tracks/${song.id}`} className="hover:text-on-surface-variant">
            {song.title}
          </Link>
        </ExplicitTitle>
      </div>
    ), 'w-2/5 md:w-1/2'),
    column('rowIndex', 'Row Index', (_song, index) => (
      <span className="font-mono tabular-nums">{index + 1}</span>
    ), 'w-20'),
    column('titleCombined', 'Title (combined)', (song) => (
      <div className="flex min-w-0 items-center gap-3">
        <TrackCover coverArt={song.coverArt} albumCoverArt={song.albumCoverArt} />
        <span className="min-w-0">
          <ExplicitTitle title={song.title} explicit={song.explicit} blur={blurExplicitTitles} className="block min-w-0 truncate">
            <Link href={`/tracks/${song.id}`} className="hover:text-on-surface-variant">
              {song.title}
            </Link>
          </ExplicitTitle>
          <span className="block truncate text-xs font-normal text-on-surface-variant">{artistName(song)}</span>
        </span>
      </div>
    ), 'w-2/5 md:w-1/2'),
    column('titleArtist', 'Title (artist)', (song) => (
      <ExplicitTitle title={song.title} explicit={song.explicit} blur={blurExplicitTitles} className="block min-w-0 truncate">
        <Link href={`/tracks/${song.id}`} className="hover:text-on-surface-variant">
          {song.title}
        </Link>
        <span className="font-normal text-on-surface-variant"> — {artistName(song)}</span>
      </ExplicitTitle>
    ), 'w-2/5 md:w-1/2'),
    column('artist', 'Artist', (song) => text(artistName(song))),
    column('album', 'Album', (song) => (
      song.albumName ? (
        song.albumId ? (
          <Link href={`/albums/${song.albumId}`} className="hover:text-on-surface-variant">
            {song.albumName}
          </Link>
        ) : song.albumName
      ) : '-'
    )),
    column('albumArtist', 'Album Artist', (song) => text(song.albumArtistName || song.displayAlbumArtist)),
    column('genre', 'Genre', (song) => song.genres && song.genres.length > 0 ? list(song.genres) : text(song.genre)),
    column('year', 'Year', (song) => text(song.year), 'w-20'),
    column('originalYear', 'Original Year', (song) => text(song.originalYear), 'w-24'),
    column('originalReleaseDate', 'Original Release Date', (song) => text(song.originalReleaseDate), 'w-40'),
    column('releaseDate', 'Release Date', (song) => text(song.releaseDate), 'w-32'),
    column('trackNumber', 'Track Number', (song) => text(song.trackNumber), 'w-24'),
    column('discNumber', 'Disc Number', (song) => text(song.discNumber), 'w-24'),
    column('totalTracks', 'Total Tracks', (song) => text(song.totalTracks), 'w-24'),
    column('totalDiscs', 'Total Discs', (song) => text(song.totalDiscs), 'w-24'),
    column('duration', 'Duration', (song) => (
      <span className="font-mono tabular-nums">{song.duration ? formatDuration(song.duration) : '-'}</span>
    ), 'w-24'),
    column('bitDepth', 'Bit Depth', (song) => text(song.bitsPerSample), 'w-24'),
    column('bitRate', 'Bit Rate', (song) => song.bitRate ? `${song.bitRate} kbps` : '-', 'w-24'),
    column('sampleRate', 'Sample Rate', (song) => song.sampleRate ? `${song.sampleRate} Hz` : '-', 'w-28'),
    column('channels', 'Channels', (song) => text(song.channels), 'w-24'),
    column('codec', 'Codec', (song) => text(song.codec), 'w-24'),
    column('atmos', 'Atmos', (song) => song.atmos === undefined ? '-' : song.atmos ? 'Yes' : 'No', 'w-20'),
    column('bpm', 'BPM', (song) => text(song.bpm), 'w-20'),
    column('replayGain', 'Replay Gain', (song) => song.replayGain === undefined ? '-' : `${song.replayGain.toFixed(2)} dB`, 'w-28'),
    column('averageRating', 'Average Rating', (song) => text(song.averageRating), 'w-32'),
    column('displayArtist', 'Display Artist', (song) => text(song.displayArtist)),
    column('displayAlbumArtist', 'Display Album Artist', (song) => text(song.displayAlbumArtist)),
    column('composers', 'Composers', (song) => list(song.composerEntries?.map((entry) => entry.name))),
    column('producers', 'Producers', (song) => list(song.producers)),
    column('isrcs', 'ISRCs', (song) => list(song.isrcs)),
    column('comment', 'Comment', (song) => text(song.comment)),
    column('sortName', 'Sort Name', (song) => text(song.sortName)),
    column('mood', 'Mood', (song) => text(song.mood), 'w-28'),
    column('mediaType', 'Media Type', (song) => text(song.mediaType), 'w-28'),
    column('originalArtist', 'Original Artist', (song) => text(song.originalArtist)),
    column('remixOf', 'Remix Of', (song) => text(song.remixOf)),
    column('modified', 'Modified', (song) => song.mtime ? formatDate(song.mtime) : '-', 'w-28'),
    column('musicBrainzId', 'MusicBrainz ID', (song) => text(song.musicBrainzId)),
    column('musicBrainzTrackId', 'MusicBrainz Track ID', (song) => text(song.musicBrainzTrackId)),
    column('musicBrainzWorkId', 'MusicBrainz Work ID', (song) => text(song.musicBrainzWorkId)),
    column('musicBrainzDiscId', 'MusicBrainz Disc ID', (song) => text(song.musicBrainzDiscId)),
  ];
}
