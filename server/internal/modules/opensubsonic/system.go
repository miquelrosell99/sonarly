package opensubsonic

import (
	"database/sql"
	"encoding/xml"
	"errors"
	"net/http"

	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
)

// System group payloads (retired routes/system.ts).

type licensePayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	License licenseBody `xml:"license" json:"license"`
}

type licenseBody struct {
	Valid bool `xml:"valid,attr" json:"valid"`
}

// OpenSubsonicExtension is one advertised OpenSubsonic extension entry.
type OpenSubsonicExtension struct {
	Name     string `xml:"name,attr" json:"name"`
	Versions []int  `xml:"versions" json:"versions"`
}

type extensionsPayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	OpenSubsonicExtensions []OpenSubsonicExtension `xml:"openSubsonicExtensions" json:"openSubsonicExtensions"`
}

type userPayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	User *User `xml:"user" json:"user"`
}

// ping answers an empty OK envelope (retired /rest/ping.view).
func (h *Handler) ping(w http.ResponseWriter, r *http.Request) {
	respond(w, r, emptyPayload{Envelope: okEnvelope()})
}

// getLicense answers the unconditional valid license (retired /rest/getLicense.view).
func (h *Handler) getLicense(w http.ResponseWriter, r *http.Request) {
	respond(w, r, licensePayload{
		Envelope: okEnvelope(),
		License:  licenseBody{Valid: true},
	})
}

// getOpenSubsonicExtensions advertises ONLY transcodeOffset v1 (timeOffset on
// stream for music). songLyrics, formPost, songAnnotate remain unadvertised.
func (h *Handler) getOpenSubsonicExtensions(w http.ResponseWriter, r *http.Request) {
	respond(w, r, extensionsPayload{
		Envelope: okEnvelope(),
		OpenSubsonicExtensions: []OpenSubsonicExtension{
			{Name: "transcodeOffset", Versions: []int{1}},
		},
	})
}

// getUser describes the authenticated caller (retired /rest/getUser.view,
// quirks doc S4/S5): the retired server role matrix, transcoding prefs from the users
// row, and — the one the Go server fix — the real scoped library ids in folder
// instead of the hardcoded ["0"].
func (h *Handler) getUser(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.IdentityFrom(r.Context())
	if !ok {
		// Cannot happen through the auth hook; guards direct composition.
		Error(w, r, CodeUnauthorized, "Wrong username or password")
		return
	}

	var (
		username        string
		isAdmin         bool
		maxBitrateKbps  *int
		transcodeFormat *string
	)
	err := h.db.QueryRowContext(r.Context(),
		`SELECT username, is_admin, max_bitrate_kbps, transcode_format FROM users WHERE id = ?`,
		id.UserID).Scan(&username, &isAdmin, &maxBitrateKbps, &transcodeFormat)
	if errors.Is(err, sql.ErrNoRows) {
		// the retired server answers 40 when the user row vanished after auth (system.ts:47-52).
		Error(w, r, CodeUnauthorized, "Wrong username or password")
		return
	}
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	folders, err := h.musicFolderIDs(r, id)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	respond(w, r, userPayload{
		Envelope: okEnvelope(),
		User: &User{
			Username:          username,
			AdminRole:         isAdmin,
			CommentRole:       true,
			CoverArtRole:      true,
			DownloadRole:      true,
			Folder:            folders,
			JukeboxRole:       false,
			PlaylistRole:      true,
			PodcastRole:       false,
			ScrobblingEnabled: true,
			SettingsRole:      isAdmin,
			ShareRole:         false,
			StreamRole:        true,
			UploadRole:        isAdmin,
			MaxBitRate:        maxBitrateKbps,
			TranscodeFormat:   transcodeFormat,
		},
	})
}

// musicFolderIDs resolves the folder list for getUser: admins see every
// library, other users their user_libraries assignments (the P2 scope
// policy, library.GetScope). Always non-nil so JSON renders [].
func (h *Handler) musicFolderIDs(r *http.Request, id auth.Identity) ([]string, error) {
	scope, err := library.GetScope(r.Context(), h.db, id.UserID, id.IsAdmin)
	if err != nil {
		return nil, err
	}
	if !scope.All {
		if scope.IDs == nil {
			return []string{}, nil
		}
		return scope.IDs, nil
	}
	rows, err := h.db.QueryContext(r.Context(),
		`SELECT id FROM libraries ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []string{}
	for rows.Next() {
		var libraryID string
		if err := rows.Scan(&libraryID); err != nil {
			return nil, err
		}
		ids = append(ids, libraryID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return ids, nil
}
