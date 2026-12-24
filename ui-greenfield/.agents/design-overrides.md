# Design identity register — Sonarly UI Greenfield

Per `interface-design-library/identity/procedure.md`, this file records adoption
identity decisions. The identity decisions below are **decisions, not deviations**
(`procedure.md` §"The override-register contract", item 4).

**Active rule deviations from `interface-design-library` LAW: none (0).**

## Composition axes

- **Visual paradigm:** `minimal` (Minimal / Swiss) from `identity/paradigms.md` — whitespace, hairline discipline, receding chrome, restrained geometry and state-layer motion.
- **Application archetype:** Media Library — artwork-led browsing, collections, metadata, persistent playback. Shell is canonical App Shell A from `law/patterns.md` (solid sidebar on ground, 64px flat top bar, persistent bottom player bar on surface with top hairline), adapted per `law/spec.md` §7 window size classes to rail on medium (600–839dp) and bottom navigation bar + sheets on compact (<600dp).
- **Interaction paradigms:** Direct manipulation (queue/playlist reorder, immediate transport, context menus, optimistic updates with Undo) and Information architecture (`Ctrl/Cmd+K` command palette, search-first filtering, URL query state for filters/sort/tabs/pages).
- **Appearance default:** Auto (follow system until user chooses Light, Dark, or OLED), plus Monochrome/Green/Purple/Blue accents — independent of paradigm.

### Warm hue direction and Signal Archive palette
- **Rule**: `law/constitution.md` default 2 — monochrome surfaces on ONE deliberate hue direction chosen at adoption; neutral roles recorded in the register.
- **Decision**: Warm hue direction from the authoritative Signal Archive brand kit (`brand-identity/sonarly/sets/B/palette.json` + `kit/B/tokens/tokens.css`), mapped into the full Material You `surface-container` ladder: light ground `#eeece6` / surface `#ffffff` / ink `#231a11`; dark ground `#171513` / surface `#322920` / ink `#f4f3f1`; OLED pure-black `#000000` ground with warm `#150e07` surface steps. Accent changes never re-tint neutral surfaces.
- **Rationale**: Collector-grade warmth that lets album artwork carry color on a quiet stage without clinical pure-white or halation-inducing pure black in non-OLED modes.
- **Scope**: global
- **Ruled**: 2026-12-24, agent session (greenfield adoption per `identity/procedure.md`)
- **Review trigger**: Replacement of the Signal Archive brand kit by an explicit owner decision.

### Brand accent Echo Copper and curated five-swatch picker
- **Rule**: `law/constitution.md` default 4 — brand accent + Monochrome + 3 curated hues in the five-swatch picker; `identity/palettes.md` preset table.
- **Decision**: Brand default **Echo Copper** (`#9b541c` / `#ffffff` on-primary in light; `#db8342` / `#150e07` in dark and OLED). Picker holds exactly five labeled swatch circles: Echo Copper, Monochrome (ink/paper pair `#231a11`/`#eeece6` light, `#f4f3f1`/`#171513` dark), Green, Purple, and Blue (fleet curated pairs from `scripts/palettes.mjs` `ACCENTS`). Every on-primary/primary pair is machine-verified ≥4.5:1 in light, dark, and OLED by `scripts/build-brand.mjs`.
- **Rationale**: Echo Copper is Signal Archive's single brand signal ("one thin copper signal"); curated hues come from the fleet preset table rather than a free color wheel.
- **Scope**: global
- **Ruled**: 2026-12-24, agent session (greenfield adoption)
- **Review trigger**: Owner brand accent re-rule or new curated palette presets in the skill.

### Type stack Stack B (Bricolage Grotesque + IBM Plex Mono)
- **Rule**: `law/constitution.md` default 5 — UI chrome in a grotesque sans (Instrument Sans or Bricolage Grotesque); monospace only for data; `law/spec.md` §6 type scale is law.
- **Decision**: Stack B (`FONT_STACKS.b` in `scripts/idl/scripts/palettes.mjs`, `identity/palettes.md` media/creative stack): Bricolage Grotesque 400–700 for display and chrome, IBM Plex Mono with `tabular-nums` for durations, timecodes, track numbers, counters, and shortcut hints. Chrome sizes ride the `--font-size-*` tokens plus `spec.md` §6 headline sizes (`--font-size-headline-md` 28px / `--font-size-headline-lg` 32px in `src/styles/app-tokens.css`).
- **Rationale**: Characterful media/creative display face with disciplined tabular numerals for timecodes and catalogue metadata; serif content face unused because Sonarly has no long-form reading surface.
- **Scope**: global
- **Ruled**: 2026-12-24, agent session (greenfield adoption)
- **Review trigger**: Owner font licensing or brand typography change.

## Deliberate exclusions (LAW kept verbatim rather than customized)

To stay 100% on LAW with zero deviations, earlier explorations' media-specific treatments are intentionally **not** shipped here:
- No ambient artwork-tinted page background wash and no glass/blur surfaces (constitution default 6: zero gradients on surfaces, zero tinted overlays, zero glassmorphism).
- No cover hover scale and no hover shadow growth (constitution hover register; `law/patterns.md` card grid hover raises hairline to outline and keeps elevation at level 1).
- Card grid cover thumbs use `--radius-input` (12px) and titles `--font-size-sm` / metadata `--font-size-xs` per `law/patterns.md`; `Card` panels use `--radius-card` (20px).
- Inputs use the underline register (`spec.md` §8); search uses the borderless tinted-fill register with wrapper focus-ring relocation (`law/patterns.md` + `constitution.md`).
- Modals morph to bottom sheets at `<600px` (`law/constitution.md` rejected centered modals on mobile; `spec.md` §5 28px top-only `--radius-sheet`).
