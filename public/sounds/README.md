# Bundled sound clips

These 10 MP3s are copied unmodified from [tuff-stuff/game-sounds](https://github.com/tuff-stuff/game-sounds) (`sounds/` directory). They are from Kenney.nl audio packs, released under **CC0 1.0** (public domain; credit is appreciated but not required).

The game applies a playback gain normalized for in-app loudness (not the library’s raw `volume` suggestion) so each clip peaks near −1.5 dBFS; the files themselves are not edited. The remaining five effects (`clash`, `hit`, `retreat`, `mine-clear`, `mine-hit`) are synthesized live in `src/ui/audio.ts`; every sampled effect also keeps its synthesized fallback there, with separate make-up gains so fallbacks stay just as audible.

| Game effect | Local file | Library source | Kenney original | In-app gain |
|---|---|---|---|---:|
| `select` | `ui/select_01.mp3` | `ui/select_01.mp3` | interface-sounds / `select_001.ogg` | 0.837 |
| `move` | `ui/drop_02.mp3` | `ui/drop_02.mp3` | interface-sounds / `drop_002.ogg` | 0.838 |
| `explosion` | `scifi/explosion_deep_01.mp3` | `scifi/explosion_deep_01.mp3` | sci-fi-sounds / `lowFrequency_explosion_000.ogg` | 0.838 |
| `block` | `impacts/metal_medium_01.mp3` | `impacts/metal_medium_01.mp3` | impact-sounds / `impactMetal_medium_000.ogg` | 0.846 |
| `capture` | `ui/confirm_04.mp3` | `ui/confirm_04.mp3` | interface-sounds / `confirmation_004.ogg` | 0.988 |
| `reveal` | `ui/glass_01.mp3` | `ui/glass_01.mp3` | interface-sounds / `glass_001.ogg` | 1.009 |
| `win` | `jingles/jingle_hit_11.mp3` | `jingles/jingle_hit_11.mp3` | music-jingles / `jingles_HIT10.ogg` | 1.440 |
| `lose` | `jingles/jingle_hit_10.mp3` | `jingles/jingle_hit_10.mp3` | music-jingles / `jingles_HIT09.ogg` | 1.423 |
| `click` | `ui/click_04.mp3` | `ui/click_04.mp3` | interface-sounds / `click_004.ogg` | 1.072 |
| `error` | `ui/error_07.mp3` | `ui/error_07.mp3` | interface-sounds / `error_007.ogg` | 0.867 |

License: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Source repository details and per-file measurements are in [sounds.json](https://github.com/tuff-stuff/game-sounds/blob/main/sounds.json); the repository’s license summary is in [LICENSE.md](https://github.com/tuff-stuff/game-sounds/blob/main/LICENSE.md).
