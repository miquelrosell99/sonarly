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
