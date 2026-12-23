package opensubsonic

import (
	"bytes"
	"encoding/json"
	"encoding/xml"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playback"
)

func TestPlayQueueSubsonicRoundTripMsOrderDuplicatesAndFullChildren(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")

	// Repeatable id params preserve exact order and duplicates; position=12345 is ms exact.
	saveURL := authedURL("/rest/savePlayQueue.view",
		"&id="+c.SAbbey1+"&id="+c.SAbbey2+"&id="+c.SAbbey1+"&id="+c.SLow1+"&current="+c.SAbbey2+"&position=12345")
	rec := app.get(t, saveURL, nil)
	env := assertOK(t, rec)
	if env["status"] != "ok" {
		t.Fatalf("savePlayQueue status: %v", env)
	}
	// LWW OK payload carries no extra data keys beyond the envelope fields.
	for _, dataKey := range []string{"playQueue", "entry", "song"} {
		if _, ok := env[dataKey]; ok {
			t.Fatalf("savePlayQueue must be an empty OK envelope, found %q in %v", dataKey, env)
		}
	}

	// JSON (default): playQueue with current, position ms exact, changed, changedBy, full Child entries.
	rec = app.get(t, authedURL("/rest/getPlayQueue.view", ""), nil)
	env = assertOK(t, rec)
	pq, ok := env["playQueue"].(map[string]any)
	if !ok {
		t.Fatalf("missing playQueue object: %v", env)
	}
	if pq["current"] != c.SAbbey2 || pq["position"] != float64(12345) {
		t.Fatalf("playQueue current/position = %v / %v, want %s / 12345", pq["current"], pq["position"], c.SAbbey2)
	}
	if changed, ok := pq["changed"].(string); !ok || !strings.Contains(changed, "T") || !strings.HasSuffix(changed, "Z") {
		t.Fatalf("changed must be ISO-8601 UTC string: %v", pq["changed"])
	}
	if pq["changedBy"] != testUser {
		t.Fatalf("changedBy = %v, want %s", pq["changedBy"], testUser)
	}
	entryAny, ok := pq["entry"].([]any)
	if !ok || len(entryAny) != 3 {
		t.Fatalf("entry list = %#v (want 3 in-scope entries [s-abbey-1 s-abbey-2 s-abbey-1], out-of-scope s-low-1 omitted)", pq["entry"])
	}
	wantOrder := []string{c.SAbbey1, c.SAbbey2, c.SAbbey1}
	for i, want := range wantOrder {
		if entryAny[i].(map[string]any)["id"] != want {
			t.Fatalf("entry[%d] = %v, want %s", i, entryAny[i], want)
		}
	}
	e0 := entryAny[0].(map[string]any)
	for _, key := range []string{"contentType", "suffix", "parent", "path", "size", "type"} {
		if _, exists := e0[key]; !exists {
			t.Fatalf("entry child missing full-Child field %q (P1 rule): %v", key, e0)
		}
	}
	if e0["contentType"] == "" || e0["suffix"] != "mp3" {
		t.Fatalf("entry contentType/suffix wrong: %v / %v", e0["contentType"], e0["suffix"])
	}

	// Re-save including s-abbey-2 to verify non-adjacent ordering too, then check XML wire shape.
	app.get(t, authedURL("/rest/savePlayQueue.view",
		"&id="+c.SAbbey2+"&id="+c.SAbbey1+"&id="+c.SAbbey2+"&current="+c.SAbbey2+"&position=777"), nil)
	rec = app.get(t, authedURL("/rest/getPlayQueue.view", "&f=xml"), nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Header().Get("Content-Type"), "xml") {
		t.Fatalf("XML status/content-type: %d %s", rec.Code, rec.Header().Get("Content-Type"))
	}
	xmlBody := rec.Body.String()
	var parsed struct {
		XMLName   xml.Name `xml:"subsonic-response"`
		Status    string   `xml:"status,attr"`
		PlayQueue struct {
			Current  string `xml:"current,attr"`
			Position int    `xml:"position,attr"`
			Entry    []struct {
				ID          string `xml:"id,attr"`
				ContentType string `xml:"contentType,attr"`
				Suffix      string `xml:"suffix,attr"`
			} `xml:"entry"`
		} `xml:"playQueue"`
	}
	if err := xml.Unmarshal([]byte(xmlBody), &parsed); err != nil {
		t.Fatalf("getPlayQueue XML does not parse: %v\n%s", err, xmlBody)
	}
	if parsed.Status != "ok" || parsed.PlayQueue.Current != c.SAbbey2 || parsed.PlayQueue.Position != 777 || len(parsed.PlayQueue.Entry) != 3 {
		t.Fatalf("XML playQueue = %+v", parsed.PlayQueue)
	}
	if parsed.PlayQueue.Entry[0].ID != c.SAbbey2 || parsed.PlayQueue.Entry[1].ID != c.SAbbey1 || parsed.PlayQueue.Entry[2].ID != c.SAbbey2 {
		t.Fatalf("XML entry order/duplicates wrong: %+v", parsed.PlayQueue.Entry)
	}
	if parsed.PlayQueue.Entry[0].ContentType == "" || parsed.PlayQueue.Entry[0].Suffix != "mp3" {
		t.Fatalf("XML entry missing full Child fields: %+v", parsed.PlayQueue.Entry[0])
	}
}

func TestPlayQueueSubsonicEmptyValidationAndLWW(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")

	// Never-saved queue: valid JSON (entry: [] present, current omitted) and valid XML (no <entry>, no current=).
	rec := app.get(t, authedURL("/rest/getPlayQueue.view", ""), nil)
	env := assertOK(t, rec)
	pq := env["playQueue"].(map[string]any)
	entries, ok := pq["entry"].([]any)
	if !ok || entries == nil || len(entries) != 0 {
		t.Fatalf("empty JSON playQueue entry must be []: %#v", pq["entry"])
	}
	if _, hasCurrent := pq["current"]; hasCurrent {
		t.Fatalf("empty queue must omit current: %v", pq)
	}
	if pq["position"] != float64(0) {
		t.Fatalf("empty queue position = %v, want 0", pq["position"])
	}

	rec = app.get(t, authedURL("/rest/getPlayQueue.view", "&f=xml"), nil)
	xmlBody := rec.Body.String()
	if !strings.Contains(xmlBody, "<playQueue") || strings.Contains(xmlBody, "<entry") || strings.Contains(xmlBody, "current=") {
		t.Fatalf("empty queue XML shape wrong (E7 omit-empty entry, omitted current):\n%s", xmlBody)
	}

	// Missing `id` params on savePlayQueue clears the queue (LWW empty save).
	app.get(t, authedURL("/rest/savePlayQueue.view", "&id="+c.SAbbey1+"&position=50"), nil)
	app.get(t, authedURL("/rest/savePlayQueue.view", ""), nil)
	env = assertOK(t, app.get(t, authedURL("/rest/getPlayQueue.view", ""), nil))
	pq = env["playQueue"].(map[string]any)
	if len(pq["entry"].([]any)) != 0 {
		t.Fatalf("empty save did not clear queue: %v", pq)
	}

	// Invalid position -> enveloped code 10 on HTTP 200 (never partial write).
	for _, bad := range []string{"-1", "abc", "1.5"} {
		rec := app.get(t, authedURL("/rest/savePlayQueue.view", "&id="+c.SAbbey1+"&position="+bad), nil)
		assertFailed(t, rec, CodeMissingParam)
	}
	// Position omitted -> defaults to 0; sequential LWW writes replace (not append).
	app.get(t, authedURL("/rest/savePlayQueue.view", "&id="+c.SAbbey1), nil)
	app.get(t, authedURL("/rest/savePlayQueue.view", "&id="+c.SAbbey2), nil)
	env = assertOK(t, app.get(t, authedURL("/rest/getPlayQueue.view", ""), nil))
	pq = env["playQueue"].(map[string]any)
	entry := pq["entry"].([]any)
	if len(entry) != 1 || entry[0].(map[string]any)["id"] != c.SAbbey2 || pq["position"] != float64(0) {
		t.Fatalf("LWW overwrite failed: %v", pq)
	}

	// Unauthenticated /rest callers get the auth envelope, never another queue.
	anon := app.get(t, "/rest/getPlayQueue.view", nil)
	assertFailed(t, anon, CodeMissingParam)

	// User B (bob) never sees alice's queue.
	app.seedUser(t, "user-pq-bob", "bob", "bobpass", false)
	bob := app.get(t, authedURLAs("bob", "bobpass", "/rest/getPlayQueue.view", ""), nil)
	bobPQ := assertOK(t, bob)["playQueue"].(map[string]any)
	if len(bobPQ["entry"].([]any)) != 0 {
		t.Fatalf("user isolation violated on /rest: bob sees %v", bobPQ)
	}

	// Shared data path with native API: native PUT updates what /rest/getPlayQueue returns.
	mw := auth.NewMiddleware(app.store, app.db, testSecret, false)
	nativeRouter := chi.NewRouter()
	playback.NewHandler(app.playback, mw).Routes(nativeRouter)
	cookie := app.sessionCookie(t, "sid-pq-alice", testUserID, testUser, false)

	rawBody, _ := json.Marshal(map[string]any{"songIds": []string{c.SLow1}, "positionMs": 43210})
	req := httptest.NewRequest(http.MethodPut, "/api/me/play-queue", bytes.NewReader(rawBody))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(cookie)
	recNative := httptest.NewRecorder()
	nativeRouter.ServeHTTP(recNative, req)
	if recNative.Code != http.StatusOK {
		t.Fatalf("native PUT code %d: %s", recNative.Code, recNative.Body.String())
	}
	// s-low-1 is in lib-b and alice had lib-a only -> native scope filter also drops it.
	pqNative := assertOK(t, app.get(t, authedURL("/rest/getPlayQueue.view", ""), nil))["playQueue"].(map[string]any)
	if len(pqNative["entry"].([]any)) != 0 || pqNative["position"] != float64(0) {
		t.Fatalf("/rest did not observe native PUT scope-filtered queue: %v", pqNative)
	}

	// Native PUT with lib-a song is visible on /rest with exact ms.
	rawBody, _ = json.Marshal(map[string]any{"songIds": []string{c.SAbbey1, c.SAbbey2}, "positionMs": 43210})
	req = httptest.NewRequest(http.MethodPut, "/api/me/play-queue", bytes.NewReader(rawBody))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(cookie)
	recNative = httptest.NewRecorder()
	nativeRouter.ServeHTTP(recNative, req)
	if recNative.Code != http.StatusOK {
		t.Fatalf("native PUT2 code %d: %s", recNative.Code, recNative.Body.String())
	}
	pqNative = assertOK(t, app.get(t, authedURL("/rest/getPlayQueue.view", ""), nil))["playQueue"].(map[string]any)
	if pqNative["position"] != float64(43210) || len(pqNative["entry"].([]any)) != 2 {
		t.Fatalf("cross-surface ms round-trip failed: %v", pqNative)
	}
}
