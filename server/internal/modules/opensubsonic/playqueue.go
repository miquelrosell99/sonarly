package opensubsonic

import (
	"encoding/xml"
	"net/http"
	"strconv"

	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
)

// Play queue group (Q1): thin OpenSubsonic envelope over the ONE playback
// play-queue service (same data path and user_libraries scope policy as the
// native /api/me/play-queue endpoints).

type playQueueBody struct {
	Current   string `xml:"current,attr,omitempty" json:"current,omitempty"`
	Position  int    `xml:"position,attr" json:"position"`
	Changed   string `xml:"changed,attr,omitempty" json:"changed,omitempty"`
	ChangedBy string `xml:"changedBy,attr,omitempty" json:"changedBy,omitempty"`
	// Entry is always a non-nil slice so JSON emits "entry":[] when empty;
	// XML encoding omits empty slices per E7 (no <entry/> placeholders).
	Entry []Song `xml:"entry" json:"entry"`
}

type playQueuePayload struct {
	XMLName   xml.Name      `xml:"subsonic-response" json:"-"`
	Envelope
	PlayQueue playQueueBody `xml:"playQueue" json:"playQueue"`
}

// savePlayQueue implements savePlayQueue.view (Q1): repeatable `id` params
// in queue order, optional `current` song id and `position` integer ms >= 0
// (missing position -> 0; negative/non-integer -> enveloped 10, matching
// createBookmark's parsePosition rule). Pure last-writer-wins overwrite with
// server timestamp — Subsonic has no baseUpdatedAt parameter. Missing `id`
// params save an empty queue (client "clear play queue").
func (h *Handler) savePlayQueue(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := authIdentity(r)
	q := r.URL.Query()

	positionMs := 0
	if raw := firstParam(q, "position"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 0 {
			Error(w, r, CodeMissingParam, "Invalid position parameter")
			return
		}
		positionMs = n
	}
	var current *string
	if c := firstParam(q, "current"); c != "" {
		current = &c
	}
	if _, err := h.playback.SavePlayQueue(ctx, id, q["id"], current, positionMs, nil); err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	respond(w, r, emptyPayload{Envelope: okEnvelope()})
}

// getPlayQueue implements getPlayQueue.view (Q1): playQueue with current
// (omitted when queue empty — E7/omitempty), position (ms integer), changed
// (ISO-8601 with millis), changedBy (username), and `entry` full Song
// Children (P1 full-Child rule so Feishin never sees a reduced Song shape),
// re-sequenced over the scoped id list so order and duplicates repeat.
func (h *Handler) getPlayQueue(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id := authIdentity(r)

	snap, err := h.playback.GetPlayQueue(ctx, id)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	scope, err := library.GetScope(ctx, h.db, id.UserID, id.IsAdmin)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	songs, err := h.songsByIDs(ctx, id.UserID, snap.Queue.SongIDs, &scope)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	byID := make(map[string]Song, len(songs))
	for _, s := range songs {
		byID[s.ID] = s
	}
	entries := make([]Song, 0, len(snap.Queue.SongIDs))
	for _, songID := range snap.Queue.SongIDs {
		if s, ok := byID[songID]; ok {
			entries = append(entries, s)
		}
	}
	pq := playQueueBody{
		Position:  snap.Queue.PositionMs,
		ChangedBy: snap.ChangedBy,
		Entry:     entries,
	}
	if snap.Queue.CurrentSongID != nil {
		pq.Current = *snap.Queue.CurrentSongID
	}
	if snap.Queue.UpdatedAt != nil {
		pq.Changed = dbTimeToISO(*snap.Queue.UpdatedAt)
	}
	if pq.ChangedBy == "" {
		pq.ChangedBy = id.Username
	}
	respond(w, r, playQueuePayload{Envelope: okEnvelope(), PlayQueue: pq})
}
