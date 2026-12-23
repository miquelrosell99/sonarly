package opensubsonic

import (
	"encoding/json"
	"reflect"
	"testing"
)

func (a *testApp) interactionState(t *testing.T) map[string]any {
	t.Helper()
	out := map[string]any{}
	for _, q := range []struct{ key, sql string }{
		{"user_songs", `SELECT user_id, song_id, starred, rating FROM user_songs ORDER BY user_id, song_id`},
		{"user_albums", `SELECT user_id, album_id, starred FROM user_albums ORDER BY user_id, album_id`},
		{"user_artists", `SELECT user_id, artist_id, starred FROM user_artists ORDER BY user_id, artist_id`},
		{"songs_avg", `SELECT id, average_rating FROM songs ORDER BY id`},
	} {
		rows, err := a.db.Query(q.sql)
		if err != nil {
			t.Fatal(err)
		}
		cols, _ := rows.Columns()
		var list []map[string]any
		for rows.Next() {
			vals := make([]any, len(cols))
			ptrs := make([]any, len(cols))
			for i := range vals {
				ptrs[i] = &vals[i]
			}
			if err := rows.Scan(ptrs...); err != nil {
				rows.Close()
				t.Fatal(err)
			}
			m := map[string]any{}
			for i, c := range cols {
				if b, ok := vals[i].([]byte); ok {
					m[c] = string(b)
				} else {
					m[c] = vals[i]
				}
			}
			list = append(list, m)
		}
		rows.Close()
		out[q.key] = list
	}
	raw, _ := json.Marshal(out)
	var norm map[string]any
	_ = json.Unmarshal(raw, &norm)
	return norm
}

func TestOpenSubsonicStarringAndRatingScopeMatrix(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")

	// Extra entities: NULL-library album/artist/song, inactive song in lib-a,
	// and an artist/album with only inactive songs.
	app.exec(t, `INSERT INTO artists (id, name, active) VALUES ('ar-null', 'Null Artist', 1), ('ar-inact', 'Inactive Artist', 0)`)
	app.exec(t, `INSERT INTO albums (id, name, artist_id, active) VALUES ('al-null', 'Null Album', 'ar-null', 1), ('al-inact', 'Inactive Album', 'ar-inact', 0)`)
	app.exec(t, `INSERT INTO songs (id, title, file_path, mtime, checksum, active, library_id, album_id, artist_id) VALUES
		('s-null', 'Null Song', '/null.mp3', 0, 'sn', 1, NULL, 'al-null', 'ar-null'),
		('s-inact', 'Inactive Song', '/inact.mp3', 0, 'si', 0, 'lib-a', NULL, NULL),
		('s-only-inact', 'Only Inactive', '/oi.mp3', 0, 'soi', 0, 'lib-a', 'al-inact', 'ar-inact')`)

	// Pre-existing user state: alice already starred s-abbey-1 and rated it 5;
	// admin rated s-abbey-1 = 3 (average_rating = 4). Denied writes must leave
	// every junction row and aggregate byte-for-byte identical.
	app.exec(t, `INSERT INTO user_songs (user_id, song_id, starred, rating) VALUES (?, ?, 1, 5), (?, ?, 1, 3)`,
		testUserID, c.SAbbey1, c.Admin, c.SAbbey1)
	app.exec(t, `UPDATE songs SET average_rating = 4 WHERE id = ?`, c.SAbbey1)

	type target struct {
		param string
		id    string
	}
	// Each case is exercised as a sole id AND mixed with a valid in-scope id
	// (all-or-nothing check for multi-id star/unstar).
	deniedForAlice := []target{
		{"id", c.SLow1}, {"albumId", c.AlLow}, {"artistId", c.ArBowie},
		{"id", "s-null"}, {"albumId", "al-null"}, {"artistId", "ar-null"},
		{"id", "s-inact"}, {"albumId", "al-inact"}, {"artistId", "ar-inact"},
		{"id", "s-missing"}, {"albumId", "al-missing"}, {"artistId", "ar-missing"},
	}

	aliceURL := func(path, extra string) string { return authedURL(path, extra) }
	adminURL := func(path, extra string) string { return authedURLAs("root", "adminpass", path, extra) }

	for _, endpoint := range []string{"/rest/star.view", "/rest/unstar.view", "/rest/setRating.view"} {
		extraSuffix := ""
		if endpoint == "/rest/setRating.view" {
			extraSuffix = "&rating=4.5"
		}
		for _, tc := range deniedForAlice {
			if endpoint == "/rest/setRating.view" && tc.param != "id" {
				continue // setRating only takes a song id
			}
			before := app.interactionState(t)
			rec := app.get(t, aliceURL(endpoint, "&"+tc.param+"="+tc.id+extraSuffix), nil)
			assertFailed(t, rec, CodeForbidden)

			// Multi-id endpoints (star/unstar): all-or-nothing with a valid id.
			if endpoint != "/rest/setRating.view" {
				multiExtra := extraSuffix
				switch tc.param {
				case "id":
					multiExtra += "&id=" + c.SAbbey2
				case "albumId":
					multiExtra += "&albumId=" + c.AlAbbey + "&id=" + c.SAbbey2
				case "artistId":
					multiExtra += "&artistId=" + c.ArBeatles + "&id=" + c.SAbbey2
				}
				multiRec := app.get(t, aliceURL(endpoint, "&"+tc.param+"="+tc.id+multiExtra), nil)
				assertFailed(t, multiRec, CodeForbidden)
			}

			after := app.interactionState(t)
			if !reflect.DeepEqual(before, after) {
				t.Fatalf("denied %s %v mutated junction rows or average_rating", endpoint, tc)
			}
		}

		// Admin is global across libraries and NULL library_id, but inactive and
		// nonexistent ids still answer 70 for admins too.
		for _, tc := range []target{
			{"id", c.SLow1}, {"albumId", c.AlLow}, {"artistId", c.ArBowie},
			{"id", "s-null"}, {"albumId", "al-null"}, {"artistId", "ar-null"},
		} {
			if endpoint == "/rest/setRating.view" && tc.param != "id" {
				continue
			}
			rec := app.get(t, adminURL(endpoint, "&"+tc.param+"="+tc.id+extraSuffix), nil)
			assertOK(t, rec)
		}
		for _, tc := range []target{{"id", "s-inact"}, {"albumId", "al-inact"}, {"artistId", "ar-inact"}, {"id", "s-missing"}} {
			if endpoint == "/rest/setRating.view" && tc.param != "id" {
				continue
			}
			before := app.interactionState(t)
			rec := app.get(t, adminURL(endpoint, "&"+tc.param+"="+tc.id+extraSuffix), nil)
			assertFailed(t, rec, CodeForbidden)
			if after := app.interactionState(t); !reflect.DeepEqual(before, after) {
				t.Fatalf("admin denied %s %v mutated state", endpoint, tc)
			}
		}
	}

	// Rating validation still answers 10 (not 70) on invalid rating values.
	rec := app.get(t, aliceURL("/rest/setRating.view", "&id="+c.SAbbey1+"&rating=4.7"), nil)
	assertFailed(t, rec, CodeMissingParam)

	// Allowed in-scope calls still write and recompute average_rating.
	rec = app.get(t, aliceURL("/rest/setRating.view", "&id="+c.SAbbey1+"&rating=2"), nil)
	assertOK(t, rec)
	var avg float64
	if err := app.db.QueryRow(`SELECT average_rating FROM songs WHERE id = ?`, c.SAbbey1).Scan(&avg); err != nil {
		t.Fatal(err)
	}
	if avg != 2.5 { // (2 + 3) / 2 — only authorized rows contribute
		t.Fatalf("average_rating = %v, want 2.5", avg)
	}
}
