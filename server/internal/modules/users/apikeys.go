package users

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/miquelrosell99/sonarly/server/internal/httpserver"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
)

const (
	apiKeyTokenPrefix   = "snk_"
	maxAPIKeyNameLength = 100
)

var (
	ErrAPIKeyNameRequired = errors.New("API key name is required")
	ErrAPIKeyNameTooLong  = errors.New("API key name must be at most 100 characters")
	ErrAPIKeyNotFound     = errors.New("API key not found")
)

// APIKeySummary is the non-secret view of an api_keys row. Plaintext tokens
// and digests never appear in it.
type APIKeySummary struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	CreatedAt  string  `json:"createdAt"`
	LastUsedAt *string `json:"lastUsedAt"`
}

// CreatedAPIKey is returned only by CreateAPIKey: APIKey is the one-time
// plaintext token, never stored at rest.
type CreatedAPIKey struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	CreatedAt string `json:"createdAt"`
	APIKey    string `json:"apiKey"`
}

// CreateAPIKey mints a cryptographically random 256-bit token ("snk_" + 64 hex
// chars) and stores only its SHA-256 hex digest, matching auth.VerifyAPIKey.
func (s *Service) CreateAPIKey(ctx context.Context, userID, name string) (*CreatedAPIKey, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, ErrAPIKeyNameRequired
	}
	if utf8.RuneCountInString(name) > maxAPIKeyNameLength {
		return nil, ErrAPIKeyNameTooLong
	}
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return nil, fmt.Errorf("generate API key token: %w", err)
	}
	plaintext := apiKeyTokenPrefix + hex.EncodeToString(raw)
	sum := sha256.Sum256([]byte(plaintext))

	id := uuid.NewString()
	now := nowISO()
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO api_keys (id, user_id, key_hash, name, created_at) VALUES (?, ?, ?, ?, ?)`,
		id, userID, hex.EncodeToString(sum[:]), name, now); err != nil {
		return nil, fmt.Errorf("insert API key: %w", err)
	}
	return &CreatedAPIKey{ID: id, Name: name, CreatedAt: now, APIKey: plaintext}, nil
}

// ListAPIKeys lists the caller's own keys newest first. Pre-migration keys
// carry an empty name until re-created.
func (s *Service) ListAPIKeys(ctx context.Context, userID string) ([]APIKeySummary, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, name, created_at, last_used_at FROM api_keys
		 WHERE user_id = ? ORDER BY created_at DESC, rowid DESC`, userID)
	if err != nil {
		return nil, fmt.Errorf("list API keys: %w", err)
	}
	defer rows.Close()

	keys := make([]APIKeySummary, 0)
	for rows.Next() {
		var k APIKeySummary
		if err := rows.Scan(&k.ID, &k.Name, &k.CreatedAt, &k.LastUsedAt); err != nil {
			return nil, fmt.Errorf("scan API key: %w", err)
		}
		keys = append(keys, k)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list API keys: %w", err)
	}
	return keys, nil
}

// DeleteAPIKey revokes one of the caller's own keys; a missing or foreign id
// both report ErrAPIKeyNotFound so ownership is never leaked.
func (s *Service) DeleteAPIKey(ctx context.Context, userID, keyID string) error {
	res, err := s.db.ExecContext(ctx,
		`DELETE FROM api_keys WHERE id = ? AND user_id = ?`, keyID, userID)
	if err != nil {
		return fmt.Errorf("delete API key: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("delete API key: %w", err)
	}
	if n == 0 {
		return ErrAPIKeyNotFound
	}
	return nil
}

func (h *Handler) listAPIKeys(w http.ResponseWriter, r *http.Request) {
	id, _ := auth.IdentityFrom(r.Context())
	keys, err := h.svc.ListAPIKeys(r.Context(), id.UserID)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"apiKeys": keys})
}

func (h *Handler) createAPIKey(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	id, _ := auth.IdentityFrom(r.Context())
	key, err := h.svc.CreateAPIKey(r.Context(), id.UserID, body.Name)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpserver.JSON(w, http.StatusCreated, key)
}

func (h *Handler) deleteAPIKey(w http.ResponseWriter, r *http.Request) {
	id, _ := auth.IdentityFrom(r.Context())
	if err := h.svc.DeleteAPIKey(r.Context(), id.UserID, chi.URLParam(r, "id")); err != nil {
		if errors.Is(err, ErrAPIKeyNotFound) {
			httpserver.Error(w, http.StatusNotFound, "API key not found")
			return
		}
		writeServiceError(w, r, err)
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"ok": true})
}
