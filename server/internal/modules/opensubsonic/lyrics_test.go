package opensubsonic

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestGetLyricsBySongIdSyncedJSONLinesJSONAndXML(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	app.exec(t, `UPDATE songs SET lyrics = 'plain fallback', synced_lyrics = '[{"time":2.5,"text":"second"},{"time":-0.4,"text":"first & <tag>"}]' WHERE id = ?`, c.SAbbey1)

	env := assertOK(t, app.get(t, authedURL("/rest/getLyricsBySongId.view", "&id="+c.SAbbey1), nil))
	ll := env["lyricsList"].(map[string]any)
	tracks := ll["structuredLyrics"].([]any)
	if len(tracks) != 1 {
		t.Fatalf("structuredLyrics count = %d, want 1 (synced supersedes plain)", len(tracks))
	}
	tr := tracks[0].(map[string]any)
	if tr["synced"] != true {
		t.Fatalf("synced = %v, want true", tr["synced"])
	}
	if _, hasLang := tr["lang"]; hasLang {
		t.Fatalf("lang must be omitted (no language column), got %v", tr["lang"])
	}
	lines := tr["line"].([]any)
	if len(lines) != 2 {
		t.Fatalf("line count = %d, want 2", len(lines))
	}
	// Negative time clamps to 0; out-of-order JSON input is sorted by start ascending.
	l0 := lines[0].(map[string]any)
	l1 := lines[1].(map[string]any)
	if l0["start"] != float64(0) || l0["value"] != "first & <tag>" {
		t.Fatalf("line[0] = %v", l0)
	}
	if l1["start"] != float64(2500) || l1["value"] != "second" {
		t.Fatalf("line[1] = %v", l1)
	}

	// XML: <lyricsList><structuredLyrics synced="true"><line start="...">text</line>
	xmlBody := app.get(t, authedURL("/rest/getLyricsBySongId.view", "&id="+c.SAbbey1+"&f=xml"), nil).Body.String()
	for _, want := range []string{
		"<lyricsList>",
		`<structuredLyrics synced="true">`,
		`<line start="0">first &amp; &lt;tag&gt;</line>`,
		`<line start="2500">second</line>`,
	} {
		if !strings.Contains(xmlBody, want) {
			t.Fatalf("lyrics XML missing %q:\n%s", want, xmlBody)
		}
	}
	if strings.Contains(xmlBody, "<value>") || strings.Contains(xmlBody, "lang=") {
		t.Fatalf("lyrics XML has unexpected value wrapper or lang attr:\n%s", xmlBody)
	}
}

func TestGetLyricsBySongIdLRCTextAndUnsyncedFallback(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")

	// LRC text column with meta tags, multiple timestamps and 2/3-digit fractions.
	lrc := "[ar:Someone]\n[00:02.50] chorus\n[00:01.500][00:04.000] intro"
	app.exec(t, `UPDATE songs SET synced_lyrics = ? WHERE id = ?`, lrc, c.SAbbey1)
	tr := assertOK(t, app.get(t, authedURL("/rest/getLyricsBySongId.view", "&id="+c.SAbbey1), nil))["lyricsList"].(map[string]any)["structuredLyrics"].([]any)[0].(map[string]any)
	lines := tr["line"].([]any)
	if len(lines) != 3 {
		t.Fatalf("multi-timestamp LRC lines = %v, want 3", lines)
	}
	// Sorted ascending by start: 1500, 2500, 4000.
	wantSorted := []float64{1500, 2500, 4000}
	for i, ws := range wantSorted {
		if lines[i].(map[string]any)["start"] != ws {
			t.Fatalf("LRC line[%d] start = %v, want %v (all: %v)", i, lines[i], ws, lines)
		}
	}

	// Plain lyrics: synced=false, no start on any line in JSON or XML.
	app.exec(t, "UPDATE songs SET lyrics = 'línea uno\nlínea dos', synced_lyrics = 'unparseable-not-lrc' WHERE id = ?", c.SAbbey2)
	trPlain := assertOK(t, app.get(t, authedURL("/rest/getLyricsBySongId.view", "&id="+c.SAbbey2), nil))["lyricsList"].(map[string]any)["structuredLyrics"].([]any)
	if len(trPlain) != 1 || trPlain[0].(map[string]any)["synced"] != false {
		t.Fatalf("plain track = %v", trPlain)
	}
	plines := trPlain[0].(map[string]any)["line"].([]any)
	if len(plines) != 2 || plines[0].(map[string]any)["value"] != "línea uno" {
		t.Fatalf("plain lines = %v", plines)
	}
	if _, hasStart := plines[0].(map[string]any)["start"]; hasStart {
		t.Fatalf("unsynced line must omit start: %v", plines[0])
	}
	xmlPlain := app.get(t, authedURL("/rest/getLyricsBySongId.view", "&id="+c.SAbbey2+"&f=xml"), nil).Body.String()
	if !strings.Contains(xmlPlain, `<structuredLyrics synced="false">`) || strings.Contains(xmlPlain, "start=") {
		t.Fatalf("plain XML attrs wrong:\n%s", xmlPlain)
	}
}

func TestGetLyricsBySongIdNoLyricsEmptyShape(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")

	env := assertOK(t, app.get(t, authedURL("/rest/getLyricsBySongId.view", "&id="+c.SAbbey1), nil))
	ll, ok := env["lyricsList"].(map[string]any)
	if !ok {
		t.Fatalf("lyricsList missing or not object: %v", env)
	}
	st, ok := ll["structuredLyrics"].([]any)
	if !ok || st == nil || len(st) != 0 {
		t.Fatalf("JSON empty structuredLyrics must be []: %#v", ll["structuredLyrics"])
	}
	xmlBody := app.get(t, authedURL("/rest/getLyricsBySongId.view", "&id="+c.SAbbey1+"&f=xml"), nil).Body.String()
	if !strings.Contains(xmlBody, "<lyricsList>") || strings.Contains(xmlBody, "<structuredLyrics") {
		t.Fatalf("XML empty lyricsList must have no structuredLyrics child (E7):\n%s", xmlBody)
	}
}

func TestGetLyricsBySongIdScopeAndParamMatrix(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false) // alice (lib-a)
	c := app.seedCatalog(t, "")
	app.exec(t, `UPDATE songs SET lyrics = 'in scope words' WHERE id IN (?, ?, ?)`, c.SAbbey1, c.SLow1, "s-null-lib")
	app.exec(t, `INSERT INTO songs (id, title, file_path, mtime, checksum, active, library_id, lyrics)
		VALUES ('s-null-lib', 'Null lib', '/null.mp3', 1, 'cn', 1, NULL, 'null lib lyrics')`)
	app.exec(t, `INSERT INTO songs (id, title, file_path, mtime, checksum, active, library_id, lyrics)
		VALUES ('s-inactive', 'Inactive', '/ina.mp3', 1, 'ci', 0, ?, 'inactive lyrics')`, c.LibA)

	codeOf := func(target string) (int, int) {
		t.Helper()
		rec := app.get(t, target, nil)
		if rec.Code != 200 {
			t.Fatalf("%s HTTP %d, want 200", target, rec.Code)
		}
		var outer map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &outer); err != nil {
			t.Fatalf("decode envelope %s: %v", target, err)
		}
		env := outer["subsonic-response"].(map[string]any)
		if env["status"] == "failed" {
			return 200, int(env["error"].(map[string]any)["code"].(float64))
		}
		return 200, 0
	}

	if _, code := codeOf(authedURL("/rest/getLyricsBySongId.view", "")); code != 10 {
		t.Fatalf("missing id code = %d, want 10", code)
	}
	for _, badID := range []string{c.SLow1, "does-not-exist", "s-inactive"} {
		if _, code := codeOf(authedURL("/rest/getLyricsBySongId.view", "&id="+badID)); code != 70 {
			t.Fatalf("alice id=%s code = %d, want 70", badID, code)
		}
	}
	// library_id IS NULL song is admin-only.
	if _, code := codeOf(authedURL("/rest/getLyricsBySongId.view", "&id=s-null-lib")); code != 70 {
		t.Fatalf("alice NULL-library song code = %d, want 70", code)
	}
	if _, code := codeOf(authedURLAs("root", "adminpass", "/rest/getLyricsBySongId.view", "&id=s-null-lib&lang=spa")); code != 0 {
		t.Fatalf("admin NULL-library song code = %d, want 0 (lang ignored)", code)
	}
	// Inactive song answers 70 even for admin (active = 1 required).
	if _, code := codeOf(authedURLAs("root", "adminpass", "/rest/getLyricsBySongId.view", "&id=s-inactive")); code != 70 {
		t.Fatalf("admin inactive song code = %d, want 70", code)
	}
	// XML error envelope for out-of-scope.
	xmlRec := app.get(t, authedURL("/rest/getLyricsBySongId.view", "&id="+c.SLow1+"&f=xml"), nil)
	if !strings.Contains(xmlRec.Body.String(), `<error code="70"`) {
		t.Fatalf("XML out-of-scope must be code 70 envelope: %s", xmlRec.Body.String())
	}
}
