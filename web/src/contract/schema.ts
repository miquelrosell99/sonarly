// GENERATED from server/api/openapi.yaml — do not edit; regenerate with pnpm contract:gen
export interface components {
    schemas: {
        Error: {
          error: string;
        };
        PlayQueue: {
          songIds: Array<string>;
          currentSongId: string | null;
          positionMs: number;
          updatedAt: string | null;
        };
        PlayQueueState: {
          queue: components['schemas']["PlayQueue"];
          songs: Array<components['schemas']["Song"]>;
        };
        Ok: {
          ok: true;
        };
        TranscodeFormat: "mp3" | "aac" | "opus";
        PlaylistVisibility: "private" | "shared" | "public" | "link";
        ResolveMode: "tracks" | "query";
        DuplicateStrategy: "replace_file_and_metadata" | "keep_file_replace_metadata" | "replace_file_aggregate_metadata" | "keep_file_aggregate_metadata" | "skip";
        TimeRange: "7d" | "30d" | "90d" | "1y" | "all";
        GroupBy: "artist" | "genre" | "year" | "rating" | "favorite";
        SearchCategory: "songs" | "albums" | "artists" | "playlists";
        AutoDjMode: "similar" | "random" | "smart";
        AutoDjExcludeWindow: "24h" | "7d" | "30d";
        JobType: "scan" | "resync" | "ingest" | "organize" | "cleanup_review" | "artist_images";
        JobStatusName: "pending" | "running" | "completed" | "failed";
        Library: {
          id: string;
          name: string;
          path: string;
          organizePattern: string;
          isDefault: boolean;
          ownerUserId?: string | null;
          createdAt: string;
          updatedAt: string;
        };
        LibraryPicker: {
          id: string;
          name: string;
          isDefault: boolean;
          isUserLibrary: boolean;
          canUpload: boolean;
        };
        SongTags: {
          title?: string;
          artist?: string | Array<string>;
          album?: string;
          albumArtist?: string | Array<string>;
          trackNumber?: number;
          discNumber?: number;
          genre?: string | Array<string>;
          year?: number;
          explicit?: boolean;
          lyrics?: string;
        };
        OrphanedEntity: {
          type: "artist" | "album";
          id: string;
          name: string;
        };
        MusicBrainzMatch: {
          id: string;
          title: string;
          artist?: string;
          artists?: Array<string>;
          album?: string;
          albumArtist?: string;
          albumArtists?: Array<string>;
          genres?: Array<string>;
          year?: number;
          coverArt?: string;
          disambiguation?: string;
        };
        LrcLibMatch: {
          id: number;
          title: string;
          artistName?: string;
          albumName?: string;
          duration?: number;
          instrumental?: boolean;
          lyrics?: string;
          syncedLyrics?: Array<components['schemas']["SyncedLyricLine"]>;
        };
        SystemTask: {
          id: "periodic_scan" | "review_cleanup" | "artist_images" | "ingest";
          name: string;
          description: string;
          intervalMinutes?: number | null;
          lastRunAt?: string | null;
          status?: components['schemas']["JobStatusName"];
        };
        SystemTaskHistoryEntry: {
          id: string;
          task: string;
          type: components['schemas']["JobType"];
          status: components['schemas']["JobStatusName"];
          startedAt?: string | null;
          finishedAt?: string | null;
          stats?: Record<string, unknown>;
        };
        SystemTaskHistoryPage: {
          history: Array<components['schemas']["SystemTaskHistoryEntry"]>;
          page: number;
          limit: number;
          total: number;
          totalPages: number;
        };
        AdminStatus: {
          counts: {
            users: number;
            songs: number;
            albums: number;
            artists: number;
          };
          conflictsCount: number;
          missingCounts: {
            songs: number;
            albums: number;
            artists: number;
          };
          ingestJobsCount: number;
          latestIngest: components['schemas']["IngestRun"];
        };
        MissingSong: {
          id: string;
          filePath: string;
          title: string;
          artistName?: string;
          albumName?: string;
          year?: number;
          genre?: string;
        };
        MissingAlbum: {
          id: string;
          name: string;
          artistName?: string;
          year?: number;
          genre?: string;
        };
        MissingArtist: {
          id: string;
          name: string;
        };
        IngestRun: {
          id: string;
          status: components['schemas']["JobStatusName"];
          startedAt?: string | null;
          finishedAt?: string | null;
          stats?: Record<string, unknown>;
          error?: string;
        };
        IngestRunDetail: components['schemas']["IngestRun"] & {
          jobs: Array<components['schemas']["IngestJob"]>;
        };
        MediaSettings: {
          organizePattern: string;
          duplicateStrategy: components['schemas']["DuplicateStrategy"];
          reviewRetentionDays: number;
          templates: Array<{
            label: string;
            value: string;
          }>;
        };
        MediaSettingsWithoutTemplates: {
          organizePattern: string;
          duplicateStrategy: components['schemas']["DuplicateStrategy"];
          reviewRetentionDays: number;
        };
        OrganizeJobStatus: {
          id: string;
          type: "organize";
          status: components['schemas']["JobStatusName"];
          startedAt?: string;
          finishedAt?: string;
          stats?: Record<string, unknown>;
        };
        PublicUser: {
          id: string;
          username: string;
          isAdmin: boolean;
          createdAt: string;
          name?: string;
          surname?: string;
          email?: string;
          avatarUrl?: string;
          maxBitrateKbps?: number;
          transcodeFormat?: components['schemas']["TranscodeFormat"];
          storageQuotaGb: number;
          hideExplicit: boolean;
          blurExplicitTitles: boolean;
          blurExplicitCovers: boolean;
        };
        Preferences: {
          autoDjEnabled?: boolean;
          autoDjMode?: components['schemas']["AutoDjMode"];
          autoDjTopUpThreshold?: number;
          autoDjBatchSize?: number;
          autoDjExcludeWindow?: components['schemas']["AutoDjExcludeWindow"];
          autoDjPreferFavorites?: boolean;
          autoDjDiscovery?: number;
          supportHidden?: boolean;
          themeMode?: "light" | "dark" | "oled" | "auto";
          accentColor?: "auto" | "copper" | "monochrome" | "green" | "purple" | "blue";
          playlistsCollapsed?: boolean;
          sidebar?: Record<string, unknown>;
          theme?: Record<string, unknown>;
          sidebarConfig?: Record<string, unknown>;
          viewOptions?: Record<string, unknown>;
        } & Record<string, unknown>;
        PreferencesPatch: {
          autoDjEnabled?: boolean;
          autoDjMode?: components['schemas']["AutoDjMode"];
          autoDjTopUpThreshold?: number;
          autoDjBatchSize?: number;
          autoDjExcludeWindow?: components['schemas']["AutoDjExcludeWindow"];
          autoDjPreferFavorites?: boolean;
          autoDjDiscovery?: number;
          supportHidden?: boolean;
          themeMode?: "light" | "dark" | "oled" | "auto";
          accentColor?: "auto" | "copper" | "monochrome" | "green" | "purple" | "blue";
          playlistsCollapsed?: boolean;
          sidebar?: Record<string, unknown>;
          theme?: Record<string, unknown>;
          sidebarConfig?: Record<string, unknown>;
          viewOptions?: Record<string, unknown>;
        };
        ProfilePatch: {
          name?: string | null;
          surname?: string | null;
          email?: string | null;
        };
        ApiKeySummary: {
          id: string;
          name: string;
          createdAt: string;
          lastUsedAt: string | null;
        };
        ApiKeyCreated: {
          id: string;
          name: string;
          createdAt: string;
          apiKey: string;
        };
        PasswordChangeInput: {
          currentPassword: string;
          newPassword: string;
        };
        PlaybackSelfUpdateInput: {
          maxBitrateKbps?: number | null;
          transcodeFormat?: components['schemas']["TranscodeFormat"] | null;
        };
        AdminUpdateInput: {
          isAdmin?: boolean | null;
          name?: string | null;
          surname?: string | null;
          email?: string | null;
          password?: string | null;
          maxBitrateKbps?: number | null;
          storageQuotaGb?: number | null;
          transcodeFormat?: components['schemas']["TranscodeFormat"] | null;
          hideExplicit?: boolean | null;
          blurExplicitTitles?: boolean | null;
          blurExplicitCovers?: boolean | null;
        };
        Entry: {
          id: string;
          name: string;
        };
        SyncedLyricLine: {
          time: number;
          text: string;
        };
        Song: {
          id: string;
          title: string;
          trackNumber?: number;
          discNumber?: number;
          duration?: number;
          artistId?: string;
          albumId?: string;
          genre?: string;
          genreId?: string;
          libraryId?: string;
          year?: number;
          explicit: boolean;
          coverArt?: string;
          albumCoverArt?: string;
          coverArtMissing: boolean;
          mtime: number;
          active: boolean;
          bitRate?: number;
          bitsPerSample?: number;
          sampleRate?: number;
          channels?: number;
          codec?: string | null;
          atmos?: boolean;
          bpm?: number;
          musicBrainzId?: string;
          musicBrainzTrackId?: string;
          musicBrainzWorkId?: string;
          musicBrainzDiscId?: string;
          replayGain?: number;
          replayGainAlbum?: number;
          averageRating?: number;
          comment?: string;
          sortName?: string;
          mood?: string;
          mediaType?: string;
          originalReleaseDate?: string;
          releaseDate?: string;
          remixOf?: string;
          displayArtist?: string;
          displayAlbumArtist?: string;
          producers?: Array<string>;
          isrcs?: Array<string>;
          originalYear?: number;
          originalArtist?: string;
          gapless: boolean;
          totalTracks?: string;
          totalDiscs?: string;
          artistName?: string;
          albumName?: string;
          albumArtistName?: string;
          artists?: Array<string>;
          artistEntries?: Array<components['schemas']["Entry"]>;
          composerEntries?: Array<components['schemas']["Entry"]>;
          genres?: Array<string>;
          starred: boolean;
          rating?: number;
        };
        Album: {
          id: string;
          name: string;
          artistId?: string;
          artistName?: string;
          releaseType?: string;
          year?: number;
          genre?: string;
          coverArt?: string;
          active: boolean;
          catalogNumbers?: Array<string>;
          barcode?: string;
          asin?: string;
          musicBrainzAlbumId?: string;
          musicBrainzReleaseGroupId?: string;
          musicBrainzAlbumArtistIds?: Array<string>;
          originalYear?: number;
          compilation?: boolean;
          totalTracks?: string;
          totalDiscs?: string;
          totalSongCount: number;
          shownSongCount: number;
          explicit: boolean;
          artists?: Array<string>;
          genres?: Array<string>;
          labelEntries?: Array<components['schemas']["Entry"]>;
          starred: boolean;
          rating?: number;
        };
        ArtistAlbum: {
          id: string;
          name: string;
          year?: number;
          genre?: string;
          coverArt?: string;
          totalSongCount: number;
          shownSongCount: number;
          starred: boolean;
          rating?: number;
        };
        Artist: {
          id: string;
          name: string;
          active: boolean;
          musicBrainzArtistIds?: Array<string>;
          bio?: string;
          externalUrls?: Record<string, string>;
          artistImageUrl?: string;
          albums?: Array<components['schemas']["ArtistAlbum"]>;
          starred: boolean;
          rating?: number;
        };
        Genre: {
          id: string;
          name: string;
          parentId?: string;
          path: string;
          active: boolean;
        };
        GenreCreateInput: {
          name: string;
          parentId?: string;
        };
        GenreUpdateInput: {
          name?: string;
          parentId?: string | null;
        };
        Lyrics: {
          lyrics: string | null;
          syncedLyrics: string | null;
        };
        LyricsInput: {
          lyrics?: string | null;
          syncedLyrics?: string | null;
        };
        UserLookup: {
          id: string;
          username: string;
          name: string | null;
        };
        GenreNode: {
          id: string;
          name: string;
          parentId?: string;
          path: string;
          active: boolean;
          children: Array<components['schemas']["GenreNode"]>;
        };
        YearCount: {
          year: number;
          songCount: number;
        };
        CoverAlbum: {
          id: string;
          name: string;
          coverArt?: string;
        };
        NameEntry: {
          id: string;
          name: string;
        };
        PlaylistListItem: {
          id: string;
          name: string;
          description?: string;
          ownerId: string;
          ownerUsername: string;
          visibility: components['schemas']["PlaylistVisibility"];
          shareToken?: string;
          isSmart: boolean;
          resolveMode: components['schemas']["ResolveMode"];
          rules?: components['schemas']["SmartPlaylistRules"] | null;
          songCount: number;
          starred: boolean;
          rating?: number;
          createdAt: string;
          updatedAt: string;
        };
        PlaylistEntry: {
          id: string;
          title: string;
          album: string;
          albumId?: string;
          artist: string;
          artistId?: string;
          artists?: Array<string>;
          artistEntries?: Array<components['schemas']["NameEntry"]>;
          track: number | null;
          discNumber: number | null;
          genre?: string;
          year?: number;
          explicit: boolean;
          duration: number | null;
          coverArt?: string;
          albumCoverArt?: string;
          type: string;
          isDir: boolean;
          created: string;
        };
        ShareEntry: {
          userId: string;
          username: string;
          canEdit: boolean;
        };
        PlaylistDetail: {
          id: string;
          name: string;
          description?: string;
          ownerId: string;
          ownerUsername: string;
          visibility: components['schemas']["PlaylistVisibility"];
          shareToken?: string;
          shareDownload: boolean;
          isSmart: boolean;
          resolveMode: components['schemas']["ResolveMode"];
          rules?: components['schemas']["SmartPlaylistRules"] | null;
          songCount: number;
          entries: Array<components['schemas']["PlaylistEntry"]>;
          shares?: Array<components['schemas']["ShareEntry"]>;
          starred: boolean;
          rating?: number;
          createdAt: string;
          updatedAt: string;
        };
        SmartPlaylistRules: {
          rules?: {
            all?: Array<components['schemas']["SmartPlaylistRule"]>;
            any?: Array<components['schemas']["SmartPlaylistRule"]>;
          };
          sort?: Array<components['schemas']["SmartPlaylistSort"]>;
          limit?: number;
          limitPercent?: number;
        };
        SmartPlaylistRule: {
          field: string;
          operator: string;
          value?: string | number | boolean | Array<number>;
        };
        SmartPlaylistSort: {
          field?: string;
          direction?: "asc" | "desc";
          random?: boolean;
        };
        ScrobbleDetails: {
          durationListened?: number;
          completion?: number;
          client?: string;
          source?: string;
          playedAt?: string;
        };
        BookmarkSong: {
          id: string;
          title: string;
          duration: number;
          artistName?: string;
          albumName?: string;
        };
        Bookmark: {
          songId: string;
          position: number;
          comment: string | null;
          createdAt: string;
          updatedAt: string;
          song: components['schemas']["BookmarkSong"];
        };
        JobStatus: {
          id: string;
          type: components['schemas']["JobType"];
          status: components['schemas']["JobStatusName"];
          createdAt?: string;
          startedAt?: string;
          finishedAt?: string;
          stats: Record<string, unknown> | null;
          error?: string;
        };
        SearchSong: {
          id: string;
          title: string;
          trackNumber?: number;
          discNumber?: number;
          duration?: number;
          artistId?: string;
          albumId?: string;
          artistName?: string;
          albumName?: string;
          genre?: string;
          genreId?: string;
          year?: number;
          explicit: boolean;
          coverArt?: string;
          mtime: number;
          active: boolean;
          artists?: Array<string>;
          genres?: Array<string>;
          starred: boolean;
          rating?: number;
        };
        SearchAlbum: {
          id: string;
          name: string;
          artistId?: string;
          artistName?: string;
          year?: number;
          genre?: string;
          coverArt?: string;
          active: boolean;
          artists?: Array<string>;
          genres?: Array<string>;
          starred: boolean;
          rating?: number;
          explicit: boolean;
        };
        SearchArtist: {
          id: string;
          name: string;
          active: boolean;
          starred: boolean;
          rating?: number;
        };
        SearchPlaylist: {
          id: string;
          name: string;
          ownerId: string;
          ownerUsername: string;
          visibility: components['schemas']["PlaylistVisibility"];
          shareToken?: string;
          isSmart: boolean;
          createdAt: string;
          updatedAt: string;
          songIds: Array<string>;
          songCount: number;
          starred: boolean;
          rating?: number;
        };
        SearchResults: {
          songs: Array<components['schemas']["SearchSong"]>;
          albums: Array<components['schemas']["SearchAlbum"]>;
          artists: Array<components['schemas']["SearchArtist"]>;
          playlists: Array<components['schemas']["SearchPlaylist"]>;
        };
        StatisticsTotals: {
          totalPlays: number;
          totalDurationListened: number;
          favoriteSongs: number;
          favoriteAlbums: number;
          favoriteArtists: number;
        };
        TopSongItem: {
          songId: string;
          title: string;
          artistName?: string;
          albumCoverArt?: string;
          plays: number;
        };
        TopArtistItem: {
          artistId?: string;
          artistName: string;
          plays: number;
        };
        TopAlbumItem: {
          albumId?: string;
          albumName: string;
          artistName?: string;
          coverArt?: string;
          plays: number;
        };
        GenreDistributionItem: {
          genre: string;
          plays: number;
          totalDurationListened: number;
        };
        TopYearItem: {
          year: number;
          plays: number;
          totalDurationListened: number;
        };
        StatisticsTopLists: {
          topSongs: Array<components['schemas']["TopSongItem"]>;
          topArtists: Array<components['schemas']["TopArtistItem"]>;
          topAlbums: Array<components['schemas']["TopAlbumItem"]>;
          topGenres: Array<components['schemas']["GenreDistributionItem"]>;
          topYears: Array<components['schemas']["TopYearItem"]>;
        };
        RatedArtistItem: {
          artistId?: string;
          artistName: string;
          averageRating: number;
          bayesianAverage: number;
          ratedSongs: number;
        };
        TopRatedGenreItem: {
          genre: string;
          averageRating: number;
          bayesianAverage: number;
          ratedSongs: number;
        };
        TopRatedYearItem: {
          year: number;
          averageRating: number;
          bayesianAverage: number;
          ratedSongs: number;
        };
        StatisticsRatedLists: {
          topRatedArtists: Array<components['schemas']["RatedArtistItem"]>;
          topRatedGenres: Array<components['schemas']["TopRatedGenreItem"]>;
          topRatedYears: Array<components['schemas']["TopRatedYearItem"]>;
        };
        RatingDistributionItem: {
          rating: number;
          count: number;
        };
        StatisticsCharts: {
          ratingDistribution: {
            unrated: number;
            ratings: Array<components['schemas']["RatingDistributionItem"]>;
          };
        };
        MonthlyPlaysItem: {
          month: string;
          plays: number;
        };
        MonthlyGroupedItem: {
          month: string;
          groups: Array<{
            key: string;
            plays: number;
          }>;
        };
        UserStatistics: {
          userId: string;
          username: string;
          displayName?: string;
          range: components['schemas']["TimeRange"];
          totals: components['schemas']["StatisticsTotals"];
          top: components['schemas']["StatisticsTopLists"];
          rated: components['schemas']["StatisticsRatedLists"];
          charts: components['schemas']["StatisticsCharts"];
          monthlyPlays: Array<components['schemas']["MonthlyPlaysItem"]>;
        };
        UserSummary: {
          userId: string;
          username: string;
          displayName?: string;
          totalPlays: number;
          totalDurationListened: number;
          uniqueSongs: number;
        };
        OverallStatistics: {
          range: components['schemas']["TimeRange"];
          totals: components['schemas']["StatisticsTotals"];
          top: components['schemas']["StatisticsTopLists"];
          rated: components['schemas']["StatisticsRatedLists"];
          charts: components['schemas']["StatisticsCharts"];
          monthlyPlays: Array<components['schemas']["MonthlyPlaysItem"]>;
          userSummaries: Array<components['schemas']["UserSummary"]>;
        };
        HomeAlbumCard: {
          id: string;
          name: string;
          artistId?: string;
          artistName?: string;
          year?: number;
          genre?: string;
          coverArt?: string;
          active: boolean;
          artists?: Array<string>;
          genres?: Array<string>;
          starred: boolean;
          rating?: number;
        };
        HomeSongCard: {
          id: string;
          title: string;
          artistId?: string;
          artistName?: string;
          albumId?: string;
          albumName?: string;
          duration?: number;
          year?: number;
          genre?: string;
          explicit: boolean;
          coverArt?: string;
          mtime: number;
          artists?: Array<string>;
          genres?: Array<string>;
          starred: boolean;
          rating?: number;
        };
        HomeGenreCard: {
          name: string;
          songCount: number;
        };
        HomeResponse: {
          genres: Array<components['schemas']["HomeGenreCard"]>;
          mostPlayed: Array<components['schemas']["HomeAlbumCard"]>;
          random: Array<components['schemas']["HomeAlbumCard"]>;
          recentAdditions: Array<components['schemas']["HomeAlbumCard"]>;
          recentlyPlayed: Array<components['schemas']["HomeSongCard"]>;
        };
        AutoDjSong: {
          id: string;
          title: string;
          trackNumber?: number;
          discNumber?: number;
          duration?: number;
          artistId?: string;
          artistName?: string;
          albumId?: string;
          albumName?: string;
          genre?: string;
          genreId?: string;
          year?: number;
          explicit: boolean;
          coverArt?: string;
          mtime: number;
          starred: boolean;
          rating?: number;
          reason?: string;
        };
        PlayerInfo: {
          id: string;
          userId?: string;
          clientId: string;
          songId: string;
          songTitle: string;
          artistName?: string;
          albumName?: string;
          durationSeconds?: number;
          startedAt: string;
          updatedAt: string;
        };
        UploadSessionCreated: {
          sessionId: string;
          libraryId: string;
          duplicateStrategy?: components['schemas']["DuplicateStrategy"];
        };
        UploadSessionStatus: {
          sessionId: string;
          libraryId: string;
          createdAt: string;
          files: Array<{
            fileId: string;
            chunksReceived: number;
            chunkBytes: number;
          }>;
          reassembled: Array<{
            path: string;
            size: number;
          }>;
          duplicateStrategy?: components['schemas']["DuplicateStrategy"];
        };
        IngestJob: {
          id: string;
          runId: string;
          sourcePath: string;
          status: "pending" | "needs_review" | "imported" | "skipped" | "failed";
          targetPath?: string | null;
          error?: string | null;
          duplicate: boolean;
          duplicateStrategy?: components['schemas']["DuplicateStrategy"] | null;
          createdAt: string;
          updatedAt: string;
        };
        Conflict: {
          id: string;
          filePath: string;
          title: string;
          artistName?: string;
          albumName?: string;
        };
    };
}
