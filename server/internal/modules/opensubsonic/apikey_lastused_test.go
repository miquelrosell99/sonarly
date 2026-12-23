package opensubsonic

import "testing"

func TestQueryAPIKeyStampsLastUsedAt(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	app.seedAPIKey(t, "sk_query_lastused_unique", testUserID)

	rec := app.get(t, "/rest/ping.view?apiKey=sk_query_lastused_unique", nil)
	if rec.Code != 200 {
		t.Fatalf("expected HTTP 200, got %d (%s)", rec.Code, rec.Body.String())
	}
	var last *string
	if err := app.db.QueryRow(`SELECT last_used_at FROM api_keys WHERE id = 'k1'`).Scan(&last); err != nil {
		t.Fatalf("query last_used_at: %v", err)
	}
	if last == nil || *last == "" {
		t.Fatal("expected last_used_at to be stamped after ?apiKey= authentication")
	}
}
