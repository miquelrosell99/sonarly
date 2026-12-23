package users_test

import (
	"bytes"
	"crypto/md5"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"golang.org/x/crypto/bcrypt"
)

func selfServiceDo(t *testing.T, s *testServer, method, path, apiKey string, body any, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	var raw []byte
	if body != nil {
		var err error
		raw, err = json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, path, bytes.NewReader(raw))
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if apiKey != "" {
		req.Header.Set(auth.APIKeyHeader, apiKey)
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	s.router.ServeHTTP(rec, req)
	return rec
}

func createAlice(t *testing.T, s *testServer, admin *http.Cookie) (string, *http.Cookie) {
	t.Helper()
	rec := s.createUser(t, admin, map[string]any{
		"username": "alice", "password": alicePass, "isAdmin": false,
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("create alice: want 201, got %d: %s", rec.Code, rec.Body.String())
	}
	users := s.listUsers(t, admin)
	var id string
	for _, u := range users {
		if u["username"] == "alice" {
			id = u["id"].(string)
		}
	}
	if id == "" {
		t.Fatal("created alice not found in admin list")
	}
	return id, s.login(t, "alice", alicePass)
}

func createAPIKeyFor(t *testing.T, s *testServer, cookie *http.Cookie, name string) map[string]any {
	t.Helper()
	rec := selfServiceDo(t, s, http.MethodPost, "/api/me/api-keys", "", map[string]string{"name": name}, cookie)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create api key %q: want 201, got %d: %s", name, rec.Code, rec.Body.String())
	}
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestSelfServiceAPIKeyLifecycleAndOwnership(t *testing.T) {
	s := newTestServer(t)
	admin := s.setup(t, "root", adminPass)
	_, aliceCookie := createAlice(t, s, admin)

	// Anonymous rejected.
	if rec := s.do(t, http.MethodGet, "/api/me/api-keys", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous list: want 401, got %d", rec.Code)
	}

	// Create trims name and returns snk_ plaintext once; DB stores only SHA-256 hex.
	rec := selfServiceDo(t, s, http.MethodPost, "/api/me/api-keys", "", map[string]string{"name": "  Music Client  "}, aliceCookie)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create key: want 201, got %d: %s", rec.Code, rec.Body.String())
	}
	var created struct {
		ID        string `json:"id"`
		Name      string `json:"name"`
		CreatedAt string `json:"createdAt"`
		APIKey    string `json:"apiKey"`
		KeyHash   string `json:"key_hash"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.Name != "Music Client" || !strings.HasPrefix(created.APIKey, "snk_") || len(created.APIKey) != 68 || created.KeyHash != "" {
		t.Fatalf("unexpected created key shape: %+v", created)
	}
	var storedHash, storedName string
	if err := s.db.QueryRow(`SELECT key_hash, name FROM api_keys WHERE id = ?`, created.ID).Scan(&storedHash, &storedName); err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256([]byte(created.APIKey))
	if storedHash != hex.EncodeToString(sum[:]) || storedName != "Music Client" {
		t.Fatalf("stored hash/name mismatch: hash=%q name=%q", storedHash, storedName)
	}
	if strings.Contains(rec.Body.String(), storedHash) {
		t.Fatal("response leaked key_hash digest")
	}

	// Name validation: blank and >100 chars fail with 400.
	for _, bad := range []string{"", "   ", strings.Repeat("a", 101)} {
		if r := selfServiceDo(t, s, http.MethodPost, "/api/me/api-keys", "", map[string]string{"name": bad}, aliceCookie); r.Code != http.StatusBadRequest {
			t.Fatalf("name %q: want 400, got %d", bad, r.Code)
		}
	}

	// Mint a second key and another user's key; list is scoped to caller.
	second := createAPIKeyFor(t, s, aliceCookie, "Second")
	adminKey := createAPIKeyFor(t, s, admin, "Admin key")

	// Use alice's first key on /api/me so last_used_at populates.
	authRec := selfServiceDo(t, s, http.MethodGet, "/api/me", created.APIKey, nil)
	if authRec.Code != http.StatusOK {
		t.Fatalf("api key auth on /api/me: want 200, got %d", authRec.Code)
	}

	listRec := s.do(t, http.MethodGet, "/api/me/api-keys", nil, aliceCookie)
	if listRec.Code != http.StatusOK {
		t.Fatalf("list keys: want 200, got %d", listRec.Code)
	}
	if strings.Contains(listRec.Body.String(), created.APIKey) || strings.Contains(listRec.Body.String(), storedHash) {
		t.Fatal("list leaked plaintext or digest")
	}
	var list struct {
		APIKeys []struct {
			ID         string  `json:"id"`
			Name       string  `json:"name"`
			CreatedAt  string  `json:"createdAt"`
			LastUsedAt *string `json:"lastUsedAt"`
		} `json:"apiKeys"`
	}
	if err := json.Unmarshal(listRec.Body.Bytes(), &list); err != nil {
		t.Fatal(err)
	}
	if len(list.APIKeys) != 2 {
		t.Fatalf("alice list count = %d, want 2 (own keys only)", len(list.APIKeys))
	}
	if list.APIKeys[0].ID != second["id"] || list.APIKeys[1].ID != created.ID {
		t.Fatalf("list order = [%s, %s], want newest first", list.APIKeys[0].ID, list.APIKeys[1].ID)
	}
	if list.APIKeys[1].LastUsedAt == nil {
		t.Fatal("used key must report non-null lastUsedAt")
	}
	if list.APIKeys[0].LastUsedAt != nil {
		t.Fatal("unused key must report null lastUsedAt")
	}

	// Revoke: API-key caller cannot revoke.
	if r := selfServiceDo(t, s, http.MethodDelete, "/api/me/api-keys/"+created.ID, created.APIKey, nil); r.Code != http.StatusForbidden {
		t.Fatalf("api-key caller revoke: want 403, got %d", r.Code)
	}
	// Revoke another user's key id with alice's session -> 404 and key survives.
	if r := s.do(t, http.MethodDelete, "/api/me/api-keys/"+adminKey["id"].(string), nil, aliceCookie); r.Code != http.StatusNotFound {
		t.Fatalf("revoke foreign key: want 404, got %d", r.Code)
	}
	// API-key caller cannot mint a new key -> 403.
	if r := selfServiceDo(t, s, http.MethodPost, "/api/me/api-keys", created.APIKey, map[string]string{"name": "minted-by-key"}); r.Code != http.StatusForbidden {
		t.Fatalf("api-key caller mint: want 403, got %d", r.Code)
	}
	// Unknown id -> 404.
	if r := s.do(t, http.MethodDelete, "/api/me/api-keys/does-not-exist", nil, aliceCookie); r.Code != http.StatusNotFound {
		t.Fatalf("revoke unknown key: want 404, got %d", r.Code)
	}
	// Owner revoke -> 200 {ok:true}, key immediately fails auth.
	rev := s.do(t, http.MethodDelete, "/api/me/api-keys/"+created.ID, nil, aliceCookie)
	if rev.Code != http.StatusOK || !strings.Contains(rev.Body.String(), `"ok":true`) {
		t.Fatalf("owner revoke: got %d %s", rev.Code, rev.Body.String())
	}
	if r := selfServiceDo(t, s, http.MethodGet, "/api/me", created.APIKey, nil); r.Code != http.StatusUnauthorized {
		t.Fatalf("revoked key still authenticates: got %d", r.Code)
	}
	var count int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM api_keys WHERE name = 'minted-by-key'`).Scan(&count); err != nil || count != 0 {
		t.Fatalf("mint-by-key row count = %d (err=%v), want 0", count, err)
	}
}

func TestSelfServicePasswordRotation(t *testing.T) {
	s := newTestServer(t)
	admin := s.setup(t, "root", adminPass)
	_, aliceCookie := createAlice(t, s, admin)

	// Second session for alice (another device) plus an existing API key.
	otherSession := s.login(t, "alice", alicePass)
	keyResp := createAPIKeyFor(t, s, aliceCookie, "Subsonic client")
	apiKeyPlain := keyResp["apiKey"].(string)

	var hashBefore string
	if err := s.db.QueryRow(`SELECT password_hash FROM users WHERE username = 'alice'`).Scan(&hashBefore); err != nil {
		t.Fatal(err)
	}

	// Wrong current password -> 400, hash unchanged, sessions intact.
	wrong := s.do(t, http.MethodPost, "/api/me/password", map[string]string{
		"currentPassword": "wrong-password", "newPassword": "brand-new-password-9",
	}, aliceCookie)
	if wrong.Code != http.StatusBadRequest {
		t.Fatalf("wrong current password: want 400, got %d", wrong.Code)
	}
	// Short new password -> 400.
	short := s.do(t, http.MethodPost, "/api/me/password", map[string]string{
		"currentPassword": alicePass, "newPassword": "short",
	}, aliceCookie)
	if short.Code != http.StatusBadRequest {
		t.Fatalf("short new password: want 400, got %d", short.Code)
	}
	// API-key caller cannot rotate password -> 403.
	if r := selfServiceDo(t, s, http.MethodPost, "/api/me/password", apiKeyPlain, map[string]string{
		"currentPassword": alicePass, "newPassword": "brand-new-password-9",
	}); r.Code != http.StatusForbidden {
		t.Fatalf("api key password rotation: want 403, got %d", r.Code)
	}

	// Valid rotation with current session aliceCookie.
	const newPass = "brand-new-password-9"
	rot := s.do(t, http.MethodPost, "/api/me/password", map[string]string{
		"currentPassword": alicePass, "newPassword": newPass,
	}, aliceCookie)
	if rot.Code != http.StatusOK {
		t.Fatalf("valid rotation: want 200, got %d: %s", rot.Code, rot.Body.String())
	}

	var hashAfter string
	var subBox *string
	if err := s.db.QueryRow(`SELECT password_hash, subsonic_password_encrypted FROM users WHERE username = 'alice'`).Scan(&hashAfter, &subBox); err != nil {
		t.Fatal(err)
	}
	if hashAfter == hashBefore {
		t.Fatal("bcrypt password_hash did not change")
	}
	if bcrypt.CompareHashAndPassword([]byte(hashAfter), []byte(newPass)) != nil {
		t.Fatal("new bcrypt hash does not match new password")
	}
	if subBox == nil {
		t.Fatal("subsonic_password_encrypted became NULL")
	}
	plainSub, err := auth.DecryptSecret(*subBox, secret)
	if err != nil || plainSub != newPass {
		t.Fatalf("decrypted subsonic password = %q (err=%v), want %q", plainSub, err, newPass)
	}

	// Subsonic token derivation (opensubsonic tokenIdentity: hex(md5(decrypted + salt)))
	// matches md5(newPass+salt) and no longer matches md5(oldPass+salt).
	salt := "abcdef123456"
	newToken := md5Hex(newPass, salt)
	if got := md5Hex(plainSub, salt); got != newToken {
		t.Fatalf("subsonic token with decrypted secret = %s, want %s", got, newToken)
	}
	if got := md5Hex(alicePass, salt); got == newToken {
		t.Fatal("old password token must differ from new password token")
	}

	// Old password can no longer log in; new password can.
	if rec := s.do(t, http.MethodPost, "/api/login", map[string]string{"username": "alice", "password": alicePass}); rec.Code != http.StatusUnauthorized {
		t.Fatalf("old password login after rotation: want 401, got %d", rec.Code)
	}
	if rec := s.do(t, http.MethodPost, "/api/login", map[string]string{"username": "alice", "password": newPass}); rec.Code != http.StatusOK {
		t.Fatalf("new password login after rotation: want 200, got %d", rec.Code)
	}

	// Current session kept, other session invalidated.
	if rec := s.do(t, http.MethodGet, "/api/me", nil, aliceCookie); rec.Code != http.StatusOK {
		t.Fatalf("current session after rotation: want 200, got %d", rec.Code)
	}
	if rec := s.do(t, http.MethodGet, "/api/me", nil, otherSession); rec.Code != http.StatusUnauthorized {
		t.Fatalf("other session after rotation: want 401, got %d", rec.Code)
	}

	// Existing API key is NOT revoked by password rotation.
	if rec := selfServiceDo(t, s, http.MethodGet, "/api/me", apiKeyPlain, nil); rec.Code != http.StatusOK {
		t.Fatalf("API key after password rotation: want 200, got %d", rec.Code)
	}
}

func md5Hex(password, salt string) string {
	sum := md5.Sum([]byte(password + salt))
	return hex.EncodeToString(sum[:])
}

func TestSelfServicePlaybackPatch(t *testing.T) {
	s := newTestServer(t)
	admin := s.setup(t, "root", adminPass)
	aliceID, aliceCookie := createAlice(t, s, admin)

	if r := s.do(t, http.MethodPatch, "/api/me/playback", map[string]any{"maxBitrateKbps": 128}); r.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous playback patch: want 401, got %d", r.Code)
	}

	// Validation bounds match admin edits: 64..320, mp3/aac/opus.
	for _, bad := range []map[string]any{
		{"transcodeFormat": "flac"},
		{"transcodeFormat": ""},
		{"maxBitrateKbps": 63},
		{"maxBitrateKbps": 321},
	} {
		if r := s.do(t, http.MethodPatch, "/api/me/playback", bad, aliceCookie); r.Code != http.StatusBadRequest {
			t.Fatalf("invalid playback body %v: want 400, got %d", bad, r.Code)
		}
	}

	// Set format + bitrate; response and /api/me both expose them.
	rec := s.do(t, http.MethodPatch, "/api/me/playback", map[string]any{
		"transcodeFormat": "opus", "maxBitrateKbps": 192,
	}, aliceCookie)
	if rec.Code != http.StatusOK {
		t.Fatalf("playback patch: want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var patched struct {
		User map[string]any `json:"user"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &patched); err != nil {
		t.Fatal(err)
	}
	if patched.User["transcodeFormat"] != "opus" || patched.User["maxBitrateKbps"] != float64(192) {
		t.Fatalf("patched user playback fields = %v", patched.User)
	}

	// Partial update changes only bitrate, keeps format; attempts to smuggle
	// admin-only fields (isAdmin, storageQuotaGb) are ignored.
	partial := s.do(t, http.MethodPatch, "/api/me/playback", map[string]any{
		"maxBitrateKbps": 96, "isAdmin": true, "storageQuotaGb": 50,
	}, aliceCookie)
	if partial.Code != http.StatusOK {
		t.Fatalf("partial playback patch: want 200, got %d", partial.Code)
	}
	var me struct {
		User map[string]any `json:"user"`
	}
	meRec := s.do(t, http.MethodGet, "/api/me", nil, aliceCookie)
	if err := json.Unmarshal(meRec.Body.Bytes(), &me); err != nil {
		t.Fatal(err)
	}
	if me.User["maxBitrateKbps"] != float64(96) || me.User["transcodeFormat"] != "opus" {
		t.Fatalf("/api/me playback fields = %v", me.User)
	}
	if me.User["isAdmin"] != false || me.User["storageQuotaGb"] != float64(0) {
		t.Fatalf("mass assignment via playback patch changed admin fields: isAdmin=%v quota=%v", me.User["isAdmin"], me.User["storageQuotaGb"])
	}

	// Explicit null clears back to NULL defaults.
	clear := s.do(t, http.MethodPatch, "/api/me/playback", map[string]any{
		"transcodeFormat": nil, "maxBitrateKbps": nil,
	}, aliceCookie)
	if clear.Code != http.StatusOK {
		t.Fatalf("clear playback patch: want 200, got %d", clear.Code)
	}
	var cleared struct {
		User map[string]any `json:"user"`
	}
	if err := json.Unmarshal(clear.Body.Bytes(), &cleared); err != nil {
		t.Fatal(err)
	}
	if _, ok := cleared.User["transcodeFormat"]; ok {
		t.Fatalf("transcodeFormat not cleared: %v", cleared.User)
	}
	if _, ok := cleared.User["maxBitrateKbps"]; ok {
		t.Fatalf("maxBitrateKbps not cleared: %v", cleared.User)
	}
	var nullCount int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM users WHERE id = ? AND max_bitrate_kbps IS NULL AND transcode_format IS NULL`, aliceID).Scan(&nullCount); err != nil || nullCount != 1 {
		t.Fatalf("DB columns not NULL after clear: count=%d err=%v", nullCount, err)
	}
}
