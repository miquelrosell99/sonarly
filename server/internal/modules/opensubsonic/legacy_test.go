package opensubsonic

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

// seedZebraCrossLibrary adds matching "Zebra" artist/album/song triples in
// lib-a (alice's scope), lib-b (admin-only), and a NULL-library active song.
func seedZebraCrossLibrary(t *testing.T, app *testApp, c catalogIDs) {
	t.Helper()
	app.seedArtist(t, "ar-zebra-a", "Zebra Band")
	app.seedAlbum(t, "al-zebra-a", "Zebra Album", "ar-zebra-a", 2020)
	app.seedSong(t, songSeed{
		ID: "s-zebra-a", Title: "Zebra Song", AlbumID: "al-zebra-a", ArtistID: "ar-zebra-a",
		LibraryID: c.LibA, Track: 1, Disc: 1, Year: 2020, Duration: 100,
		FilePath: "/music/zebra-a.mp3", Active: 1, MediaType: "audio/mpeg",
	})
	app.seedArtist(t, "ar-zebra-b", "Zebra Band B")
	app.seedAlbum(t, "al-zebra-b", "Zebra Album B", "ar-zebra-b", 2021)
	app.seedSong(t, songSeed{
		ID: "s-zebra-b", Title: "Zebra Song B", AlbumID: "al-zebra-b", ArtistID: "ar-zebra-b",
		LibraryID: c.LibB, Track: 1, Disc: 1, Year: 2021, Duration: 110,
		FilePath: "/music/zebra-b.mp3", Active: 1, MediaType: "audio/mpeg",
	})
	app.exec(t, `INSERT INTO songs (id, title, file_path, mtime, checksum, active, library_id)
		VALUES ('s-zebra-null', 'Zebra Null Song', '/music/zebra-null.mp3', 1, 'c-zn', 1, NULL)`)
}

func TestSearch2ShapeParamsAndScopeMatrix(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false) // alice (lib-a)
	c := app.seedCatalog(t, "")
	seedZebraCrossLibrary(t, app, c)

	// Missing query param -> code 10 (JSON and XML), unlike present-empty query.
	rec := app.get(t, authedURL("/rest/search2.view", ""), nil)
	if !strings.Contains(rec.Body.String(), `"code":10`) || !strings.Contains(rec.Body.String(), `"status":"failed"`) {
		t.Fatalf("missing query must answer code 10: %s", rec.Body.String())
	}
	xmlErr := app.get(t, authedURL("/rest/search2.view", "&f=xml"), nil).Body.String()
	if !strings.Contains(xmlErr, `<error code="10"`) {
		t.Fatalf("XML missing query error:\n%s", xmlErr)
	}

	// Non-admin scoped results: only lib-a Zebra entities appear, under searchResult2.
	env := assertOK(t, app.get(t, authedURL("/rest/search2.view", "&query=Zebra"), nil))
	sr2, ok := env["searchResult2"].(map[string]any)
	if !ok {
		t.Fatalf("missing searchResult2: %v", env)
	}
	artists := sr2["artist"].([]any)
	albums := sr2["album"].([]any)
	songs := sr2["song"].([]any)
	if len(artists) != 1 || artists[0].(map[string]any)["id"] != "ar-zebra-a" {
		t.Fatalf("scoped artists = %v", artists)
	}
	if len(albums) != 1 || albums[0].(map[string]any)["id"] != "al-zebra-a" || albums[0].(map[string]any)["isDir"] != true {
		t.Fatalf("scoped albums = %v", albums)
	}
	if len(songs) != 1 || songs[0].(map[string]any)["id"] != "s-zebra-a" ||
		songs[0].(map[string]any)["contentType"] == nil || songs[0].(map[string]any)["contentType"] == "" {
		t.Fatalf("scoped songs = %v", songs)
	}

	// Identical result body to search3 for the same query (same DTO types + matcher).
	sr3 := assertOK(t, app.get(t, authedURL("/rest/search3.view", "&query=Zebra"), nil))["searchResult3"]
	if !reflect.DeepEqual(sr2, sr3) {
		t.Fatalf("search2 body differs from search3:\n%v\n%v", sr2, sr3)
	}

	// Admin sees lib-a, lib-b and NULL-library active matches (global active).
	adminSR := assertOK(t, app.get(t, authedURLAs("root", "adminpass", "/rest/search2.view", "&query=Zebra"), nil))["searchResult2"].(map[string]any)
	if len(adminSR["artist"].([]any)) != 2 || len(adminSR["album"].([]any)) != 2 || len(adminSR["song"].([]any)) != 3 {
		t.Fatalf("admin search2 counts wrong: %v", adminSR)
	}

	// XML element names: <searchResult2><artist .../><album .../><song .../></searchResult2>
	xmlBody := app.get(t, authedURL("/rest/search2.view", "&query=Zebra&f=xml"), nil).Body.String()
	for _, want := range []string{"<searchResult2>", `<artist id="ar-zebra-a"`, `<album id="al-zebra-a"`, `<song id="s-zebra-a"`} {
		if !strings.Contains(xmlBody, want) {
			t.Fatalf("search2 XML missing %q:\n%s", want, xmlBody)
		}
	}
	if strings.Contains(xmlBody, "zebra-b") || strings.Contains(xmlBody, "<artists>") || strings.Contains(xmlBody, "<songs>") {
		t.Fatalf("search2 XML leaked out-of-scope or wrong wrapper tags:\n%s", xmlBody)
	}

	// Present-but-empty query follows B6 pagination (NOT code 10).
	emptyQ := assertOK(t, app.get(t, authedURL("/rest/search2.view", "&query="), nil))["searchResult2"].(map[string]any)
	if len(emptyQ["artist"].([]any)) == 0 || len(emptyQ["song"].([]any)) == 0 {
		t.Fatalf("present-empty query should browse scope like search3: %v", emptyQ)
	}

	// Quote stripping matches search3 (surrounding quotes removed from term).
	quoteEnv := assertOK(t, app.get(t, authedURL("/rest/search2.view", "&query=%22Zebra%20Band%22"), nil))["searchResult2"].(map[string]any)
	if len(quoteEnv["artist"].([]any)) != 1 || quoteEnv["artist"].([]any)[0].(map[string]any)["id"] != "ar-zebra-a" {
		t.Fatalf("quoted search2 term should match Zebra Band: %v", quoteEnv)
	}

	// LIKE metacharacters escaped: `%` matches only names containing a literal `%`.
	app.exec(t, `INSERT INTO albums (id, name, active) VALUES ('al-pct', '100% Hits', 1)`)
	app.exec(t, `UPDATE songs SET album_id = 'al-pct' WHERE id = ?`, c.SAbbey1)
	pctEnv := assertOK(t, app.get(t, authedURL("/rest/search2.view", "&query=%25"), nil))["searchResult2"].(map[string]any)
	pctAlbums := pctEnv["album"].([]any)
	if len(pctAlbums) != 1 || pctAlbums[0].(map[string]any)["id"] != "al-pct" {
		t.Fatalf("escaped %% search = %v, want only literal 100%% Hits", pctEnv)
	}
	app.exec(t, `UPDATE songs SET album_id = ? WHERE id = ?`, c.AlAbbey, c.SAbbey1)

	// Count clamp 500 and offset pagination.
	clamped := assertOK(t, app.get(t, authedURL("/rest/search2.view", "&query=Zebra&artistCount=9999&albumCount=9999&songCount=9999"), nil))
	if len(clamped["searchResult2"].(map[string]any)["artist"].([]any)) != 1 {
		t.Fatal("artistCount clamp failed")
	}
	paged := assertOK(t, app.get(t, authedURL("/rest/search2.view", "&query=&artistCount=1&artistOffset=1"), nil))["searchResult2"].(map[string]any)
	if len(paged["artist"].([]any)) != 1 {
		t.Fatalf("artistCount=1 pagination = %v", paged)
	}

	// Empty result omits artist/album/song keys in JSON and elements in XML (B6/E7).
	noneEnv := assertOK(t, app.get(t, authedURL("/rest/search2.view", "&query=zzzznohits999"), nil))
	noneSR := noneEnv["searchResult2"].(map[string]any)
	for _, k := range []string{"artist", "album", "song"} {
		if _, present := noneSR[k]; present {
			t.Fatalf("empty search2 result must omit key %q, got %v", k, noneSR)
		}
	}
	noneXML := app.get(t, authedURL("/rest/search2.view", "&query=zzzznohits999&f=xml"), nil).Body.String()
	if !strings.Contains(noneXML, "<searchResult2>") || strings.Contains(noneXML, "<artist") || strings.Contains(noneXML, "<album") || strings.Contains(noneXML, "<song") {
		t.Fatalf("empty search2 XML elements must be omitted:\n%s", noneXML)
	}

	// Anonymous callers are rejected by the /rest auth hook (code 10).
	anon := app.get(t, "/rest/search2.view?query=Zebra", nil)
	if anon.Body.String() != rec.Body.String() && !strings.Contains(anon.Body.String(), `"code":10`) {
		t.Fatalf("anonymous search2 should fail auth with code 10: %s", anon.Body.String())
	}
}

func TestGetMusicDirectoryAlbumArtistFolderAndScope(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false) // alice (lib-a)
	c := app.seedCatalog(t, "")
	// A second lib-a album for The Beatles so artist directory order is asserted.
	app.seedAlbum(t, "al-beatles-2", "Revolver", c.ArBeatles, 1966)
	app.seedSong(t, songSeed{
		ID: "s-revolver-1", Title: "Taxman", AlbumID: "al-beatles-2", ArtistID: c.ArBeatles,
		LibraryID: c.LibA, Track: 1, Disc: 1, Year: 1966, Duration: 150,
		FilePath: "/music/revolver1.mp3", Active: 1, MediaType: "audio/mpeg",
	})
	app.exec(t, `INSERT INTO songs (id, title, file_path, mtime, checksum, active, library_id)
		VALUES ('s-null-dir', 'Null Dir', '/music/nulldir.mp3', 1, 'cnd', 1, NULL)`)

	// 1. Album id -> directory with full Song children ordered by disc/track.
	env := assertOK(t, app.get(t, authedURL("/rest/getMusicDirectory.view", "&id="+c.AlAbbey), nil))
	dir := env["directory"].(map[string]any)
	if dir["id"] != c.AlAbbey || dir["name"] != "Abbey Road" || dir["parent"] != c.ArBeatles {
		t.Fatalf("album directory header = %v", dir)
	}
	children := dir["child"].([]any)
	if len(children) != 2 || children[0].(map[string]any)["id"] != c.SAbbey1 || children[1].(map[string]any)["id"] != c.SAbbey2 {
		t.Fatalf("album directory children order = %v", children)
	}
	for _, ch := range children {
		cm := ch.(map[string]any)
		if cm["contentType"] == nil || cm["contentType"] == "" || cm["isDir"] != false || cm["albumId"] != c.AlAbbey {
			t.Fatalf("directory song child missing full Child fields: %v", cm)
		}
	}
	xmlAlbum := app.get(t, authedURL("/rest/getMusicDirectory.view", "&id="+c.AlAbbey+"&f=xml"), nil).Body.String()
	if !strings.Contains(xmlAlbum, `<directory id="`+c.AlAbbey+`" name="Abbey Road" parent="`+c.ArBeatles+`">`) ||
		strings.Count(xmlAlbum, "<child ") != 2 ||
		!strings.Contains(xmlAlbum, `contentType="audio/mpeg"`) || !strings.Contains(xmlAlbum, `isDir="false"`) {
		t.Fatalf("album directory XML shape wrong:\n%s", xmlAlbum)
	}

	// 2. Artist id -> directory with Album children (isDir=true, ordered year/name).
	adir := assertOK(t, app.get(t, authedURL("/rest/getMusicDirectory.view", "&id="+c.ArBeatles), nil))["directory"].(map[string]any)
	if adir["id"] != c.ArBeatles || adir["name"] != "The Beatles" {
		t.Fatalf("artist directory header = %v", adir)
	}
	if _, hasParent := adir["parent"]; hasParent {
		t.Fatalf("artist directory omits parent: %v", adir)
	}
	achild := adir["child"].([]any)
	if len(achild) != 2 || achild[0].(map[string]any)["id"] != "al-beatles-2" || achild[1].(map[string]any)["id"] != c.AlAbbey {
		t.Fatalf("artist directory album order = %v, want Revolver (1966) then Abbey Road (1969)", achild)
	}
	if achild[0].(map[string]any)["isDir"] != true {
		t.Fatalf("artist directory album child must have isDir=true: %v", achild[0])
	}
	xmlArtist := app.get(t, authedURL("/rest/getMusicDirectory.view", "&id="+c.ArBeatles+"&f=xml"), nil).Body.String()
	if strings.Count(xmlArtist, "<child ") != 2 || !strings.Contains(xmlArtist, `isDir="true"`) || strings.Contains(xmlArtist, `contentType=`) {
		t.Fatalf("artist directory XML shape wrong:\n%s", xmlArtist)
	}

	// 3. Library folder id from getMusicFolders -> albums of that library in scope.
	fdir := assertOK(t, app.get(t, authedURL("/rest/getMusicDirectory.view", "&id="+c.LibA), nil))["directory"].(map[string]any)
	if fdir["id"] != c.LibA || fdir["name"] != "Alpha" {
		t.Fatalf("folder directory header = %v", fdir)
	}
	if fch := fdir["child"].([]any); len(fch) != 2 || fch[0].(map[string]any)["id"] != c.AlAbbey || fch[1].(map[string]any)["id"] != "al-beatles-2" {
		t.Fatalf("folder directory children = %v, want [AlAbbey al-beatles-2]", fch)
	}

	// Navigation from getIndexes artist ids works end-to-end.
	idx := assertOK(t, app.get(t, authedURL("/rest/getIndexes.view", ""), nil))["indexes"].(map[string]any)
	artistsInIndex := idx["index"].([]any)[0].(map[string]any)["artist"].([]any)
	firstArtistID := artistsInIndex[0].(map[string]any)["id"].(string)
	navDir := assertOK(t, app.get(t, authedURL("/rest/getMusicDirectory.view", "&id="+firstArtistID), nil))["directory"].(map[string]any)
	navChild := navDir["child"].([]any)
	if len(navChild) == 0 {
		t.Fatalf("getIndexes artist %s yielded empty getMusicDirectory children", firstArtistID)
	}
	navAlbumID := navChild[0].(map[string]any)["id"].(string)
	navAlbumDir := assertOK(t, app.get(t, authedURL("/rest/getMusicDirectory.view", "&id="+navAlbumID), nil))["directory"].(map[string]any)
	if len(navAlbumDir["child"].([]any)) == 0 {
		t.Fatalf("getIndexes->artist->album directory had no song children")
	}

	// Scope & error matrix (all HTTP 200 enveloped).
	expectCode := func(target string, want float64) {
		t.Helper()
		rec := app.get(t, target, nil)
		if rec.Code != 200 {
			t.Fatalf("%s HTTP %d", target, rec.Code)
		}
		var outer map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &outer); err != nil {
			t.Fatal(err)
		}
		m := outer["subsonic-response"].(map[string]any)
		code := float64(0)
		if m["status"] == "failed" {
			code = m["error"].(map[string]any)["code"].(float64)
		}
		if code != want {
			t.Fatalf("%s code = %v, want %v (body %s)", target, code, want, rec.Body.String())
		}
	}
	expectCode(authedURL("/rest/getMusicDirectory.view", ""), 10)
	expectCode(authedURL("/rest/getMusicDirectory.view", "&id="), 10)
	for _, bad := range []string{
		c.AlLow,      // lib-b album out of scope
		c.ArBowie,    // lib-b artist out of scope (no lib-a song with primary artist Bowie)
		c.LibB,       // lib-b folder out of scope
		"s-null-dir", // song id is not a directory id (and NULL-library is admin-only)
		"no-such-id", // nonexistent
	} {
		expectCode(authedURL("/rest/getMusicDirectory.view", "&id="+bad), 70)
	}
	// Inactive album -> 70 even for admin.
	app.exec(t, `UPDATE albums SET active = 0 WHERE id = ?`, c.AlAbbey)
	expectCode(authedURLAs("root", "adminpass", "/rest/getMusicDirectory.view", "&id="+c.AlAbbey), 70)
	app.exec(t, `UPDATE albums SET active = 1 WHERE id = ?`, c.AlAbbey)

	// Anonymous caller rejected by auth hook.
	anon := app.get(t, "/rest/getMusicDirectory.view?id="+c.AlAbbey, nil)
	if !strings.Contains(anon.Body.String(), `"code":10`) {
		t.Fatalf("anonymous getMusicDirectory should fail auth 10: %s", anon.Body.String())
	}
}
