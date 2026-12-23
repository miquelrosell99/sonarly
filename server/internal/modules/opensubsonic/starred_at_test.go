package opensubsonic

import (
	"regexp"
	"slices"
	"testing"
)

var isoMillisRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$`)

// TestStarWriteTimestampsIdempotenceAndUnstar proves star=true stamps real ISO-ms
// timestamps, re-star=true preserves the original timestamp (client syncs must
// not reorder favorites), unstar clears starred_at to NULL, and a later re-star
// stamps a fresh timestamp. NULL starred_at on a starred row still renders epoch.
func TestStarWriteTimestampsIdempotenceAndUnstar(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")

	assertJunctionTimestamp := func(table string, wantNonNull bool) string {
		t.Helper()
		var got *string
		if err := app.db.QueryRow(`SELECT starred_at FROM `+table+` WHERE user_id = ?`, testUserID).Scan(&got); err != nil {
			t.Fatalf("query %s starred_at: %v", table, err)
		}
		if !wantNonNull {
			if got != nil {
				t.Fatalf("%s starred_at = %v, want NULL", table, *got)
			}
			return ""
		}
		if got == nil || !isoMillisRe.MatchString(*got) {
			t.Fatalf("%s starred_at = %v, want ISO-ms UTC string", table, got)
		}
		return *got
	}

	app.get(t, authedURL("/rest/star.view",
		"&id="+c.SAbbey1+"&albumId="+c.AlAbbey+"&artistId="+c.ArBeatles), nil)
	s1 := assertJunctionTimestamp("user_songs", true)
	assertJunctionTimestamp("user_albums", true)
	assertJunctionTimestamp("user_artists", true)

	// Pin a known sentinel star time; re-starring must NOT overwrite it.
	const sentinel = "2021-06-07T08:09:10.011Z"
	for _, table := range []string{"user_songs", "user_albums", "user_artists"} {
		app.exec(t, `UPDATE `+table+` SET starred_at = ? WHERE user_id = ?`, sentinel, testUserID)
	}
	app.get(t, authedURL("/rest/star.view",
		"&id="+c.SAbbey1+"&albumId="+c.AlAbbey+"&artistId="+c.ArBeatles), nil)
	for _, table := range []string{"user_songs", "user_albums", "user_artists"} {
		if got := assertJunctionTimestamp(table, true); got != sentinel {
			t.Fatalf("%s re-star changed starred_at to %s, want preserved %s", table, got, sentinel)
		}
	}

	// getSong/getAlbum/getArtist/getArtists also serialize the real timestamp.
	songEnv := assertOK(t, app.get(t, authedURL("/rest/getSong.view", "&id="+c.SAbbey1), nil))
	if got := songEnv["song"].(map[string]any)["starred"]; got != sentinel {
		t.Fatalf("getSong starred = %v, want %s", got, sentinel)
	}
	albumEnv := assertOK(t, app.get(t, authedURL("/rest/getAlbum.view", "&id="+c.AlAbbey), nil))
	if got := albumEnv["album"].(map[string]any)["starred"]; got != sentinel {
		t.Fatalf("getAlbum starred = %v, want %s", got, sentinel)
	}

	// Unstar clears starred_at to NULL.
	app.get(t, authedURL("/rest/unstar.view",
		"&id="+c.SAbbey1+"&albumId="+c.AlAbbey+"&artistId="+c.ArBeatles), nil)
	for _, table := range []string{"user_songs", "user_albums", "user_artists"} {
		assertJunctionTimestamp(table, false)
	}

	// Re-starring after unstar stamps a fresh timestamp (not the old sentinel).
	app.get(t, authedURL("/rest/star.view", "&id="+c.SAbbey1), nil)
	s2 := assertJunctionTimestamp("user_songs", true)
	if s2 < s1 {
		t.Fatalf("fresh star timestamp %s went backwards vs earlier %s", s2, s1)
	}
}

func TestStarredLegacyNullTimestampFallsBackToEpoch(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	app.exec(t, `INSERT INTO user_songs (user_id, song_id, starred) VALUES (?, ?, 1)`, testUserID, c.SAbbey1)

	env := assertOK(t, app.get(t, authedURL("/rest/getStarred.view", ""), nil))
	songs := env["starred"].(map[string]any)["song"].([]any)
	if len(songs) != 1 || songs[0].(map[string]any)["starred"] != epochStarred {
		t.Fatalf("NULL starred_at fallback = %v, want epoch %s", songs, epochStarred)
	}
}

// TestGetStarredChronologicalOrderPerUser pins explicit starred_at values for two
// users starring the same entities in opposite sequences: each caller gets their
// own newest-starred-first order (starred_at DESC, id ASC tie-break) across songs,
// albums, and artists, with NULL timestamps last and absent starred=0 rows.
func TestGetStarredChronologicalOrderPerUser(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false) // alice (lib-a)
	app.seedUser(t, "user-bob", "bob", "bobpass", false)
	c := app.seedCatalog(t, "")
	app.assignLibrary(t, "user-bob", c.LibA)
	app.assignLibrary(t, "user-bob", c.LibB) // bob also reaches lib-b

	// Add a third lib-a song so alice has three starred songs with a tie.
	app.seedSong(t, songSeed{
		ID: "s-abbey-3", Title: "Maxwell", AlbumID: c.AlAbbey, ArtistID: c.ArBeatles,
		LibraryID: c.LibA, Track: 3, Disc: 1, Year: 1969, Duration: 200,
		FilePath: "/music/03.mp3", Active: 1,
	})
	// Artists: seed one extra lib-a artist so alice has 3 starred artists in lib-a.
	app.seedArtist(t, "ar-macca", "Paul McCartney")
	app.seedAlbum(t, "al-mccartney", "McCartney", "ar-macca", 1970)
	app.seedSong(t, songSeed{
		ID: "s-mccartney-1", Title: "Maybe I'm Amazed", AlbumID: "al-mccartney", ArtistID: "ar-macca",
		LibraryID: c.LibA, Track: 1, Disc: 1, Year: 1970, Duration: 240,
		FilePath: "/music/mccartney.mp3", Active: 1,
	})

	for _, row := range [][4]string{
		// table, id, timestamp (alice)
		{"songs", "s-abbey-2", "2025-01-01T10:00:00.000Z"},
		{"songs", "s-abbey-3", "2025-01-03T10:00:00.000Z"},
		{"songs", "s-abbey-1", "2025-01-03T10:00:00.000Z"}, // tie with s-abbey-3 -> id ASC
		{"albums", c.AlAbbey, "2025-01-05T10:00:00.000Z"},
		{"albums", "al-mccartney", "2025-01-02T10:00:00.000Z"},
		{"artists", c.ArBeatles, "2025-01-04T10:00:00.000Z"},
		{"artists", "ar-macca", "2025-01-01T10:00:00.000Z"},
	} {
		app.exec(t, `INSERT INTO user_`+row[0]+` (user_id, `+row[0][:len(row[0])-1]+`_id, starred, starred_at) VALUES (?, ?, 1, ?)`,
			testUserID, row[1], row[2])
	}
	// A starred=0 row must not appear even with a non-null timestamp column value.
	app.exec(t, `INSERT INTO user_songs (user_id, song_id, starred, starred_at) VALUES (?, ?, 0, ?)`,
		testUserID, "s-mccartney-1", "2026-01-01T00:00:00.000Z")

	// Bob stars the same songs in the opposite order — must not affect alice's order.
	app.exec(t, `INSERT INTO user_songs (user_id, song_id, starred, starred_at) VALUES
		(?, ?, 1, '2025-01-06T00:00:00.000Z'), (?, ?, 1, '2025-01-01T00:00:00.000Z')`,
		"user-bob", "s-abbey-2", "user-bob", "s-abbey-3")

	env := assertOK(t, app.get(t, authedURL("/rest/getStarred2.view", ""), nil))
	body := env["starred2"].(map[string]any)
	idsOf := func(key, idKey string) []string {
		list, _ := body[key].([]any)
		out := make([]string, 0, len(list))
		for _, item := range list {
			out = append(out, item.(map[string]any)[idKey].(string))
		}
		return out
	}
	gotSongs := idsOf("song", "id")
	wantSongs := []string{"s-abbey-1", "s-abbey-3", c.SAbbey2}
	if !slices.Equal(gotSongs, wantSongs) {
		t.Fatalf("song order = %v, want %v", gotSongs, wantSongs)
	}
	albums := body["album"].([]any)
	if len(albums) != 2 || albums[0].(map[string]any)["id"] != c.AlAbbey || albums[1].(map[string]any)["id"] != "al-mccartney" {
		t.Fatalf("album order = %v", albums)
	}
	if albums[0].(map[string]any)["starred"] != "2025-01-05T10:00:00.000Z" {
		t.Fatalf("album starred attr = %v", albums[0].(map[string]any)["starred"])
	}
	artists := body["artist"].([]any)
	if len(artists) != 2 || artists[0].(map[string]any)["id"] != c.ArBeatles || artists[1].(map[string]any)["id"] != "ar-macca" {
		t.Fatalf("artist order = %v", artists)
	}
	// First song starred attr is its exact stored starred_at.
	if body["song"].([]any)[0].(map[string]any)["starred"] != "2025-01-03T10:00:00.000Z" {
		t.Fatalf("song starred attr = %v", body["song"].([]any)[0].(map[string]any)["starred"])
	}

	// Bob's order is newest-first on his own starred_at values.
	bobBody := assertOK(t, app.get(t, authedURLAs("bob", "bobpass", "/rest/getStarred.view", ""), nil))["starred"].(map[string]any)
	bobSongs := bobBody["song"].([]any)
	if len(bobSongs) != 2 || bobSongs[0].(map[string]any)["id"] != "s-abbey-2" {
		t.Fatalf("bob song order = %v", bobSongs)
	}
}
