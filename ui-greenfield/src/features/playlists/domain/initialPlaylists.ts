import type { Playlist } from "./types";

const seed: ReadonlyArray<{ id: string; name: string; description: string; entries: ReadonlyArray<[string, number]> }> = [
  {
    "id": "late-night-drive",
    "name": "Late Night Drive",
    "description": "Electronic and nocturnal jazz for empty highways",
    "entries": [
      [
        "low-orbit",
        2
      ],
      [
        "neon-atlas",
        1
      ],
      [
        "velvet-circuit",
        2
      ],
      [
        "amber-hours",
        1
      ],
      [
        "neon-atlas",
        2
      ],
      [
        "cafe-at-midnight",
        1
      ]
    ]
  },
  {
    "id": "copper-essentials",
    "name": "Copper Essentials",
    "description": "Reference tracks that reveal a room's tone",
    "entries": [
      [
        "sal-de-mar",
        1
      ],
      [
        "puerto-sur",
        3
      ],
      [
        "orchard-ghosts",
        4
      ],
      [
        "nocturnes-for-rooms",
        1
      ],
      [
        "velvet-circuit",
        4
      ],
      [
        "four-rooms-live",
        2
      ]
    ]
  },
  {
    "id": "morning-focus",
    "name": "Morning Focus",
    "description": "Quiet instrumentals for the first hour of work",
    "entries": [
      [
        "fjord-light",
        1
      ],
      [
        "nocturnes-for-rooms",
        2
      ],
      [
        "winter-static",
        3
      ],
      [
        "fjord-light",
        2
      ],
      [
        "glass-sonatas",
        2
      ]
    ]
  },
  {
    "id": "slow-sunday",
    "name": "Slow Sunday",
    "description": "Warm soul, folk, and reeds with coffee",
    "entries": [
      [
        "la-marea",
        1
      ],
      [
        "summer-margin",
        1
      ],
      [
        "sunday-reeds",
        1
      ],
      [
        "orchard-ghosts",
        1
      ],
      [
        "la-marea",
        3
      ],
      [
        "sunday-reeds",
        5
      ]
    ]
  }
] as const;

export const initialPlaylists: Playlist[] = seed.map((pl, index) => ({
  id: pl.id,
  name: pl.name,
  description: pl.description,
  createdAt: `2026-10-${String(10 + index).padStart(2, '0')}`,
  entries: pl.entries.map(([albumId, trackNumber], i) => ({
    entryId: `${pl.id}-entry-${i + 1}`,
    trackId: `${albumId}-t${trackNumber}`,
  })),
}));
