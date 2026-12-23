package db

import (
	"context"
	"testing"
)

func TestPlayQueueMigrationAfter0011AndFresh(t *testing.T) {
	for _, tc := range []struct {
		name         string
		preApply0011 bool
	}{
		{"fresh database runs 0010 in lexical chain", false},
		{"database with 0011 already applied applies pending 0010 by filename ledger", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()
			database, err := Open(ctx, ":memory:")
			if err != nil {
				t.Fatal(err)
			}
			defer database.Close()

			if tc.preApply0011 {
				files := []string{
					"0001_baseline.sql", "0002_job_payload.sql", "0003_search_fts.sql",
					"0004_search_fts_backfill_fix.sql", "0005_normalize_legacy_numerics.sql",
					"0006_share_download.sql", "0007_song_codec.sql", "0008_user_library_owner.sql",
					"0009_user_storage_quota.sql", "0011_api_key_metadata.sql",
				}
				for _, f := range files {
					execMigrationFile(t, database, f)
				}
				recordApplied(t, database, files...)
			}

			if err := Migrate(ctx, database); err != nil {
				t.Fatalf("Migrate: %v", err)
			}

			var tableCount int
			if err := database.QueryRow(
				`SELECT COUNT(1) FROM sqlite_master WHERE type = 'table' AND name = 'user_play_queues'`).Scan(&tableCount); err != nil || tableCount != 1 {
				t.Fatalf("user_play_queues table count = %d (err %v), want 1", tableCount, err)
			}

			for _, col := range []string{"user_id", "song_ids", "current_song_id", "position_ms", "updated_at"} {
				var n int
				if err := database.QueryRow(
					`SELECT COUNT(1) FROM pragma_table_info('user_play_queues') WHERE name = ?`, col).Scan(&n); err != nil || n != 1 {
					t.Fatalf("column %s count = %d (err %v), want 1", col, n, err)
				}
			}

			// Ledger records both 0010 and 0011 exactly once, and re-running Migrate is a no-op.
			for _, f := range []string{"0010_user_play_queues.sql", "0011_api_key_metadata.sql"} {
				var n int
				if err := database.QueryRow(`SELECT COUNT(1) FROM schema_migrations WHERE filename = ?`, f).Scan(&n); err != nil || n != 1 {
					t.Fatalf("ledger rows for %s = %d (err %v), want 1", f, n, err)
				}
			}
			if err := Migrate(ctx, database); err != nil {
				t.Fatalf("second Migrate: %v", err)
			}

			// FK cascade: deleting a user removes only their play-queue row.
			exec := func(q string, args ...any) {
				t.Helper()
				if _, err := database.Exec(q, args...); err != nil {
					t.Fatalf("exec %s: %v", q, err)
				}
			}
			exec(`INSERT INTO users (id, username, password_hash) VALUES ('u-pq-a', 'pq-a', 'x'), ('u-pq-b', 'pq-b', 'x')`)
			exec(`INSERT INTO user_play_queues (user_id, song_ids, position_ms, updated_at) VALUES
				('u-pq-a', '["s1"]', 1500, '2026-01-01T00:00:00.000Z'),
				('u-pq-b', '["s2"]', 2500, '2026-01-01T00:00:00.000Z')`)
			exec(`DELETE FROM users WHERE id = 'u-pq-a'`)
			var remaining string
			if err := database.QueryRow(`SELECT user_id FROM user_play_queues`).Scan(&remaining); err != nil || remaining != "u-pq-b" {
				t.Fatalf("after cascade remaining user_id = %q (err %v), want u-pq-b", remaining, err)
			}
		})
	}
}
