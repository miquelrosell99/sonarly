package db

import (
	"context"
	"regexp"
	"testing"
)

// TestMigrate0012StarredAtFreshAndPre0011 verifies 0012 adds nullable starred_at
// columns on fresh databases AND on databases that already applied through 0011,
// backfills starred = 1 rows to ISO-ms UTC strings, leaves starred = 0 rows NULL,
// and never re-applies on a subsequent Migrate run.
func TestMigrate0012StarredAtFreshAndPre0011(t *testing.T) {
	ctx := context.Background()

	// Fresh path: full Migrate from an empty database.
	fresh, err := Open(ctx, ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer fresh.Close()
	if err := Migrate(ctx, fresh); err != nil {
		t.Fatalf("fresh migrate: %v", err)
	}

	// Pre-0011 database: apply every migration file except 0012 and record them.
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
		if name == "0012_starred_at.sql" {
			continue
		}
		execMigrationFile(t, pre, name)
		appliedNames = append(appliedNames, name)
	}
	recordApplied(t, pre, appliedNames...)

	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := pre.ExecContext(ctx, q, args...); err != nil {
			t.Fatalf("seed exec (%s): %v", q, err)
		}
	}
	exec(`INSERT INTO users (id, username, password_hash, is_admin) VALUES ('u1', 'alice', 'x', 0)`)
	exec(`INSERT INTO artists (id, name) VALUES ('ar1', 'A1'), ('ar2', 'A2')`)
	exec(`INSERT INTO albums (id, name) VALUES ('al1', 'Al1'), ('al2', 'Al2')`)
	exec(`INSERT INTO songs (id, title, file_path, mtime, checksum, active) VALUES
		('s1', 'S1', '/s1.mp3', 1, 'c1', 1), ('s2', 'S2', '/s2.mp3', 1, 'c2', 1)`)
	exec(`INSERT INTO playlists (id, name, owner_id) VALUES ('pl1', 'P1', 'u1'), ('pl2', 'P2', 'u1')`)
	exec(`INSERT INTO user_songs (user_id, song_id, starred, last_played) VALUES ('u1', 's1', 1, '2024-01-01T00:00:00.000Z'), ('u1', 's2', 0, NULL)`)
	exec(`INSERT INTO user_albums (user_id, album_id, starred) VALUES ('u1', 'al1', 1), ('u1', 'al2', 0)`)
	exec(`INSERT INTO user_artists (user_id, artist_id, starred) VALUES ('u1', 'ar1', 1), ('u1', 'ar2', 0)`)
	exec(`INSERT INTO user_playlists (user_id, playlist_id, starred) VALUES ('u1', 'pl1', 1), ('u1', 'pl2', 0)`)

	if err := Migrate(ctx, pre); err != nil {
		t.Fatalf("pre-0011 migrate: %v", err)
	}

	isoRe := regexp.MustCompile(`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$`)
	for _, check := range []struct{ table, idCol, starredID, unstarredID string }{
		{"user_songs", "song_id", "s1", "s2"},
		{"user_albums", "album_id", "al1", "al2"},
		{"user_artists", "artist_id", "ar1", "ar2"},
		{"user_playlists", "playlist_id", "pl1", "pl2"},
	} {
		var got *string
		if err := pre.QueryRow(`SELECT starred_at FROM `+check.table+` WHERE user_id = 'u1' AND `+check.idCol+` = ?`, check.starredID).Scan(&got); err != nil {
			t.Fatalf("%s starred row query: %v", check.table, err)
		}
		if got == nil || !isoRe.MatchString(*got) {
			t.Fatalf("%s starred=1 backfill = %v, want ISO-ms Z string (not last_played or NULL)", check.table, got)
		}
		var unstarred *string
		if err := pre.QueryRow(`SELECT starred_at FROM `+check.table+` WHERE user_id = 'u1' AND `+check.idCol+` = ?`, check.unstarredID).Scan(&unstarred); err != nil {
			t.Fatalf("%s unstarred row query: %v", check.table, err)
		}
		if unstarred != nil {
			t.Fatalf("%s starred=0 starred_at = %v, want NULL", check.table, *unstarred)
		}
	}

	// Ledger records 0012 exactly once and a second Migrate does not restamp rows.
	var before string
	if err := pre.QueryRow(`SELECT starred_at FROM user_songs WHERE song_id = 's1'`).Scan(&before); err != nil {
		t.Fatal(err)
	}
	if err := Migrate(ctx, pre); err != nil {
		t.Fatalf("second migrate: %v", err)
	}
	var after string
	if err := pre.QueryRow(`SELECT starred_at FROM user_songs WHERE song_id = 's1'`).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if before != after {
		t.Fatalf("re-run Migrate restamped starred_at: %s -> %s", before, after)
	}
	var ledger int
	if err := pre.QueryRow(`SELECT COUNT(*) FROM schema_migrations WHERE filename = '0012_starred_at.sql'`).Scan(&ledger); err != nil || ledger != 1 {
		t.Fatalf("0012 ledger rows = %d (err %v), want 1", ledger, err)
	}
	for _, table := range []string{"user_songs", "user_albums", "user_artists", "user_playlists"} {
		var nullable int
		if err := fresh.QueryRow(`SELECT "notnull" FROM pragma_table_info(?) WHERE name = 'starred_at'`, table).Scan(&nullable); err != nil || nullable != 0 {
			t.Fatalf("fresh %s.starred_at must exist and be nullable (notnull=%d, err=%v)", table, nullable, err)
		}
	}
}
