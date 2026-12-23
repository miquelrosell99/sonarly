package opensubsonic

import (
	"strings"
	"testing"
)

// TestSubsonicReplayGainAlbumGainAttribute pins albumGain alongside trackGain
// on the /rest replayGain object (X4 shape preserved).
func TestSubsonicReplayGainAlbumGainAttribute(t *testing.T) {
	app := newTestApp(t)
	app.seedUser(t, testUserID, testUser, testPass, false)
	c := app.seedCatalog(t, "")
	app.exec(t, `UPDATE songs SET replay_gain = -6.0, replay_gain_album = -3.0 WHERE id = ?`, c.SAbbey1)

	env := getOK(t, app, "/rest/getSong.view", "&id="+c.SAbbey1)
	song := env["song"].(map[string]any)
	rg := song["replayGain"].(map[string]any)
	if rg["trackGain"] != -6.0 || rg["albumGain"] != -3.0 {
		t.Fatalf("replayGain = %v, want trackGain -6 and albumGain -3", rg)
	}

	xmlRec := app.get(t, authedURL("/rest/getSong.view", "&id="+c.SAbbey1+"&f=xml"), nil)
	body := xmlRec.Body.String()
	if !strings.Contains(body, `trackGain="-6"`) || !strings.Contains(body, `albumGain="-3"`) {
		t.Fatalf("XML replayGain attributes missing: %s", body)
	}
}
