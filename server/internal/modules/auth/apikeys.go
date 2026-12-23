package auth

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"
)

// VerifyAPIKey hashes key with SHA-256 (hex, like the old api-keys.ts) and looks
// it up in api_keys. It returns the owning user's id. Keys are digests at
// rest, so a lookup never reveals or accepts plaintext material beyond what
// the caller presented.
func VerifyAPIKey(ctx context.Context, q Queries, key string) (string, error) {
	sum := sha256.Sum256([]byte(key))
	var userID string
	err := q.QueryRowContext(ctx,
		`SELECT user_id FROM api_keys WHERE key_hash = ?`, hex.EncodeToString(sum[:])).
		Scan(&userID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("verify api key: %w", err)
	}
	return userID, nil
}

const apiKeyTouchInterval = 60 * time.Second

var (
	apiKeyTouchMu sync.Mutex
	apiKeyTouches = map[string]time.Time{}
)

// TouchAPIKeyLastUsed records last_used_at for a successfully verified key at
// most once per apiKeyTouchInterval per key digest across native and Subsonic
// auth paths. Best-effort: a failed write is logged and never rejects the request.
func TouchAPIKeyLastUsed(ctx context.Context, q Queries, key string) {
	sum := sha256.Sum256([]byte(key))
	digest := hex.EncodeToString(sum[:])
	now := time.Now()

	apiKeyTouchMu.Lock()
	last, seen := apiKeyTouches[digest]
	if seen && now.Sub(last) < apiKeyTouchInterval {
		apiKeyTouchMu.Unlock()
		return
	}
	apiKeyTouches[digest] = now
	if len(apiKeyTouches) > 4096 {
		for k, t := range apiKeyTouches {
			if now.Sub(t) >= apiKeyTouchInterval {
				delete(apiKeyTouches, k)
			}
		}
	}
	apiKeyTouchMu.Unlock()

	if _, err := q.ExecContext(ctx,
		`UPDATE api_keys SET last_used_at = ? WHERE key_hash = ?`, iso(now), digest); err != nil {
		slog.Default().WarnContext(ctx, "api key last_used_at update failed", "err", err)
		apiKeyTouchMu.Lock()
		delete(apiKeyTouches, digest)
		apiKeyTouchMu.Unlock()
	}
}
