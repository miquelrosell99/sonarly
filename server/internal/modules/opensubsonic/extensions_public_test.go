package opensubsonic

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestGetOpenSubsonicExtensionsPublicAnonymousAndStaleKey(t *testing.T) {
	app := newTestApp(t)

	for _, target := range []string{
		"/rest/getOpenSubsonicExtensions.view",
		"/rest/getOpenSubsonicExtensions.view?apiKey=definitely-wrong-key",
		"/rest/getOpenSubsonicExtensions.view?u=nobody&t=deadbeef&s=salt",
	} {
		rec := app.get(t, target, nil)
		if rec.Code != 200 {
			t.Fatalf("%s anonymous HTTP %d, want 200", target, rec.Code)
		}
		var body map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("%s invalid JSON: %v", target, err)
		}
		root, _ := body["subsonic-response"].(map[string]any)
		if root == nil {
			t.Fatalf("%s missing subsonic-response envelope: %s", target, rec.Body.String())
		}
		if root["status"] != "ok" {
			t.Fatalf("%s status = %v, want ok (%s)", target, root["status"], rec.Body.String())
		}
		exts, ok := root["openSubsonicExtensions"].([]any)
		if !ok || len(exts) != 1 {
			t.Fatalf("%s extensions = %#v, want single entry", target, body["openSubsonicExtensions"])
		}
		entry, _ := exts[0].(map[string]any)
		if entry["name"] != "transcodeOffset" {
			t.Fatalf("%s extension name = %#v", target, entry["name"])
		}
		versions, _ := entry["versions"].([]any)
		if len(versions) != 1 || versions[0] != float64(1) {
			t.Fatalf("%s versions = %#v, want [1]", target, entry["versions"])
		}
	}

	xmlRec := app.get(t, "/rest/getOpenSubsonicExtensions.view?f=xml", nil)
	if xmlRec.Code != 200 || !strings.Contains(xmlRec.Body.String(), `name="transcodeOffset"`) || !strings.Contains(xmlRec.Body.String(), "<versions>1</versions>") {
		t.Fatalf("anonymous XML = %d %s", xmlRec.Code, xmlRec.Body.String())
	}

	// Authenticated callers receive the identical public payload.
	authed := app.get(t, authedURL("/rest/getOpenSubsonicExtensions.view", ""), nil)
	if authed.Code != 200 || !strings.Contains(authed.Body.String(), `"status":"ok"`) {
		t.Fatalf("authenticated getOpenSubsonicExtensions = %d %s", authed.Code, authed.Body.String())
	}

	// Every other endpoint stays protected by the /rest auth hook.
	for _, protected := range []string{"/rest/ping.view", "/rest/getUser.view", "/rest/getSong.view?id=x"} {
		rec := app.get(t, protected, nil)
		assertFailed(t, rec, CodeMissingParam)
	}
}
