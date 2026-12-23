// Package interactions is the native favorites/ratings surface (P9c
// native-parity gap from the frontend audit). The OpenSubsonic adapter's
// star/unstar/setRating and these endpoints write the SAME user_songs /
// user_albums / user_artists junction rows — one data path — and the song
// average_rating recompute is shared semantics with the old setRating.
package interactions

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
	"github.com/miquelrosell99/sonarly/server/internal/modules/playlists"
)

// ErrInvalidInput marks a request-body validation failure (400); the route
// layer surfaces the message.
var ErrInvalidInput = errors.New("interactions: invalid input")

// ErrNotFound marks a missing, inactive, out-of-scope, or non-viewable target
// entity (404, indistinguishable from missing).
var ErrNotFound = errors.New("interactions: entity not found")

func invalidf(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidInput, fmt.Sprintf(format, args...))
}

// entityJunction maps the body key to the junction table the old favorites
// repository used. Playlists join the set for the retired server wire parity: the web
// client sends entityType 'playlist' for playlist favorites/ratings.
type entityJunction struct {
	table    string
	idColumn string
}

var (
	songJunction     = entityJunction{"user_songs", "song_id"}
	albumJunction    = entityJunction{"user_albums", "album_id"}
	artistJunction   = entityJunction{"user_artists", "artist_id"}
	playlistJunction = entityJunction{"user_playlists", "playlist_id"}
)

// entityFor validates the discriminated id body ({songId|albumId|artistId|
// playlistId}, exactly one) and returns its junction target. the old native
// endpoints took {entityType, entityId} (routed here by the handlers); the
// the Go server native body may also use the id keys directly.
func entityFor(songID, albumID, artistID, playlistID string) (string, entityJunction, string, error) {
	ids := map[string]string{"song": songID, "album": albumID, "artist": artistID, "playlist": playlistID}
	set := []string{}
	for kind, id := range ids {
		if id != "" {
			set = append(set, kind)
		}
	}
	if len(set) != 1 {
		return "", entityJunction{}, "", invalidf("exactly one entity id is required")
	}
	switch set[0] {
	case "song":
		return "song", songJunction, songID, nil
	case "album":
		return "album", albumJunction, albumID, nil
	case "artist":
		return "artist", artistJunction, artistID, nil
	default:
		return "playlist", playlistJunction, playlistID, nil
	}
}

// Service owns the junction writes.
type Service struct {
	db *sql.DB
}

func NewService(db *sql.DB) *Service { return &Service{db: db} }

// authorizeEntity enforces target write authorization: catalog entities must
// be active and in the caller's library scope; playlists must be viewable
// under playlists.Resolve. Denials answer ErrNotFound (surfaced as 404).
func authorizeEntity(ctx context.Context, q auth.Queries, id auth.Identity, kind, entityID string) error {
	if kind == "playlist" {
		p, err := playlists.GetByID(ctx, q, entityID)
		if errors.Is(err, playlists.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("load playlist for authorization: %w", err)
		}
		access, err := playlists.Resolve(ctx, q, p, id, "")
		if err != nil {
			return fmt.Errorf("resolve playlist access: %w", err)
		}
		if access < playlists.AccessView {
			return ErrNotFound
		}
		return nil
	}
	scope, err := library.GetScope(ctx, q, id.UserID, id.IsAdmin)
	if err != nil {
		return err
	}
	ok, err := library.IsActiveEntityInScope(ctx, q, scope, kind, entityID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrNotFound
	}
	return nil
}

func upsertStar(ctx context.Context, q auth.Queries, table, idColumn, userID, entityID string, starred int) error {
	var now any
	if starred == 1 {
		now = time.Now().UTC().Format("2006-01-02T15:04:05.000Z")
	}
	_, err := q.ExecContext(ctx, `
		INSERT INTO `+table+` (user_id, `+idColumn+`, starred, starred_at) VALUES (?, ?, ?, ?)
		ON CONFLICT(user_id, `+idColumn+`) DO UPDATE SET
			starred = excluded.starred,
			starred_at = CASE WHEN excluded.starred = 1 THEN COALESCE(`+table+`.starred_at, excluded.starred_at) ELSE NULL END`,
		userID, entityID, starred, now)
	return err
}

// SetFavorite stars or unstars an authorized entity for the caller. The
// scope/access check and the upsert run in one transaction so denied targets
// never gain a junction row.
func (s *Service) SetFavorite(ctx context.Context, id auth.Identity, songID, albumID, artistID, playlistID string, starred bool) error {
	kind, junction, entityID, err := entityFor(songID, albumID, artistID, playlistID)
	if err != nil {
		return err
	}
	star := 0
	if starred {
		star = 1
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin set favorite: %w", err)
	}
	defer tx.Rollback()
	if err := authorizeEntity(ctx, tx, id, kind, entityID); err != nil {
		return err
	}
	if err := upsertStar(ctx, tx, junction.table, junction.idColumn, id.UserID, entityID, star); err != nil {
		return fmt.Errorf("set favorite: %w", err)
	}
	return tx.Commit()
}

// SetRating stores the caller's rating (0..5 in 0.5 steps, the retired server half-ratings)
// or clears it with nil on an authorized entity. Song ratings recompute
// songs.average_rating exactly like the old setRating.
func (s *Service) SetRating(ctx context.Context, id auth.Identity, songID, albumID, artistID, playlistID string, rating *float64) error {
	kind, junction, entityID, err := entityFor(songID, albumID, artistID, playlistID)
	if err != nil {
		return err
	}
	if rating != nil {
		r := *rating
		if math.IsNaN(r) || math.IsInf(r, 0) || r < 0 || r > 5 || r*2 != math.Round(r*2) {
			return invalidf("rating must be between 0 and 5 in 0.5 increments")
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin set rating: %w", err)
	}
	defer tx.Rollback()
	if err := authorizeEntity(ctx, tx, id, kind, entityID); err != nil {
		return err
	}
	var value any
	if rating != nil {
		value = *rating
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO `+junction.table+` (user_id, `+junction.idColumn+`, rating) VALUES (?, ?, ?)
		ON CONFLICT(user_id, `+junction.idColumn+`) DO UPDATE SET rating = excluded.rating`,
		id.UserID, entityID, value); err != nil {
		return fmt.Errorf("set rating: %w", err)
	}
	if junction.table == "user_songs" {
		if _, err := tx.ExecContext(ctx, `
			UPDATE songs
			SET average_rating = (SELECT AVG(rating) FROM user_songs WHERE song_id = ?)
			WHERE id = ?`, entityID, entityID); err != nil {
			return fmt.Errorf("recompute average rating: %w", err)
		}
	}
	return tx.Commit()
}
