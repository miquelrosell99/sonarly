package auth_test

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
)

// Regression: API-key auth must stamp last_used_at at most once per minute
// and carry AuthMethod="apikey" so RequireSessionAuth can block credential
// management endpoints from minting/escalating a leaked API key.
func TestAPIKeyLastUsedThrottleAndSessionOnlyGuard(t *testing.T) {
	database := openDB(t)
	store := auth.NewStore(database)
	mw := auth.NewMiddleware(store, database, testSecret, false)

	_, err := database.Exec(`INSERT INTO users (id, username, password_hash, is_admin) VALUES ('u1', 'alice', 'x', 0)`)
	if err != nil {
		t.Fatal(err)
	}
	plain := "snk_test-plaintext-token"
	sum := sha256.Sum256([]byte(plain))
	if _, err := database.Exec(`INSERT INTO api_keys (id, user_id, key_hash) VALUES ('k1', 'u1', ?)`, hex.EncodeToString(sum[:])); err != nil {
		t.Fatal(err)
	}

	r := chi.NewRouter()
	r.With(mw.AuthMiddleware, auth.RequireAuth).Get("/any", func(w http.ResponseWriter, r *http.Request) {
		id, _ := auth.IdentityFrom(r.Context())
		_ = json.NewEncoder(w).Encode(map[string]string{"method": id.AuthMethod, "sid": id.SessionID})
	})
	r.With(mw.AuthMiddleware, auth.RequireAuth, auth.RequireSessionAuth).Get("/session-only", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	do := func(key string, cookie *http.Cookie, path string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		if key != "" {
			req.Header.Set(auth.APIKeyHeader, key)
		}
		if cookie != nil {
			req.AddCookie(cookie)
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	// First valid use populates last_used_at.
	if rec := do(plain, nil, "/any"); rec.Code != http.StatusOK {
		t.Fatalf("api key /any: want 200, got %d", rec.Code)
	}
	var lastUsed *string
	if err := database.QueryRow(`SELECT last_used_at FROM api_keys WHERE id = 'k1'`).Scan(&lastUsed); err != nil {
		t.Fatal(err)
	}
	if lastUsed == nil || *lastUsed == "" {
		t.Fatal("last_used_at must be populated after a valid API-key request")
	}

	// Second use inside the throttle window must not write again.
	const sentinel = "2000-01-01T00:00:00.000Z"
	if _, err := database.Exec(`UPDATE api_keys SET last_used_at = ? WHERE id = 'k1'`, sentinel); err != nil {
		t.Fatal(err)
	}
	if rec := do(plain, nil, "/any"); rec.Code != http.StatusOK {
		t.Fatalf("second api key request: want 200, got %d", rec.Code)
	}
	var after *string
	if err := database.QueryRow(`SELECT last_used_at FROM api_keys WHERE id = 'k1'`).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if after == nil || *after != sentinel {
		t.Fatalf("last_used_at rewritten inside throttle window: got %v, want sentinel %s", after, sentinel)
	}

	// Identity auth method for API key vs session.
	var body map[string]string
	if err := json.Unmarshal(do(plain, nil, "/any").Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["method"] != auth.AuthMethodAPIKey || body["sid"] != "" {
		t.Fatalf("api key identity method/sid = %v", body)
	}

	// Session-only guard: 401 anonymous, 403 api key, 200 session cookie.
	if rec := do("", nil, "/session-only"); rec.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous session-only: want 401, got %d", rec.Code)
	}
	if rec := do(plain, nil, "/session-only"); rec.Code != http.StatusForbidden {
		t.Fatalf("api key session-only: want 403, got %d", rec.Code)
	}
	sid := "session-sid-1"
	if err := store.Create(context.Background(), sid, auth.Session{UserID: "u1", Username: "alice"}); err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	auth.WriteSessionCookie(rec, testSecret, false, sid)
	cookie := rec.Result().Cookies()[0]
	if rec := do("", cookie, "/session-only"); rec.Code != http.StatusOK {
		t.Fatalf("session cookie session-only: want 200, got %d", rec.Code)
	}
	_ = json.Unmarshal(do("", cookie, "/any").Body.Bytes(), &body)
	if body["method"] != auth.AuthMethodSession || body["sid"] != sid {
		t.Fatalf("session identity method/sid = %v", body)
	}
}
