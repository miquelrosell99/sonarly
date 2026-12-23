package library

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
)

// AlbumScopeCondition restricts album queries (alias `a`) to albums with at
// least one active in-scope song. Admins (scope.All) are unrestricted.
func AlbumScopeCondition(scope Scope) Condition {
	if scope.All {
		return Condition{}
	}
	c := ScopeCondition(scope, "s.library_id")
	return Condition{
		SQL:    "AND EXISTS (SELECT 1 FROM songs s WHERE s.album_id = a.id AND s.active = 1 " + c.SQL + ")",
		Params: c.Params,
	}
}

// ArtistScopeCondition restricts artist queries (alias `ar`) to artists with
// at least one active in-scope song via the primary artist column. Admins are
// unrestricted.
func ArtistScopeCondition(scope Scope) Condition {
	if scope.All {
		return Condition{}
	}
	c := ScopeCondition(scope, "s.library_id")
	return Condition{
		SQL:    "AND EXISTS (SELECT 1 FROM songs s WHERE s.artist_id = ar.id AND s.active = 1 " + c.SQL + ")",
		Params: c.Params,
	}
}

// IsActiveEntityInScope reports whether a catalog entity (kind "song",
// "album", or "artist") exists, is active, and is reachable under the
// caller's library scope. Unlike IsSongInScope, active = 1 is always
// enforced (including for admins) and scope.All never short-circuits
// existence. Songs with library_id NULL only satisfy non-All scopes never
// (ScopeCondition's IN list never matches NULL), so they stay admin-only.
func IsActiveEntityInScope(ctx context.Context, q auth.Queries, scope Scope, kind, entityID string) (bool, error) {
	var query string
	var cond Condition
	var args []any
	switch kind {
	case "song":
		cond = ScopeCondition(scope, "s.library_id")
		query = `SELECT 1 FROM songs s WHERE s.id = ? AND s.active = 1 ` + cond.SQL + ` LIMIT 1`
		args = append([]any{entityID}, cond.Params...)
	case "album":
		cond = AlbumScopeCondition(scope)
		query = `SELECT 1 FROM albums a WHERE a.id = ? AND a.active = 1 ` + cond.SQL + ` LIMIT 1`
		args = append([]any{entityID}, cond.Params...)
	case "artist":
		cond = ArtistScopeCondition(scope)
		query = `SELECT 1 FROM artists ar WHERE ar.id = ? AND ar.active = 1 ` + cond.SQL + ` LIMIT 1`
		args = append([]any{entityID}, cond.Params...)
	default:
		return false, fmt.Errorf("unknown catalog entity kind %q", kind)
	}
	var one int
	err := q.QueryRowContext(ctx, query, args...).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("check %s scope: %w", kind, err)
	}
	return true, nil
}
