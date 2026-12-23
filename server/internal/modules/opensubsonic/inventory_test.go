package opensubsonic

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

// p9Routes is the phase inventory: the old 17 browsing + 7 retrieval
// endpoints (P9a) plus the 15 starring/activity/playlist/bookmark
// endpoints of P9b.
var p9aRoutes = []struct {
	name   string
	method string
	path   string
}{
	// Browsing (old browsing.ts).
	{"getMusicFolders", http.MethodGet, "/rest/getMusicFolders.view"},
	{"getIndexes", http.MethodGet, "/rest/getIndexes.view"},
	{"getArtists", http.MethodGet, "/rest/getArtists.view"},
	{"getArtist", http.MethodGet, "/rest/getArtist.view"},
	{"getAlbum", http.MethodGet, "/rest/getAlbum.view"},
	{"getSong", http.MethodGet, "/rest/getSong.view"},
	{"getAlbumList", http.MethodGet, "/rest/getAlbumList.view"},
	{"getAlbumList2", http.MethodGet, "/rest/getAlbumList2.view"},
	{"getGenres", http.MethodGet, "/rest/getGenres.view"},
	{"search3", http.MethodGet, "/rest/search3.view"},
	{"getSongsByGenre", http.MethodGet, "/rest/getSongsByGenre.view"},
	{"getRandomSongs", http.MethodGet, "/rest/getRandomSongs.view"},
	{"getTopSongs", http.MethodGet, "/rest/getTopSongs.view"},
	{"getSimilarSongs2", http.MethodGet, "/rest/getSimilarSongs2.view"},
	{"getArtistInfo2", http.MethodGet, "/rest/getArtistInfo2.view"},
	{"getAlbumInfo", http.MethodGet, "/rest/getAlbumInfo.view"},
	{"getAlbumInfo2", http.MethodGet, "/rest/getAlbumInfo2.view"},
	// Retrieval (old retrieval.ts).
	{"stream", http.MethodGet, "/rest/stream.view"},
	{"download", http.MethodGet, "/rest/download.view"},
	{"getCoverArt", http.MethodGet, "/rest/getCoverArt.view"},
	{"getLyrics", http.MethodGet, "/rest/getLyrics.view"},
	{"getInternetRadioStations", http.MethodGet, "/rest/getInternetRadioStations.view"},
	{"getPodcasts", http.MethodGet, "/rest/getPodcasts.view"},
	{"getNewestPodcasts", http.MethodGet, "/rest/getNewestPodcasts.view"},
	// Starring + scrobble (old starring.ts, P9b).
	{"star", http.MethodGet, "/rest/star.view"},
	{"unstar", http.MethodGet, "/rest/unstar.view"},
	{"setRating", http.MethodGet, "/rest/setRating.view"},
	{"scrobble", http.MethodGet, "/rest/scrobble.view"},
	{"getStarred", http.MethodGet, "/rest/getStarred.view"},
	{"getStarred2", http.MethodGet, "/rest/getStarred2.view"},
	// Activity (old now-playing.ts, P9b).
	{"getNowPlaying", http.MethodGet, "/rest/getNowPlaying.view"},
	// Playlists (old playlists/opensubsonic-routes.ts, P9b).
	{"getPlaylists", http.MethodGet, "/rest/getPlaylists.view"},
	{"getPlaylist", http.MethodGet, "/rest/getPlaylist.view"},
	{"createPlaylist", http.MethodGet, "/rest/createPlaylist.view"},
	{"updatePlaylist", http.MethodGet, "/rest/updatePlaylist.view"},
	{"deletePlaylist", http.MethodGet, "/rest/deletePlaylist.view"},
	// Bookmarks (old bookmarks/routes.ts, P9b).
	{"getBookmarks", http.MethodGet, "/rest/getBookmarks.view"},
	{"createBookmark", http.MethodGet, "/rest/createBookmark.view"},
	{"deleteBookmark", http.MethodGet, "/rest/deleteBookmark.view"},
}

// s4Routes lists the Slice 4 additions to endpointRoutes (outside p9aRoutes'
// frozen phase list).
var s4Routes = []struct {
	name   string
	method string
	path   string
}{
	{"getMusicDirectory", http.MethodGet, "/rest/getMusicDirectory.view"},
	{"search2", http.MethodGet, "/rest/search2.view"},
	{"getLyricsBySongId", http.MethodGet, "/rest/getLyricsBySongId.view"},
}

// s2PlayQueueRoutes lists the Q1 play-queue additions to endpointRoutes.
var s2PlayQueueRoutes = []struct {
	name   string
	method string
	path   string
}{
	{"savePlayQueue", http.MethodGet, "/rest/savePlayQueue.view"},
	{"getPlayQueue", http.MethodGet, "/rest/getPlayQueue.view"},
}

// TestEndpointInventory asserts every P9a route is registered on the chi
// router (walking the production route tree) and answers a real request —
// not the E5 "not implemented" envelope unknown routes get.
func TestEndpointInventory(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, true)
	app.seedCatalog(t, "")

	registered := map[string]bool{}
	if err := chi.Walk(app.router.(chi.Router), func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		registered[method+" "+route] = true
		return nil
	}); err != nil {
		t.Fatalf("walk routes: %v", err)
	}

	for _, e := range append(append(slices.Clone(p9aRoutes), s4Routes...), s2PlayQueueRoutes...) {
		t.Run(e.name, func(t *testing.T) {
			if !registered[e.method+" "+e.path] {
				t.Fatalf("route %s %s not registered", e.method, e.path)
			}
			// Every endpoint answers through the auth hook; with valid
			// credentials it must not fall into the E5 unknown-route
			// envelope (code 0). Endpoints needing params answer 70/10 or
			// an OK envelope — all distinguishable from "not implemented".
			rec := app.get(t, authedURL(e.path, ""), nil)
			body := rec.Body.String()
			if strings.Contains(body, `"code":0`) && strings.Contains(body, "Not implemented") {
				t.Fatalf("%s answered the unknown-route envelope: %s", e.path, body)
			}
		})
	}
}

// TestStreamHeadInventory: the HEAD companions of stream/download are
// registered too (old answered HEAD via Fastify's automatic handling; R4).
func TestStreamHeadInventory(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, true)
	c := app.seedCatalog(t, "")
	app.seedFileSong(t, c, c.SAbbey1, "spike.mp3")

	for _, path := range []string{"/rest/stream.view", "/rest/download.view"} {
		rec := app.head(t, authedURL(path, "&id="+c.SAbbey1), nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("HEAD %s = %d", path, rec.Code)
		}
	}
}

// TestGetAvatarRegistered: getAvatar serves real avatar bytes by username and
// answers plain 404 for missing/blank username, unknown user, or user without
// an avatar — never the E5 unknown-route envelope, and still behind auth.
func TestGetAvatarRegistered(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	app.seedUser(t, "user-bob", "bob", "bobpass", false)
	app.seedCatalog(t, "")

	// Missing username and user without an avatar both answer plain-text 404.
	for _, extra := range []string{"", "&username=unknown-user", "&username=bob"} {
		rec := app.get(t, authedURL("/rest/getAvatar.view", extra), nil)
		if rec.Code != http.StatusNotFound || rec.Header().Get("Content-Type") != "text/plain; charset=utf-8" {
			t.Fatalf("getAvatar%s = %d (%q), want plain 404", extra, rec.Code, rec.Header().Get("Content-Type"))
		}
	}

	// Seed a real PNG avatar through the native users service.
	png := append([]byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a}, []byte("avatar-payload")...)
	req := httptest.NewRequest(http.MethodPost, "/api/me/avatar", bytes.NewReader(png))
	if _, err := app.users.SaveAvatar(context.Background(), testUserID, req); err != nil {
		t.Fatalf("SaveAvatar: %v", err)
	}

	rec := app.get(t, authedURL("/rest/getAvatar.view", "&username="+testUser), nil)
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/png" ||
		rec.Header().Get("Cache-Control") != "public, max-age=86400" || !bytes.Equal(rec.Body.Bytes(), png) {
		t.Fatalf("getAvatar hit = %d ct=%q cc=%q body=%q",
			rec.Code, rec.Header().Get("Content-Type"), rec.Header().Get("Cache-Control"), rec.Body.Bytes())
	}

	// Another authenticated user can fetch this user's avatar (avatars are public on /api/avatars/{id}).
	rec = app.get(t, authedURLAs("bob", "bobpass", "/rest/getAvatar.view", "&username="+testUser), nil)
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), png) {
		t.Fatalf("bob fetching alice avatar = %d", rec.Code)
	}

	// Auth hook still protects the route (anonymous -> HTTP 200 enveloped code 10).
	anon := app.get(t, "/rest/getAvatar.view?username="+testUser, nil)
	if anon.Code != http.StatusOK || !strings.Contains(anon.Body.String(), `"code":10`) {
		t.Fatalf("anonymous getAvatar must stay behind auth hook, got %d %s", anon.Code, anon.Body.String())
	}
}

// TestRouteTableMatchesInventory keeps the registration table
// (routes.go endpointRoutes) and this phase's inventory in lockstep: every
// P9a path is registered exactly once per method by the table itself.
func TestRouteTableMatchesInventory(t *testing.T) {
	table := map[string]int{}
	for _, e := range endpointRoutes {
		table[e.method+" /rest"+e.path]++
	}
	for _, e := range append(append(slices.Clone(p9aRoutes), s4Routes...), s2PlayQueueRoutes...) {
		if table[e.method+" "+e.path] != 1 {
			t.Fatalf("endpointRoutes must register %s %s exactly once, got %d",
				e.method, e.path, table[e.method+" "+e.path])
		}
	}
	// The only multi-row paths are the HEAD companions of the two binary
	// endpoints (stream/download); getAvatar is one additional registered route.
	if len(endpointRoutes) != len(p9aRoutes)+4+2+1+len(s4Routes)+len(s2PlayQueueRoutes) {
		t.Fatalf("endpointRoutes drifted: %d rows (want %d phase-inventory endpoints + 4 system + 2 HEAD + 1 getAvatar + %d Slice 4 + %d play-queue endpoints)",
			len(endpointRoutes), len(p9aRoutes), len(s4Routes), len(s2PlayQueueRoutes))
	}
	fmt.Printf("adapter route table: %d endpoints registered\n", len(endpointRoutes))
}
