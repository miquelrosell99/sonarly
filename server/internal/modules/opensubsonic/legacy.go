package opensubsonic

import (
	"database/sql"
	"encoding/xml"
	"errors"
	"net/http"
	"slices"

	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
)

// Legacy Subsonic endpoints added in Slice 4: search2 and getMusicDirectory.
// Both reuse the exact scoped active queries behind search3 and browsing.go
// (user_libraries scope; library_id IS NULL admin-only; admins global over
// active content) — never unscoped catalog queries.

type searchResult2Payload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	SearchResult2 searchResult3Body `xml:"searchResult2" json:"searchResult2"`
}

// search2 implements /rest/search2.view (quirks doc B12): legacy counterpart of
// search3 returning the same Artist/Album/Song DTOs and omitting empty category
// keys. Missing `query` param (key absent) answers code 10; a present-but-empty
// or whitespace/quote-only query follows B6 (unfiltered paginated browse).
// Counts default 20 and clamp to 500 like search3.
func (h *Handler) search2(w http.ResponseWriter, r *http.Request) {
	id, _ := auth.IdentityFrom(r.Context())
	q := r.URL.Query()
	if _, present := q["query"]; !present {
		Error(w, r, CodeMissingParam, "Missing query parameter")
		return
	}
	artistCount := min(queryInt(q.Get("artistCount"), 20), 500)
	artistOffset := queryInt(q.Get("artistOffset"), 0)
	albumCount := min(queryInt(q.Get("albumCount"), 20), 500)
	albumOffset := queryInt(q.Get("albumOffset"), 0)
	songCount := min(queryInt(q.Get("songCount"), 20), 500)
	songOffset := queryInt(q.Get("songOffset"), 0)

	scope, err := library.GetScope(r.Context(), h.db, id.UserID, id.IsAdmin)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	result, err := h.runSearch(r.Context(), id.UserID, scope, normalizeSearchTerm(q.Get("query")),
		artistCount, artistOffset, albumCount, albumOffset, songCount, songOffset)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	respond(w, r, searchResult2Payload{Envelope: okEnvelope(), SearchResult2: result})
}

type directoryBody struct {
	ID     string `xml:"id,attr" json:"id"`
	Name   string `xml:"name,attr" json:"name"`
	Parent string `xml:"parent,attr,omitempty" json:"parent,omitempty"`
	Child  any    `xml:"child" json:"child"`
}

type directoryPayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	Directory directoryBody `xml:"directory" json:"directory"`
}

// getMusicDirectory implements legacy /rest/getMusicDirectory.view (B11).
// getIndexes emits artist ids (child:[]), and getMusicFolders emits real library
// ids (B1), so supported `id` kinds are:
//   - album id (active + in-scope, albumScopeFilter): child = full Song Children
//     ordered by disc_number, track_number, id; parent = album's primary/first artist id.
//   - artist id (active + in-scope): child = full Album children (isDir=true)
//     ordered by year, name, id (same album set and order rule as getArtist).
//   - library folder id (from getMusicFolders, caller-scoped): child = Album
//     children having at least one active song in that library and in caller scope.
//
// Missing/empty `id` → code 10; unknown, inactive, or out-of-scope id → code 70.
func (h *Handler) getMusicDirectory(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	ident, _ := auth.IdentityFrom(ctx)
	dirID := r.URL.Query().Get("id")
	if dirID == "" {
		Error(w, r, CodeMissingParam, "Missing id parameter")
		return
	}
	scope, err := library.GetScope(ctx, h.db, ident.UserID, ident.IsAdmin)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	// 1. Album id.
	albumScope := albumScopeFilter(scope)
	row := h.db.QueryRowContext(ctx,
		albumSelect+`
		WHERE a.id = ? AND a.active = 1 `+albumScope.SQL,
		append([]any{ident.UserID, dirID}, albumScope.Params...)...)
	albumRow, err := scanAlbumRow(row)
	if err == nil {
		mappedAlbums, err := h.mapAlbums(ctx, []AlbumSource{albumRow}, ident.UserID != "")
		if err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		songScope := library.ScopeCondition(scope, "s.library_id")
		srows, err := h.db.QueryContext(ctx,
			`SELECT `+songColumns+`,
				a.name AS album_name, ar.name AS artist_name, l.path AS library_path,
				us.starred, us.rating, us.play_count, us.starred_at
			`+songJoins+`
			WHERE s.album_id = ? AND s.active = 1 `+songScope.SQL+`
			ORDER BY s.disc_number, s.track_number, s.id`,
			append([]any{ident.UserID, dirID}, songScope.Params...)...)
		if err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		songRows := []SongSource{}
		for srows.Next() {
			s, serr := scanSongRow(srows)
			if serr != nil {
				srows.Close()
				Error(w, r, CodeGeneric, "internal error")
				return
			}
			songRows = append(songRows, s)
		}
		srows.Close()
		if err := srows.Err(); err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		songs, err := h.mapSongs(ctx, songRows, ident.UserID != "")
		if err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		respond(w, r, directoryPayload{
			Envelope: okEnvelope(),
			Directory: directoryBody{
				ID: albumRow.ID, Name: albumRow.Name, Parent: mappedAlbums[0].Parent, Child: songs,
			},
		})
		return
	}
	if !errors.Is(err, sql.ErrNoRows) {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	// 2. Artist id.
	artistScope := artistScopeFilter(scope)
	arow := h.db.QueryRowContext(ctx,
		`SELECT `+artistColumns+`, `+artistAlbumCountSQL+`, uar.starred, uar.rating, uar.starred_at
		FROM artists ar
		LEFT JOIN user_artists uar ON uar.user_id = ? AND uar.artist_id = ar.id
		WHERE ar.id = ? AND ar.active = 1 `+artistScope.SQL,
		append([]any{ident.UserID, dirID}, artistScope.Params...)...)
	artistRow, err := scanArtistRow(arow)
	if err == nil {
		arows, err := h.db.QueryContext(ctx,
			albumSelect+`
			WHERE a.artist_id = ? AND a.active = 1 `+albumScope.SQL+`
			ORDER BY a.year, a.name, a.id`,
			append([]any{ident.UserID, dirID}, albumScope.Params...)...)
		if err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		albumRows := []AlbumSource{}
		for arows.Next() {
			a, aerr := scanAlbumRow(arows)
			if aerr != nil {
				arows.Close()
				Error(w, r, CodeGeneric, "internal error")
				return
			}
			albumRows = append(albumRows, a)
		}
		arows.Close()
		if err := arows.Err(); err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		albums, err := h.mapAlbums(ctx, albumRows, ident.UserID != "")
		if err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		respond(w, r, directoryPayload{
			Envelope:  okEnvelope(),
			Directory: directoryBody{ID: artistRow.ID, Name: artistRow.Name, Child: albums},
		})
		return
	}
	if !errors.Is(err, sql.ErrNoRows) {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	// 3. Library folder id (getMusicFolders ids are real library ids per B1).
	var folderName string
	err = h.db.QueryRowContext(ctx, `SELECT name FROM libraries WHERE id = ?`, dirID).Scan(&folderName)
	if err == nil && (scope.All || slices.Contains(scope.IDs, dirID)) {
		arows, err := h.db.QueryContext(ctx,
			albumSelect+`
			WHERE a.active = 1 AND EXISTS (
				SELECT 1 FROM songs s WHERE s.album_id = a.id AND s.active = 1 AND s.library_id = ?
			) `+albumScope.SQL+`
			ORDER BY a.name, a.id`,
			append([]any{ident.UserID, dirID}, albumScope.Params...)...)
		if err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		albumRows := []AlbumSource{}
		for arows.Next() {
			a, aerr := scanAlbumRow(arows)
			if aerr != nil {
				arows.Close()
				Error(w, r, CodeGeneric, "internal error")
				return
			}
			albumRows = append(albumRows, a)
		}
		arows.Close()
		if err := arows.Err(); err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		albums, err := h.mapAlbums(ctx, albumRows, ident.UserID != "")
		if err != nil {
			Error(w, r, CodeGeneric, "internal error")
			return
		}
		respond(w, r, directoryPayload{
			Envelope:  okEnvelope(),
			Directory: directoryBody{ID: dirID, Name: folderName, Child: albums},
		})
		return
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	Error(w, r, CodeForbidden, "Data not found")
}
