import type { Song } from '../types';
import type { MenuActionSection } from '../components/ui/kit/Menu.js';
import { downloadSongs } from '../lib/download.js';
import { getShareToken } from '../lib/shareToken.js';
import { usePlayActions } from './usePlayActions.js';

/**
 * Playback-only context menu (Play all / Shuffle play / Download) for
 * aggregate entity pages (genre, composer, label, year) whose entities have
 * no edit/delete endpoints — the header/cover right-click menu is the
 * honest set.
 */
export function usePlayShuffleMenuSections(songs: Song[]): MenuActionSection[] {
  const { playSongs, shufflePlay } = usePlayActions();
  const disabled = songs.length === 0;
  const allowDownload = getShareToken() === undefined;

  const sections: MenuActionSection[] = [
    {
      title: 'Playback',
      items: [
        { id: 'play', label: 'Play all', icon: 'play', isDisabled: disabled, onAction: () => playSongs(songs) },
        { id: 'shuffle-play', label: 'Shuffle play', icon: 'shuffle', isDisabled: disabled, onAction: () => shufflePlay(songs) },
      ],
    },
  ];

  if (allowDownload) {
    sections.push({
      items: [
        {
          id: 'download',
          label: 'Download',
          icon: 'download',
          isDisabled: disabled,
          onAction: () => void downloadSongs(songs.map((song) => song.id)),
        },
      ],
    });
  }

  return sections;
}
