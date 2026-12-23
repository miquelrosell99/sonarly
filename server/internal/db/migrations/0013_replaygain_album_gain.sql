-- Per-song ReplayGain album gain in dB (nullable REAL, NULL = tag absent).
-- Track gain already lives in songs.replay_gain (0001); album gain is parsed
-- from REPLAYGAIN_ALBUM_GAIN tags on scan and preserved on rescan merges when
-- a later tag read yields no album gain. Peak tags are intentionally not stored.
-- The schema_migrations ledger applies this file once per database.

ALTER TABLE songs ADD COLUMN replay_gain_album REAL;
