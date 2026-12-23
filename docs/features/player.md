# The player and Auto DJ

Playback, queue management, and queue refilling in the web player. Browser-level controls and layout of the player bar are described in [the web interface](web-interface.md); queue items can also be saved as [playlists](playlists.md), and recorded plays feed [listening statistics](statistics.md).

## The player

- **Queue.** Clicking a track in a playlist, album, or genre queues that whole context from the clicked track. The Now Playing view (player bar → expand, or the now-playing route) shows the queue with Queue / Lyrics tabs, and can shuffle, clear, save the queue as a playlist, or refill it with Auto DJ.
- **Preloading (cache warming, not true gapless).** In the last 30 seconds of the current track, the next track (shuffle/repeat-aware) is buffered on a hidden second audio element using a `preload=1` stream URL (no now-playing recording and no ffmpeg transcode on the server). When `ended` fires, the main audio element still sets the next track's `src` and reloads it, so a short transition gap can remain — true gapless handoff without a main-element `src` swap is not built yet. Web player stream URLs also carry a per-tab client id (`c`) for now-playing tracking and `transcodeFallback=0` so a failed transcode fails with 503 instead of silently downloading the original file.
- **Shuffle and repeat.** Shuffle reorders the queue; repeat has off / all / one.
- **Media Session and keyboard.** The player registers with the browser Media Session API: OS media keys, headphone buttons, and lock-screen controls work (play, pause, previous/next track, seek, ±10 s). See [keyboard access](web-interface.md#keyboard-access) on the web interface page for keyboard behavior.
- **Scrobbling rules.** A play is recorded when you listen past 50% of the track or 4 minutes, whichever comes first (Subsonic convention). Listening time and play counts feed Statistics.
- **Sleep timer.** The player bar's sleep timer (5–60 minutes or end of track) pauses playback and notifies you when it fires.
- **Bookmarks and resume.** The API stores playback-position bookmarks (`/api/bookmarks`), and Subsonic clients can read and write them via `/rest` `getBookmarks`, `createBookmark`, and `deleteBookmark`. The web player does not resume from them yet — it currently starts tracks from the beginning.
- **Auto DJ.** From the queue panel (or the player-bar Auto DJ menu → "Tune Auto DJ…"), Auto DJ refills the queue before it runs out, with modes (Similar / Random / Smart) and settings: exclude recently played (24 h / 7 d / 30 d), prefer favorites, and a familiar↔adventurous dial. While it is on, upcoming suggestions render as an "Up next — Auto-DJ" section in the queue — each pick carries a server-computed reason ("More like {artist}", "Because you love {genre}", "Hidden gem — you haven't played this", …) and the section header can fetch a fresh batch (Refresh) or open the tuning panel. Generation is stateless: candidates score against the current song (falling back to the queue tail, then your most recently played track), batches stay diverse (no consecutive same-artist picks, one song per album per batch, eras spread where years exist), and a suggestion never duplicates a song already in the queue.

![Now Playing — artwork, transport, and the queue](../img/screenshots/dark/now-playing.jpg)

## Not there yet

- The web player currently starts tracks from the beginning — saved playback-position bookmarks are stored via `/api/bookmarks` (and surfaced to Subsonic clients via `getBookmarks`) but not resumed by web playback.
- True gapless track handoff is not built: preloading only warms the browser cache on a hidden second element and the main element reloads `src` after `ended`.
