package opensubsonic

import (
	"database/sql"
	"encoding/json"
	"encoding/xml"
	"math"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"github.com/miquelrosell99/sonarly/server/internal/modules/library"
)

// getLyricsBySongId (OpenSubsonic songLyrics extension, quirks doc R11):
// returns OpenSubsonic `lyricsList` with `structuredLyrics` tracks. Synced
// lyrics produce one `synced=true` track whose lines carry `start` in integer
// milliseconds (XML attribute, JSON number); unsynced plain lyrics produce one
// `synced=false` track whose lines omit `start`. `lyrics`/`synced_lyrics` are
// single unlanguaged columns, so `lang` is omitted on the wire and the optional
// `lang` query param is accepted and ignored. Language-agnostic empty result
// for an in-scope song is HTTP 200 with `structuredLyrics` = `[]` in JSON and
// an empty `<lyricsList>` element in XML (E7).

type lyricLine struct {
	Start *int   `xml:"start,attr,omitempty" json:"start,omitempty"`
	Value string `xml:",chardata" json:"value"`
}

type structuredLyricsTrack struct {
	Lang   string      `xml:"lang,attr,omitempty" json:"lang,omitempty"`
	Synced bool        `xml:"synced,attr" json:"synced"`
	Line   []lyricLine `xml:"line" json:"line"`
}

type lyricsListBody struct {
	StructuredLyrics []structuredLyricsTrack `xml:"structuredLyrics" json:"structuredLyrics"`
}

type lyricsListPayload struct {
	XMLName xml.Name `xml:"subsonic-response" json:"-"`
	Envelope
	LyricsList lyricsListBody `xml:"lyricsList" json:"lyricsList"`
}

// lrcTimeRe matches [mm:ss], [mm:ss.xx], [mm:ss.xxx], [m:ss] tags (dot or colon
// before fraction), matching the flexibility of web/src/lib/syncedLyrics.ts.
var lrcTimeRe = regexp.MustCompile(`\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]`)
var lrcMetaRe = regexp.MustCompile(`^\[[a-zA-Z]+:`)

func lrcTagMillis(minutes, seconds, fraction string) int64 {
	m, _ := strconv.ParseInt(minutes, 10, 64)
	s, _ := strconv.ParseInt(seconds, 10, 64)
	ms := m*60000 + s*1000
	switch len(fraction) {
	case 1:
		f, _ := strconv.ParseInt(fraction, 10, 64)
		ms += f * 100
	case 2:
		f, _ := strconv.ParseInt(fraction, 10, 64)
		ms += f * 10
	case 3:
		f, _ := strconv.ParseInt(fraction, 10, 64)
		ms += f
	}
	return ms
}

// parseSyncedLyricLines converts the stored synced_lyrics column (either the
// JSON-lines array [{time:<seconds>, text:"..."}] written by the scanner or LRC
// text written by the lyrics PUT) into ascending millisecond lyric lines.
// Unparseable input yields nil so the caller can fall back to plain lyrics.
func parseSyncedLyricLines(raw string) []lyricLine {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	if strings.HasPrefix(trimmed, "[") {
		var items []map[string]any
		if err := json.Unmarshal([]byte(trimmed), &items); err == nil && items != nil {
			lines := make([]lyricLine, 0, len(items))
			for _, item := range items {
				t, tok := item["time"].(float64)
				text, sok := item["text"].(string)
				if !tok || !sok || math.IsNaN(t) || math.IsInf(t, 0) {
					continue
				}
				ms := int(math.Round(t * 1000))
				if ms < 0 {
					ms = 0
				}
				start := ms
				lines = append(lines, lyricLine{Start: &start, Value: text})
			}
			sort.SliceStable(lines, func(i, j int) bool { return *lines[i].Start < *lines[j].Start })
			return lines
		}
	}

	var lines []lyricLine
	for _, rawLine := range strings.Split(trimmed, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || lrcMetaRe.MatchString(line) {
			continue
		}
		matches := lrcTimeRe.FindAllStringSubmatch(line, -1)
		if len(matches) == 0 {
			continue
		}
		text := strings.TrimSpace(lrcTimeRe.ReplaceAllString(line, ""))
		for _, m := range matches {
			ms := lrcTagMillis(m[1], m[2], m[3])
			start := int(ms)
			lines = append(lines, lyricLine{Start: &start, Value: text})
		}
	}
	sort.SliceStable(lines, func(i, j int) bool { return *lines[i].Start < *lines[j].Start })
	return lines
}

func plainLyricLines(raw string) []lyricLine {
	lines := []lyricLine{}
	for _, l := range strings.Split(raw, "\n") {
		l = strings.TrimSuffix(l, "\r")
		if strings.TrimSpace(l) == "" {
			continue
		}
		lines = append(lines, lyricLine{Value: l})
	}
	return lines
}

func (h *Handler) getLyricsBySongId(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, _ := auth.IdentityFrom(ctx)
	q := r.URL.Query()
	songID := q.Get("id")
	if songID == "" {
		Error(w, r, CodeMissingParam, "Missing id parameter")
		return
	}
	scope, err := library.GetScope(ctx, h.db, id.UserID, id.IsAdmin)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	inScope, err := library.IsActiveEntityInScope(ctx, h.db, scope, "song", songID)
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}
	if !inScope {
		Error(w, r, CodeForbidden, "Data not found")
		return
	}

	var plain, synced sql.NullString
	err = h.db.QueryRowContext(ctx,
		`SELECT lyrics, synced_lyrics FROM songs WHERE id = ?`, songID).Scan(&plain, &synced)
	if err == sql.ErrNoRows {
		Error(w, r, CodeForbidden, "Data not found")
		return
	}
	if err != nil {
		Error(w, r, CodeGeneric, "internal error")
		return
	}

	tracks := []structuredLyricsTrack{}
	if synced.Valid {
		if lines := parseSyncedLyricLines(synced.String); len(lines) > 0 {
			tracks = append(tracks, structuredLyricsTrack{Synced: true, Line: lines})
		}
	}
	if len(tracks) == 0 && plain.Valid {
		if lines := plainLyricLines(plain.String); len(lines) > 0 {
			tracks = append(tracks, structuredLyricsTrack{Synced: false, Line: lines})
		}
	}

	respond(w, r, lyricsListPayload{
		Envelope:   okEnvelope(),
		LyricsList: lyricsListBody{StructuredLyrics: tracks},
	})
}
