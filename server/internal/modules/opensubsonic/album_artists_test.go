package opensubsonic

import (
	"encoding/json"
	"encoding/xml"
	"strings"
	"testing"
)

// TestAlbumArtistsFromJunctionJSONAndXML pins X7's Slice 4 delta: a multi-artist
// compilation song's `albumArtists` comes from the `album_artists` junction in
// junction position order (NOT song_artists, and not necessarily album.artist_id
// alone), rendered as repeated `<albumArtists id= name=>` elements in XML and a
// non-null `albumArtists` array of {id,name} in JSON. Songs on an album with no
// `album_artists` rows fall back to the song artists copy.
func TestAlbumArtistsFromJunctionJSONAndXML(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")

	// Compilation album in lib-a with three album artists in explicit position
	// order (B, C, A — not alphabetical and different from song primary artist A).
	app.seedArtist(t, "ar-comp-1", "Alpha Singer")
	app.seedArtist(t, "ar-comp-2", "Beta Singer")
	app.seedArtist(t, "ar-comp-3", "Gamma Singer")
	app.seedAlbum(t, "al-comp", "Compilation", "ar-comp-1", 2024)
	app.junction(t, "album_artists", "album_id", "artist_id", "al-comp", "ar-comp-3", 2)
	app.junction(t, "album_artists", "album_id", "artist_id", "al-comp", "ar-comp-1", 0)
	app.junction(t, "album_artists", "album_id", "artist_id", "al-comp", "ar-comp-2", 1)
	// Track has a different single track artist (Gamma Singer) in song_artists.
	app.seedSong(t, songSeed{
		ID: "s-comp-1", Title: "Track", AlbumID: "al-comp", ArtistID: "ar-comp-3",
		LibraryID: c.LibA, Track: 1, Disc: 1, Year: 2024, Duration: 180,
		FilePath: "/music/comp1.mp3", Active: 1, MediaType: "audio/mpeg",
	})
	app.junction(t, "song_artists", "song_id", "artist_id", "s-comp-1", "ar-comp-3", 0)

	// JSON shape on getSong and search3.
	songJSON := assertOK(t, app.get(t, authedURL("/rest/getSong.view", "&id=s-comp-1"), nil))["song"].(map[string]any)
	aa, ok := songJSON["albumArtists"].([]any)
	if !ok || len(aa) != 3 {
		t.Fatalf("JSON albumArtists = %v, want 3 entries", songJSON["albumArtists"])
	}
	wantOrder := []string{"ar-comp-1", "ar-comp-2", "ar-comp-3"}
	for i, id := range wantOrder {
		entry := aa[i].(map[string]any)
		if entry["id"] != id || entry["name"] == "" {
			t.Fatalf("albumArtists[%d] = %v, want id %s", i, entry, id)
		}
	}
	// Track `artists` still reflects the song's own artist.
	sa := songJSON["artists"].([]any)
	if len(sa) != 1 || sa[0].(map[string]any)["id"] != "ar-comp-3" {
		t.Fatalf("song artists changed unexpectedly: %v", sa)
	}

	// XML shape: repeated <albumArtists id="..." name="..."> child elements under <song>.
	xmlBody := app.get(t, authedURL("/rest/getSong.view", "&id=s-comp-1&f=xml"), nil).Body.String()
	var parsed struct {
		Song struct {
			Artists      []Entry `xml:"artists"`
			AlbumArtists []Entry `xml:"albumArtists"`
		} `xml:"song"`
	}
	if err := xml.Unmarshal([]byte(xmlBody), &parsed); err != nil {
		t.Fatalf("unmarshal song XML: %v\n%s", err, xmlBody)
	}
	if len(parsed.Song.AlbumArtists) != 3 || len(parsed.Song.Artists) != 1 {
		t.Fatalf("XML parsed counts: albumArtists=%d artists=%d\n%s", len(parsed.Song.AlbumArtists), len(parsed.Song.Artists), xmlBody)
	}
	for i, id := range wantOrder {
		if parsed.Song.AlbumArtists[i].ID != id {
			t.Fatalf("XML albumArtists[%d] = %s, want %s\n%s", i, parsed.Song.AlbumArtists[i].ID, id, xmlBody)
		}
	}
	// Raw element tag names (not a wrapper element with child entries).
	if strings.Count(xmlBody, "<albumArtists ") != 3 || strings.Contains(xmlBody, "<albumArtists>") {
		t.Fatalf("unexpected <albumArtists> element shape:\n%s", xmlBody)
	}

	// getAlbum's song children also carry the junction albumArtists.
	albumJSON := assertOK(t, app.get(t, authedURL("/rest/getAlbum.view", "&id=al-comp"), nil))["album"].(map[string]any)
	childSongs := albumJSON["song"].([]any)
	if len(childSongs) != 1 || len(childSongs[0].(map[string]any)["albumArtists"].([]any)) != 3 {
		t.Fatalf("getAlbum child albumArtists = %v", childSongs)
	}

	// Fallback: an album with NO album_artists rows keeps song-artists fallback.
	fallbackJSON := assertOK(t, app.get(t, authedURL("/rest/getSong.view", "&id="+c.SAbbey1), nil))["song"].(map[string]any)
	faa := fallbackJSON["albumArtists"].([]any)
	if len(faa) != 1 || faa[0].(map[string]any)["id"] != c.ArBeatles {
		t.Fatalf("fallback albumArtists = %v", faa)
	}
	// JSON round-trip also keeps `albumArtists` spelled camelCase on Song DTO.
	raw, _ := json.Marshal(fallbackJSON)
	if !strings.Contains(string(raw), `"albumArtists"`) {
		t.Fatalf("json key check: %s", raw)
	}
}
