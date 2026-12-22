package users_test

import (
	"net/http"
	"strings"
	"testing"
)

func TestStorageQuotaCRUDAndValidation(t *testing.T) {
	s := newTestServer(t)
	admin := s.setup(t, "admin", adminPass)

	// Default when omitted is 0 (disabled).
	s.createUser(t, admin, map[string]any{"username": "defaultq", "password": alicePass})
	// Explicit quota on create.
	s.createUser(t, admin, map[string]any{"username": "capped", "password": alicePass, "storageQuotaGb": 10.5})

	capped := s.findUser(t, admin, "capped")
	if got := capped["storageQuotaGb"].(float64); got != 10.5 {
		t.Fatalf("created storageQuotaGb = %v, want 10.5", got)
	}
	defq := s.findUser(t, admin, "defaultq")
	if got := defq["storageQuotaGb"].(float64); got != 0 {
		t.Fatalf("default storageQuotaGb = %v, want 0", got)
	}
	cappedID := capped["id"].(string)

	// Negative quota rejected on create and update.
	for _, body := range []map[string]any{
		{"username": "neg", "password": alicePass, "storageQuotaGb": -1},
	} {
		rec := s.createUser(t, admin, body)
		if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "storage quota") {
			t.Fatalf("negative create quota: want 400 storage quota error, got %d %s", rec.Code, rec.Body.String())
		}
	}
	rec := s.do(t, http.MethodPut, "/api/admin/users/"+cappedID, map[string]any{"storageQuotaGb": -0.5}, admin)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("negative update quota: want 400, got %d", rec.Code)
	}

	// Unrelated update preserves quota; explicit 0 and explicit null disable it.
	rec = s.do(t, http.MethodPut, "/api/admin/users/"+cappedID, map[string]any{"name": "Cap"}, admin)
	if rec.Code != http.StatusOK {
		t.Fatalf("rename: %d", rec.Code)
	}
	if got := s.findUser(t, admin, "capped")["storageQuotaGb"].(float64); got != 10.5 {
		t.Fatalf("quota clobbered by unrelated update: %v", got)
	}
	rec = s.do(t, http.MethodPut, "/api/admin/users/"+cappedID, map[string]any{"storageQuotaGb": 0}, admin)
	if rec.Code != http.StatusOK {
		t.Fatalf("set 0 quota: %d", rec.Code)
	}
	if got := s.findUser(t, admin, "capped")["storageQuotaGb"].(float64); got != 0 {
		t.Fatalf("quota after 0 = %v, want 0", got)
	}
	rec = s.do(t, http.MethodPut, "/api/admin/users/"+cappedID, map[string]any{"storageQuotaGb": 5}, admin)
	if rec.Code != http.StatusOK {
		t.Fatalf("set 5 quota: %d", rec.Code)
	}
	rec = s.do(t, http.MethodPut, "/api/admin/users/"+cappedID, map[string]any{"storageQuotaGb": nil}, admin)
	if rec.Code != http.StatusOK {
		t.Fatalf("set null quota: %d", rec.Code)
	}
	if got := s.findUser(t, admin, "capped")["storageQuotaGb"].(float64); got != 0 {
		t.Fatalf("quota after null = %v, want 0", got)
	}
}
