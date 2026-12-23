package library_test

import (
	"context"
	"testing"

	"github.com/miquelrosell99/sonarly/server/internal/audio"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
)

// TestPersistReplayGainAlbumRoundTripAndRescanPreserve catches regressions
// where album gain is dropped on insert or wiped by a merge rescan whose tag
// read returned no album gain.
func TestPersistReplayGainAlbumRoundTripAndRescanPreserve(t *testing.T) {
	database := openDB(t)
	ctx := context.Background()
	libID := "lib-rg"
	addLibrary(t, database, libID, t.TempDir())

	meta := &audio.Metadata{
		Title: "RG Track", Artists: []string{"RG Artist"}, Album: "RG Album",
		ReplayGainTrack: -6.25, ReplayGainAlbum: -3.5,
	}
	id, err := library.PersistSong(ctx, database, library.PersistInput{
		Path: "/lib/rg/song.flac", Meta: meta, Mtime: 1, Checksum: "sum1", LibraryID: &libID,
	})
	if err != nil {
		t.Fatalf("initial persist: %v", err)
	}

	readGains := func() (track, album *float64) {
		t.Helper()
		if err := database.QueryRow(`SELECT replay_gain, replay_gain_album FROM songs WHERE id = ?`, id).
			Scan(&track, &album); err != nil {
			t.Fatalf("query gains: %v", err)
		}
		return track, album
	}

	track, album := readGains()
	if track == nil || *track != -6.25 || album == nil || *album != -3.5 {
		t.Fatalf("initial gains = (%v, %v), want (-6.25, -3.5)", track, album)
	}

	// Rescan merge with album gain absent preserves stored album gain.
	metaAbsent := &audio.Metadata{
		Title: "RG Track", Artists: []string{"RG Artist"}, Album: "RG Album",
		ReplayGainTrack: 0,
	}
	if _, err := library.PersistSong(ctx, database, library.PersistInput{
		ExistingID: &id, Path: "/lib/rg/song.flac", Meta: metaAbsent, Mtime: 2, Checksum: "sum2",
		LibraryID: &libID, Merge: library.PersistMerge{Aggregate: true},
	}); err != nil {
		t.Fatalf("merge persist: %v", err)
	}
	track, album = readGains()
	if track == nil || *track != -6.25 || album == nil || *album != -3.5 {
		t.Fatalf("merge-preserved gains = (%v, %v), want (-6.25, -3.5)", track, album)
	}

	// Explicit new album gain on merge replaces stored value.
	metaNew := &audio.Metadata{
		Title: "RG Track", Artists: []string{"RG Artist"}, Album: "RG Album",
		ReplayGainAlbum: -1.75,
	}
	if _, err := library.PersistSong(ctx, database, library.PersistInput{
		ExistingID: &id, Path: "/lib/rg/song.flac", Meta: metaNew, Mtime: 3, Checksum: "sum3",
		LibraryID: &libID, Merge: library.PersistMerge{ReplacePresentOnly: true},
	}); err != nil {
		t.Fatalf("second merge persist: %v", err)
	}
	_, album = readGains()
	if album == nil || *album != -1.75 {
		t.Fatalf("updated album gain = %v, want -1.75", album)
	}
}
