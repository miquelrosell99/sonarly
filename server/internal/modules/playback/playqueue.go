package playback

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/catalog"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
)

// Play queue position and timestamps: position_ms (native positionMs and
// Subsonic position) is ALWAYS integer milliseconds. updatedAt is UTC
// ISO-8601 with millisecond precision (YYYY-MM-DDTHH:MM:SS.mmmZ), fixed width
// so string comparison orders chronologically.

const maxPlayQueueSongs = 10000

const playQueueTimeLayout = "2006-01-02T15:04:05.000Z"

// ErrPlayQueueConflict is returned by SavePlayQueue when baseUpdatedAt is
// non-nil and an existing row's updated_at is strictly newer than it. The
// current server queue is returned alongside the sentinel on HTTP handlers
// via loadConflictQueue (native 409 body).
var ErrPlayQueueConflict = errors.New("playback: play queue modified since baseUpdatedAt")

// PlayQueue is the canonical cross-device queue model. UpdatedAt is nil when
// the user has never saved a queue (or the row is absent).
type PlayQueue struct {
	SongIDs       []string `json:"songIds"`
	CurrentSongID *string  `json:"currentSongId"`
	PositionMs    int      `json:"positionMs"`
	UpdatedAt     *string  `json:"updatedAt"`
}

// PlayQueueSnapshot pairs the scoped queue with full native Song objects
// aligned 1:1 with SongIDs (songs[i].id == songIDs[i]) so clients hydrate a
// queue in one request. ChangedBy is the last writer's username (used by the
// Subsonic adapter's changedBy attribute).
type PlayQueueSnapshot struct {
	Queue     PlayQueue
	ChangedBy string
	Songs     []catalog.Song
}

type playQueueRow struct {
	songIDsJSON   string
	currentSongID sql.NullString
	positionMs    int64
	updatedAt     string
	changedBy     string
}

// filterScopedActiveSongIDs keeps ids that name active songs inside scope,
// preserving the caller's original order and duplicates. Scope rules come
// from library.ScopeCondition: admins match all active songs globally (scope
// All), non-admins only user_libraries assignments, and library_id IS NULL
// never matches a non-admin scope.
func (s *Service) filterScopedActiveSongIDs(ctx context.Context, scope library.Scope, ids []string) ([]string, error) {
	if len(ids) == 0 {
		return []string{}, nil
	}
	scopeCond := library.ScopeCondition(scope, "s.library_id")
	allowed := make(map[string]bool, len(ids))
	for start := 0; start < len(ids); start += 400 {
		end := start + 400
		if end > len(ids) {
			end = len(ids)
		}
		chunk := ids[start:end]
		ph := ""
		args := make([]any, 0, len(chunk)+len(scopeCond.Params))
		for i, id := range chunk {
			if i > 0 {
				ph += ","
			}
			ph += "?"
			args = append(args, id)
		}
		args = append(args, scopeCond.Params...)
		rows, err := s.db.QueryContext(ctx,
			`SELECT s.id FROM songs s WHERE s.active = 1 AND s.id IN (`+ph+`) `+scopeCond.SQL, args...)
		if err != nil {
			return nil, fmt.Errorf("filter play queue songs: %w", err)
		}
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				rows.Close()
				return nil, fmt.Errorf("filter play queue songs: %w", err)
			}
			allowed[id] = true
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, fmt.Errorf("filter play queue songs: %w", err)
		}
		rows.Close()
	}
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		if allowed[id] {
			out = append(out, id)
		}
	}
	return out, nil
}

type rowQuerier interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func loadPlayQueueRow(ctx context.Context, q rowQuerier, userID string) (*playQueueRow, error) {
	var r playQueueRow
	err := q.QueryRowContext(ctx,
		`SELECT song_ids, current_song_id, position_ms, updated_at, changed_by
		 FROM user_play_queues WHERE user_id = ?`, userID).
		Scan(&r.songIDsJSON, &r.currentSongID, &r.positionMs, &r.updatedAt, &r.changedBy)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load play queue: %w", err)
	}
	return &r, nil
}

// normalizePlayQueueInput applies the shared write rules for filtered song
// ids: currentSongID is kept only if present in filtered (otherwise first
// remaining id, or nil when empty); positionMs resets to 0 when the requested
// current song was dropped or queue is empty, and is never negative.
func normalizePlayQueueInput(filtered []string, requestedCurrent *string, positionMs int) (*string, int) {
	if len(filtered) == 0 {
		return nil, 0
	}
	if requestedCurrent != nil && *requestedCurrent != "" {
		for _, id := range filtered {
			if id == *requestedCurrent {
				return requestedCurrent, positionMs
			}
		}
		// Requested current missing from filtered ids: fall back to first at 0.
		c := filtered[0]
		return &c, 0
	}
	c := filtered[0]
	return &c, positionMs
}

// scopedPlayQueueSnapshot converts a stored row into the caller's currently
// playable/scoped queue. Rule: current song and position survive ONLY when
// the stored current_song_id is still present in the filtered list; if the
// current song dropped out (deleted, deactivated, or library unassigned), the
// queue falls back to the first remaining song at position 0 (and nil current
// with position 0 when nothing remains). updatedAt always reflects the stored
// row's timestamp so version chaining stays intact.
func (s *Service) scopedPlayQueueSnapshot(ctx context.Context, scope library.Scope, userID string, r *playQueueRow) (*PlayQueueSnapshot, error) {
	if r == nil {
		return &PlayQueueSnapshot{Queue: PlayQueue{SongIDs: []string{}, CurrentSongID: nil, PositionMs: 0, UpdatedAt: nil}, Songs: []catalog.Song{}}, nil
	}
	var storedIDs []string
	if err := json.Unmarshal([]byte(r.songIDsJSON), &storedIDs); err != nil {
		storedIDs = []string{}
	}
	filtered, err := s.filterScopedActiveSongIDs(ctx, scope, storedIDs)
	if err != nil {
		return nil, err
	}
	curValid := false
	if r.currentSongID.Valid && r.currentSongID.String != "" {
		for _, id := range filtered {
			if id == r.currentSongID.String {
				curValid = true
				break
			}
		}
	}
	var current *string
	posMs := int(r.positionMs)
	if posMs < 0 {
		posMs = 0
	}
	if curValid {
		c := r.currentSongID.String
		current = &c
	} else {
		posMs = 0
		if len(filtered) > 0 {
			c := filtered[0]
			current = &c
		}
	}
	updatedAt := r.updatedAt
	return s.buildSnapshot(ctx, scope, userID, PlayQueue{
		SongIDs:       filtered,
		CurrentSongID: current,
		PositionMs:    posMs,
		UpdatedAt:     &updatedAt,
	}, r.changedBy)
}

func (s *Service) buildSnapshot(ctx context.Context, scope library.Scope, userID string, pq PlayQueue, changedBy string) (*PlayQueueSnapshot, error) {
	if pq.SongIDs == nil {
		pq.SongIDs = []string{}
	}
	songs, err := catalog.SongsByIDs(ctx, s.db, userID, scope, pq.SongIDs)
	if err != nil {
		return nil, err
	}
	byID := make(map[string]catalog.Song, len(songs))
	for _, sg := range songs {
		byID[sg.ID] = sg
	}
	outIDs := make([]string, 0, len(pq.SongIDs))
	aligned := make([]catalog.Song, 0, len(pq.SongIDs))
	for _, id := range pq.SongIDs {
		if sg, ok := byID[id]; ok {
			outIDs = append(outIDs, id)
			aligned = append(aligned, sg)
		}
	}
	pq.SongIDs = outIDs
	return &PlayQueueSnapshot{Queue: pq, ChangedBy: changedBy, Songs: aligned}, nil
}

// GetPlayQueue returns the caller's queue filtered against current liveness
// and library scope (never another user's queue).
func (s *Service) GetPlayQueue(ctx context.Context, id auth.Identity) (*PlayQueueSnapshot, error) {
	scope, err := library.GetScope(ctx, s.db, id.UserID, id.IsAdmin)
	if err != nil {
		return nil, err
	}
	r, err := loadPlayQueueRow(ctx, s.db, id.UserID)
	if err != nil {
		return nil, err
	}
	return s.scopedPlayQueueSnapshot(ctx, scope, id.UserID, r)
}

// SavePlayQueue validates and scope-filters a new queue and writes it for
// id.UserID. positionMs is integer milliseconds (negative -> 400 bodyError).
// baseUpdatedAt nil means last-writer-wins overwrite (Subsonic semantics);
// non-nil string enforces compare-and-set: if a row exists and its updated_at
// is strictly newer than baseUpdatedAt, nothing is written and
// ErrPlayQueueConflict is returned (use GetPlayQueueConflict for the body).
func (s *Service) SavePlayQueue(ctx context.Context, id auth.Identity, songIDs []string, currentSongID *string, positionMs int, baseUpdatedAt *string) (*PlayQueueSnapshot, error) {
	if positionMs < 0 {
		return nil, invalidBody("positionMs must be a non-negative integer (milliseconds)")
	}
	if len(songIDs) > maxPlayQueueSongs {
		return nil, invalidBody(fmt.Sprintf("songIds must contain at most %d items", maxPlayQueueSongs))
	}
	if baseUpdatedAt != nil {
		if _, err := time.Parse(time.RFC3339Nano, *baseUpdatedAt); err != nil {
			return nil, invalidBody("baseUpdatedAt must be an RFC3339 timestamp")
		}
	}
	scope, err := library.GetScope(ctx, s.db, id.UserID, id.IsAdmin)
	if err != nil {
		return nil, err
	}
	filtered, err := s.filterScopedActiveSongIDs(ctx, scope, songIDs)
	if err != nil {
		return nil, err
	}
	curPtr, posMs := normalizePlayQueueInput(filtered, currentSongID, positionMs)

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	prev, err := loadPlayQueueRow(ctx, tx, id.UserID)
	if err != nil {
		return nil, err
	}
	if baseUpdatedAt != nil && prev != nil {
		storedT, err := time.Parse(time.RFC3339Nano, prev.updatedAt)
		baseT, baseErr := time.Parse(time.RFC3339Nano, *baseUpdatedAt)
		if err == nil && baseErr == nil && storedT.After(baseT) {
			return nil, ErrPlayQueueConflict
		}
	}

	now := time.Now().UTC().Truncate(time.Millisecond)
	if prev != nil {
		if prevT, err := time.Parse(time.RFC3339Nano, prev.updatedAt); err == nil && !now.After(prevT) {
			now = prevT.Add(time.Millisecond)
		}
	}
	updatedAt := now.Format(playQueueTimeLayout)
	idsJSON, err := json.Marshal(filtered)
	if err != nil {
		return nil, err
	}
	var curVal any
	if curPtr != nil {
		curVal = *curPtr
	}
	_, err = tx.ExecContext(ctx, `
		INSERT INTO user_play_queues (user_id, song_ids, current_song_id, position_ms, updated_at, changed_by)
		VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT(user_id) DO UPDATE SET
			song_ids = excluded.song_ids,
			current_song_id = excluded.current_song_id,
			position_ms = excluded.position_ms,
			updated_at = excluded.updated_at,
			changed_by = excluded.changed_by`,
		id.UserID, string(idsJSON), curVal, posMs, updatedAt, id.Username)
	if err != nil {
		return nil, fmt.Errorf("save play queue: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	pq := PlayQueue{SongIDs: filtered, CurrentSongID: curPtr, PositionMs: posMs, UpdatedAt: &updatedAt}
	return s.buildSnapshot(ctx, scope, id.UserID, pq, id.Username)
}
