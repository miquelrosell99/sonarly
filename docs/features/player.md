# The player and Auto DJ

Playback, queue management, and queue refilling in the web player. Browser-level controls and layout of the player bar are described in [the web interface](web-interface.md); queue items can also be saved as [playlists](playlists.md), and recorded plays feed [listening statistics](statistics.md).

## The player

- **Queue.** Clicking a track in a playlist, album, or genre queues that whole context from the clicked track. The Now Playing view (player bar → expand, or the now-playing route) shows the queue with Queue / Lyrics tabs, and can shuffle, clear, save the queue as a playlist, or refill it with Auto DJ.
- **Gapless.** The next track (shuffle/repeat-aware) is preloaded on a hidden audio element in the last 30 seconds of the current track, so album transitions play seamlessly.
- **Shuffle and repeat.** Shuffle reorders the queue; repeat has off / all / one.
- **Media Session and keyboard.** The player registers with the browser Media Session API: OS media keys, headphone buttons, and lock-screen controls work (play, pause, previous/next track, seek, ±10 s). See [keyboard access](web-interface.md#keyboard-access) on the web interface page for keyboard behavior.
- **Scrobbling rules.** A play is recorded when you listen past 50% of the track or 4 minutes, whichever comes first (Subsonic convention). Listening time and play counts feed Statistics.
- **Sleep timer.** The player bar's sleep timer (5–60 minutes or end of track) pauses playback and notifies you when it fires.
- **Bookmarks and resume.** The API stores playback-position bookmarks (`/api/bookmarks`); the OpenSubsonic bookmark endpoints are not surfaced to Subsonic clients yet (`getBookmarks` returns an empty list). The web player currently starts tracks from the beginning.
- **Auto DJ.** From the queue panel (or the player-bar Auto DJ menu → "Tune Auto DJ…"), Auto DJ refills the queue before it runs out, with modes (Similar / Random / Smart) and settings: exclude recently played (24 h / 7 d / 30 d), prefer favorites, and a familiar↔adventurous dial. While it is on, upcoming suggestions render as an "Up next — Auto-DJ" section in the queue — each pick carries a server-computed reason ("More like {artist}", "Because you love {genre}", "Hidden gem — you haven't played this", …) and the section header can fetch a fresh batch (Refresh) or open the tuning panel. Generation is stateless: candidates score against the current song (falling back to the queue tail, then your most recently played track), batches stay diverse (no consecutive same-artist picks, one song per album per batch, eras spread where years exist), and a suggestion never duplicates a song already in the queue.

![Now Playing — artwork, transport, and the queue](../img/screenshots/dark/now-playing.jpg)

## Not there yet

- The web player currently starts tracks from the beginning — saved playback-position bookmarks are stored via `/api/bookmarks` but not resumed by web playback.
- OpenSubsonic `getBookmarks` returns an empty list, so bookmarks are not surfaced to Subsonic clients yet.
