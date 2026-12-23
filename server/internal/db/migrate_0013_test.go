package db

import (
	"context"
	"database/sql"
	"testing"
)

// TestMigrate0013ReplayGainAlbumFreshAndPre0012 verifies 0013 adds nullable
// songs.replay_gain_album on both fresh databases and databases that had
// already applied through 0012, leaving existing rows NULL and recording the
// migration once in the ledger.
func TestMigrate0013ReplayGainAlbumFreshAndPre0012(t *testing.T) {
	ctx := context.Background()

	fresh, err := Open(ctx, ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer fresh.Close()
	if err := Migrate(ctx, fresh); err != nil {
		t.Fatalf("fresh migrate: %v", err)
	}
	assertReplayGainAlbumColumn(t, fresh)

	pre, err := Open(ctx, ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer pre.Close()
	entries, err := migrationsFS.ReadDir("migrations")
	if err != nil {
		t.Fatal(err)
	}
	var appliedNames []string
	for _, e := range entries {
		name := e.Name()
		if name == "0013_replaygain_album_gain.sql" {
			continue
		}
		execMigrationFile(t, pre, name)
		appliedNames = append(appliedNames, name)
	}
	recordApplied(t, pre, appliedNames...)

	if _, err := pre.ExecContext(ctx,
		`INSERT INTO songs (id, title, file_path, mtime, checksum, active, replay_gain)
		 VALUES ('s1', 'S1', '/s1.flac', 1, 'c1', 1, -6.5)`); err != nil {
		t.Fatalf("seed pre-0013 song: %v", err)
	}
	if err := Migrate(ctx, pre); err != nil {
		t.Fatalf("pre-0013 migrate: %v", err)
	}
	assertReplayGainAlbumColumn(t, pre)
	if err := Migrate(ctx, pre); err != nil {
		t.Fatalf("second migrate: %v", err)
	}

	var albumGain *float64
	var trackGain float64
	if err := pre.QueryRow(`SELECT replay_gain, replay_gain_album FROM songs WHERE id = 's1'`).
		Scan(&trackGain, &albumGain); err != nil {
		t.Fatalf("query migrated song: %v", err)
	}
	if trackGain != -6.5 || albumGain != nil {
		t.Fatalf("pre-existing row replay_gain=%v replay_gain_album=%v, want -6.5 and NULL", trackGain, albumGain)
	}
	var ledger int
	if err := pre.QueryRow(`SELECT COUNT(1) FROM schema_migrations WHERE filename = '0013_replaygain_album_gain.sql'`).Scan(&ledger); err != nil || ledger != 1 {
		t.Fatalf("0013 ledger rows = %d (err %v), want 1", ledger, err)
	}
}

func assertReplayGainAlbumColumn(t *testing.T, database *sql.DB) {
	t.Helper()
	var n int
	if err := database.QueryRow(`SELECT COUNT(replay_gain_album) FROM songs`).Scan(&n); err != nil {
		t.Fatalf("replay_gain_album must be queryable after 0013: %v", err)
	}
}
