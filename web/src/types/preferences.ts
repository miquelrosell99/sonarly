export type ThemeMode = 'light' | 'dark' | 'oled' | 'auto';
export type AccentColor =
  | 'auto'
  | 'copper'
  | 'green'
  | 'purple'
  | 'blue'
  | 'monochrome';

export type AutoDjMode = 'similar' | 'random' | 'smart';

export type AutoDjExcludeWindow = '24h' | '7d' | '30d';
export type ReplayGainMode = 'off' | 'track' | 'album';

export const AUTO_DJ_EXCLUDE_WINDOWS: AutoDjExcludeWindow[] = ['24h', '7d', '30d'];

export interface SidebarLinkItem {
  id: string;
  type: 'link';
  visible: boolean;
}

export interface SidebarPlaylistsItem {
  id: 'playlists';
  type: 'playlists';
  visible: boolean;
  collapsed: boolean;
}

export type SidebarItem = SidebarLinkItem | SidebarPlaylistsItem;

export interface UserPreferences {
  sidebar?: {
    items?: string[];
    collapsedSections?: string[];
  };
  theme?: {
    mode?: 'light' | 'dark' | 'oled' | 'auto';
    accent?: string;
  };
  themeMode?: ThemeMode;
  accentColor?: AccentColor;
  sidebarConfig?: {
    items: SidebarItem[];
  };
  playlistsCollapsed?: boolean;
  viewOptions?: Record<string, unknown>;
  autoDjEnabled?: boolean;
  autoDjMode?: AutoDjMode;
  autoDjTopUpThreshold?: number;
  autoDjBatchSize?: number;
  autoDjExcludeWindow?: AutoDjExcludeWindow;
  autoDjPreferFavorites?: boolean;
  /** 0 = familiar (known, well-played tracks), 100 = adventurous (deep cuts). */
  autoDjDiscovery?: number;
  replayGainMode?: ReplayGainMode;
  replayGainPreampDb?: number;
  /** Sponsorship CTA dismissed ("Don't show again"); guests mirror the key in localStorage. */
  supportHidden?: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  autoDjEnabled: false,
  autoDjMode: 'smart',
  autoDjTopUpThreshold: 5,
  autoDjBatchSize: 10,
  autoDjExcludeWindow: '24h',
  autoDjPreferFavorites: false,
  autoDjDiscovery: 50,
  replayGainMode: 'off',
  replayGainPreampDb: 0,
};

export const MAX_EXCLUDE_IDS = 500;

/** Server-side cap for the POSTed queue id list (hard duplicate guarantee). */
export const MAX_QUEUE_IDS = 1000;
