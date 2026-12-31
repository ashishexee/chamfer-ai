# The BitChord Design Playbook

### A deep, domain-agnostic guide to the visual system, layouts, components and motion of BitChord — and how to translate it into any product.

> **Source of truth:** the BitChord Android/Desktop Compose app (`TeamBitChord/BitChord`), its shared UI module (`sharedUi`), and the measured Apple Music web tokens captured by its companion `BitChord-PC` project.
>
> This document is intentionally not just a music-app style guide. It is a **transferable design system**: what to take, why it looks the way it does, exact measurements, component anatomy, motion physics, page structures, and a repeatable method for applying the same design language to any domain — including CAD (Chamfer AI).

---

## Table of contents

1. [Design DNA at a glance](#1-design-dna-at-a-glance)
2. [Foundations](#2-foundations)
3. [Motion system](#3-motion-system)
4. [Component library](#4-component-library)
5. [Page-by-page breakdown](#5-page-by-page-breakdown)
6. [How to apply this system to any domain](#6-how-to-apply-this-system-to-any-domain)
7. [Implementation cookbook (Tailwind / CSS / React)](#7-implementation-cookbook-tailwind--css--react)
8. [Worked example — Chamfer AI](#8-worked-example--chamfer-ai)
9. [QA checklist](#9-qa-checklist)
10. [Source map](#10-source-map)

---

## 1. Design DNA at a glance

BitChord is an Apple Music–inspired Android / desktop app built with Jetpack Compose. Its design looks expensive because it is disciplined, not because it has many effects.

Ten rules explain almost every screen:

1. **Content carries the colour; chrome stays monochrome.**
   Artwork, covers, mesh gradients and illustrations provide ~95% of the colour. The interface itself is black, white and greys, with one accent red used sparingly. Never paint large chrome blocks in arbitrary bright colours.
2. **Typography does the hierarchy.**
   Most screens have no cards, no heavy borders and no coloured badges. Hierarchy comes from a small, strict type scale: 34/800 page title, 20/700 section title, 16/600 row title, 14/400 secondary, 12/600 label. Secondary text is a grey, not a box.
3. **Pure black canvas, quietly lifted surfaces.**
   Background is `#000000` (or `#1f1f1f` in the web build). Elevated content uses `#0D0D0F`, then `#1C1C1E`, then `#2C2C2E`. Hairlines are white at 10–15% alpha, drawn at 0.5–1px.
4. **Glass is for chrome, never for content.**
   The sidebar, top bar, floating navigation pill, mini-player and menus are frosted glass with a thin specular rim. Lists, rows, cards and settings groups are flat fills with no blur.
5. **Everything interactive is a pill or a circle.**
   Buttons, chips, search fields, segmented controls, switches, playback controls and the tab bar are fully rounded or squircle capsules. Cards and artworks use small radii (5–14px), never large bubbly radii.
6. **Sliding selection is physical.**
   The selected tab is a pill that travels on a damped spring, stretches while accelerating, squashes while braking, and settles without a cartoon bounce. Selection, hover, press and dismissal all have their own tuned motion — never one generic transition.
7. **One accent colour, used like punctuation.**
   `AccentRed #FA2D48` / key red appears on the active nav icon, destructive text, one primary action, and a small number of focus rings. If everything is accented, nothing is.
8. **Lists are the primary layout.**
   Settings, library, search and queue are all lists of quiet rows with leading glyphs, one or two lines of text, trailing values and chevrons. Cards are reserved for discoverable content (shelves), not chrome.
9. **Empty, loading and error states are designed, not afterthoughts.**
   Skeletons mirror the exact row/card metrics and shimmer linearly over 1.4s. Empty states are centred, calm, and use one icon + one line of secondary copy. Errors are inline, short and recoverable.
10. **Respect the user's nervous system.**
    Every spring/transition has a reduced-motion snap. Glass has an opaque fallback. Touch targets are 44–48dp even when the glyph is 20–24dp. Nothing flashes, bounces repeatedly, or moves while the user is reading.

### What “feels like BitChord” in one sentence

> A quiet, content-first Apple Music surface: large tight titles, hairline-separated rows, flat grey/black surfaces, translucent floating chrome, pill controls, one red accent, and springy selection that feels liquid rather than animated.

---

## 2. Foundations

### 2.1 Colour system

#### Core dark palette (Android Compose `Theme.kt`)

| Token | Hex | Role |
|---|---|---|
| `background` | `#000000` | app canvas, full-screen player base |
| `surface` | `#0D0D0F` | lowest elevated surface |
| `surfaceVariant` | `#1C1C1E` | cards, settings groups, search field, row wash |
| `onBackground` / `primary` | `#FFFFFF` | primary text, white pill fill |
| `onSurfaceVariant` | `#8E8E93` | secondary text, icon idle |
| `outline` | `#2C2C2E` | 0.5–1px hairlines, dividers |
| `onPrimary` | `#000000` | text/icons on white pills |

#### Core dark palette (BitChord-PC / Apple Music measured tokens)

| Token | Value | Role |
|---|---|---|
| `--pageBG` | `#1f1f1f` | page canvas (web build) |
| `--systemPrimary` | `#ffffffeb` | primary ink |
| `--systemSecondary` | `#ffffffa3` | secondary ink |
| `--systemTertiary` | `#ffffff66` | tertiary ink |
| `--systemQuaternary` | `#ffffff1a` | input fill, borders |
| `--systemQuinary` | `#ffffff0d` | quiet row/card fill |
| `--systemRed` | `#ff453a` | destructive/error |
| `--systemGreen` | `#30d158` (dark) / `#34c759` (light) | iOS switch, success |
| `--systemBlue` | `#0a84ff` | links/accents in system contexts |
| `--systemGray` | `#98989d` | secondary icons |
| `--systemGray2`…`Gray6` | `#636366`, `#48484a`, `#3a3a3c`, `#2c2c2e`, `#1c1c1e` | layered surfaces |
| `--labelDivider` | `#ffffff1a` | 0.5px hairline |
| `--glassMaterialBackground` | `#26262899` | sidebar / bars glass (dark) |
| `--glassMaterialInnerStroke` | `#ffffff` @ 25% | 0.5px specular rim |
| `--menuMaterialBackground` | `#28282c6e` | menu glass |
| `--systemStandardThinMaterialSover` | `#28282880` | small glass platters/arrows |
| `--systemStandardThickMaterialSover` | `#282828b3` | context menus |
| `--systemHeaderMaterialSover` | `#1e1e1ecc` | sticky header glass |
| `--navSidebarSelectedState` | `#ffffff0d` | selected sidebar row |
| `--tracklistHoverColor` | `#ffffff0f` | row hover |
| `--lockupHoverBGColor` | `#3333334d` | artwork hover scrim |
| `--modalScrimColor` | `#00000073` | dialogs / full-screen modals |
| `--searchBarBorderColor` | `#ffffff26` | search field rim |
| `--segmentedControlBG` | `#7676803d` | segmented track |
| `--segmentedControlSelectedBG` | `#636366` | selected segment |
| `--button-pill-background-color` | `#ffffff` | primary Play pill |
| `--button-pill-color` | `#000000` | ink on primary pill |

#### Accent rules

- Android `AccentRed = #FA2D48`; BitChord-PC `keyColor = #fa586a` (or `#fa233b` for filled red buttons/banner) and `selectionColor = #c11b2e`.
- **Where accent is allowed:**
  - Active/selected navigation icon (sidebar/tab bar) — one icon, not the whole row.
  - Filled red CTA / Sign In pill / announcement banner.
  - Destructive menu item (`#ff3b30` / `#ff453a`).
  - Focus ring (`rgba(key, .6)`), small check/selection indicators.
  - Tiny chart/stat highlight.
- **Where accent is forbidden:** body copy, large surfaces, multicoloured icon tiles (unless brand logos), gradient text, neon glows, drop shadows, more than ~5% of pixels.
- **Status colour is separate from brand accent:**
  - Success/switch ON: `#30D158` (green).
  - Error/invalid: `#FF453A`.
  - Warning: `#FFD60A` / amber-yellow.
  - Neutral warning/review: white at 60% with a small yellow dot.
- **Domain colour strategy:** in any app, get colour from the *content* (artwork, product photos, visualisations, user media) and derive a muted accent/wash from it. Keep chrome monochrome. See §2.6.

#### Light theme (BitChord-PC tokens)

| Token | Light |
|---|---|
| `--pageBG` | `#ffffff` |
| primary / secondary / tertiary | `#000000e0` / `#0000008f` / `#0000007a` |
| quaternary / quinary | `#0000001a` / `#0000000d` |
| glass material | `#f5f5f78c` |
| menu material | `#ffffffad` |
| header material | `#ffffffcc` |
| divider | `#00000026` |
| key color | `#d60017` |
| system gray 1–6 | `#8e8e93`, `#aeaeb2`, `#c7c7cc`, `#d1d1d6`, `#e5e5ea`, `#f2f2f7` |
| segmented track / selected | `#7676801f` / `#ffffff` |

Design dark and light **separately**: don't invert. Light mode increases rim visibility (black rims at 6–10% alpha) and uses white fills for selected pills where dark uses `#636366`.

### 2.2 Typography

#### Font

- Android: **SF Pro Display** (bundled OTF cuts). Crucially, BitChord registers the family **one weight lighter** than the name suggests so Apple Music's lighter feel is preserved:
  - W400 → Regular, W500 → Regular, W600 → Medium, W700 → Semibold, W800 → Bold.
  - In CSS terms: headings that look "bold" are usually weight **600–700**, not 800.
- Web/PC: **DM Sans** from Google Fonts (device-independent), with the same measured scale.
- Fallback stack: `-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'DM Sans', system-ui, sans-serif`.
- Letter spacing is **normal** in the Apple-measured web scale; SF Pro display cuts in Android use subtle tracking at small sizes.

#### Type scale (Android defaults + Apple measurement)

| Role | Size / line | Weight (Compose → look) | Tracking | Typical use |
|---|---|---|---|---|
| `displayLarge` | 34 / 40 | W800 → Bold(700) | −0.5sp | page titles, "Home", "Settings" |
| `headlineLarge` | 30 / 36 | W800 | −0.4sp | hero titles |
| `headlineMedium` | 22 / 28 | W700 → Semibold(600) | −0.25sp | album titles, banner titles |
| `titleLarge` | 20 / 26 | W700 | −0.2sp | Home section headers, top result title |
| `titleMedium` | 16 / 22 | W600 → Medium(500) | +0.05sp | row/card titles, primary pill labels |
| `bodyLarge` | 16 / 22 | W400 | +0.2sp | search input, primary body |
| `bodyMedium` | 14 / 20 | W400 | +0.3sp | secondary/metadata lines |
| `labelMedium` | 12 / 15 | W600 → Medium(500) | +0.25sp | segmented labels, durations, small chips |
| `labelSmall` | 11 / 14 | W600 | +0.3sp | badges, tab labels (tabs override 10/0.5) |
| `labelLarge` | 15 / 20 | W600 | 0 | filter chips, Play pill |

Web measured scale (BitChord-PC `tokens.css`):

| Token | CSS `font` |
|---|---|
| header emphasized | `700 34px/40px` |
| large title / emphasized | `400 26px/32px` / `700 26px/32px` |
| title-1 emphasized | `700 22px/26px` |
| title-2 / emphasized | `400 17px/22px` / `700 17px/22px` |
| title-3 / emphasized | `400 15px/20px` / `600 15px/20px` |
| body / emphasized | `400 13px/16px` / `600 13px/16px` |
| body-tall | `400 13px/18px` |
| headline | `700 13px/16px` |
| body-reduced | `400 14px/20px` |
| callout / medium / emphasized | `400 12px/15px` / `500 12px/15px` / `600 12px/15px` |
| subhead emphasized | `600 11px/14px` |
| caption-2 | `500 10px/13px` |
| footnote | `400 11px/14px` |

#### Typography rules

- **One page title per screen** at 34/40 bold, left-aligned at the page gutter or centered in album headers.
- **Section headers** are 20/26 or 17/22 bold; never uppercase micro-labels for primary section titles in content.
- **Uppercase micro-labels** (11/600, letter-spacing 0.12em) are reserved for **settings groups / eyebrow metadata**, not every label.
- **Truncation:** list titles truncate to one line with ellipsis; mini-player/now-playing titles use a 36dp right-edge fade mask rather than "…".
- **Numerals:** tabular (`font-variant-numeric: tabular-nums`) for durations, counters, timestamps, prices and steppers.
- **Contrast:** primary `#ffffffeb`; secondary `#ffffffa3`; tertiary `#ffffff66`; never use secondary grey for long body copy on busy artwork.
- **Line length:** body copy capped around 440–560px; web page body max 640px for settings; player column max 560px.

### 2.3 Spacing & layout

Base unit: **4dp/px**.

| Token | Value | Notes |
|---|---|---|
| page gutter | **16dp** (phone); **25–40px** (web ≥1000px) | every page section starts here |
| bar gutter | 16dp (19dp for floating tab bar) | floating bars align with content edge |
| floating bar max width | **440dp** | phone-width bars stay centered on tablets |
| top bar content height | **52dp** + safe-area, + **12dp** gap | content starts below |
| floating control size | **44dp** | back/search/account pills |
| content start below top bar | safe + **64dp** | 52 + 12 |
| artist/album artwork gutter | 24dp | centred title |
| player content max | **560dp**, gutter **30dp** | 20dp title gap, 60dp header |
| player pill | **668×56**, bottom **20dp**, radius full | floating glass player |
| settings group inset | **16dp**; title/padding left 20dp | group radius 14 |
| settings row | min-height **52dp**, padding 16×12 | icon 22, gap 14, text inset 52 |
| row divider inset | **52dp** (settings), **56dp** (numbered track), **84dp** (art row) | 0.5px |
| shelf card | **150dp** square, radius 12 | horizontal gap 14 (Home) / 12 (Library) |
| home shelf bottom padding | **26dp** | between shelves |
| track row | 52dp art, gap 14, `16/4` padding | active row accent 14% |
| chips/filter pills | height **34dp**, radius full, padding 16 | gap 8, row bottom 14 |
| search field | height **46dp** (standalone) / **38px** (web), radius 11 | fill surfaceVariant; no border Android |
| segmented control | padding 4, label padding 18×9 | track alpha 24% dark |
| section spacing | 26dp between settings groups; ~300dp tall Home shelf block | airy, not cramped |
| page bottom clearance | 140dp / 210dp when bars are present | keep content above floating chrome |

#### Layout archetypes

- **List screen** (Settings, Library, Search): 16dp gutters → flat rows/groups with hairline dividers; no card border around the list unless settings groups need grouping.
- **Shelf screen** (Home, Explore, Library): horizontal scrolling grid of 150dp cards with 14–20dp gaps; section header + shelf repeated every ~300dp.
- **Detail header** (Album/Playlist/Artist): artwork hero (76% width, max 50% viewport height, radius 12, close shadow), centered titles, capsule action row; then divider-less track list.
- **Player** (Now Playing): full-window backdrop, centred column max 560, large artwork square, huge transport pills/circles, lyrics panel.
- **Settings**: 34px title, optional 38px search field, uppercase group headers, 14px rounded groups of 52px rows, footers.

### 2.4 Shape, radius & glass

| Element | Radius |
|---|---|
| artwork small row | 5–8dp |
| artwork medium / cards | 7–12dp |
| artwork large / album sleeve | 10–12dp |
| settings group / dialog / alert | **14dp** |
| sheet drawer top corners | 26dp |
| iOS menu panel | 16–30dp (continuous/squircle) |
| buttons/chips/search/segmented/tab pill | **9999px** (full pill) |
| circular controls | 50% |
| skeleton blocks / lines | 6dp / 4dp |

**Glass recipe (floating chrome):**

```css
.glass-pill {
  background: rgba(38, 38, 40, 0.60);           /* #26262899 dark */
  backdrop-filter: saturate(2.2) blur(16px);
  -webkit-backdrop-filter: saturate(2.2) blur(16px);
  box-shadow:
    0 10px 40px rgba(0, 0, 0, 0.20),
    inset 0 0 0 0.5px rgba(255, 255, 255, 0.25);
  border-radius: 9999px;
}
```

- Thin material for small platters/arrows: `#28282880` + blur(60px) saturate(180%).
- Header material for sticky bars: `#1e1e1ecc`.
- Menu material: `#28282c6e` + blur(32px) saturate(2.2), 0.5px rim, shadow `0 12px 40px rgba(0,0,0,.35)`.
- Liquid glass control: tint `#ffffff0f`, subtle top-to-bottom white gradient, inner specular highlight (0.5px white 45% top, black 5% bottom), blur(4px) saturate(170%) brightness(1.04).
- Always provide a solid fallback under `prefers-reduced-transparency` / no backdrop-filter.
- **Never** blur content lists/cards; only chrome overlays sit above content.

**Elevation:** content cards/groups use no heavy shadows (0–4px ambient at ~18–20% black). Shadows belong to dialogs/sheets/menus/floating bars and album sleeves (`0 10px 20px rgba(0,0,0,.3)`). Use light, not drop-shadow filters, for depth.

### 2.5 Iconography

- One consistent round-cap, round-join, ~2–2.2px stroke icon family (SF Symbols on Android, Lucide on web). Sizes:
  - settings row glyph 22dp; menu row glyph 21dp; row overflow 20dp; chevrons 16–20dp (14dp in compact strips).
  - tab bar glyphs 28dp; transport play 74dp target / skip 53dp; bottom player actions 26dp.
- State pairs swap outline → filled (play/pause, star, bookmark). Active nav icon takes key colour; all others are secondary grey/white.
- Leading icon slot constants: settings 22dp glyph + 14dp gap; menu 28dp icon column + 10dp gap; sidebar 24dp glyph + 6–10dp gap.
- Avoid emoji in chrome; avoid multicoloured icons unless they are real brand marks (YouTube, Spotify, Discord etc.) or content thumbnails.

### 2.6 Content-driven colour & adaptive palettes

BitChord's chrome is monochrome because its content (album art) supplies colour. Generalise this to any app:

1. **Extract one dominant colour + one accent from the primary content** (image, 3D model, map, document cover, product photo).
2. Clamp it into a usable palette in HSL rather than using raw pixels:
   - Dark background: hue = dominant hue, saturation clamped ~0.20–0.62, lightness **~0.13**.
   - Elevated: lightness **~0.22**.
   - Accent: saturation 0.55–1.0, lightness 0.62–0.78.
   - Secondary text: same hue at lightness ~0.80.
   - Divider: white 12%.
   - Light theme: background lightness ~0.91, elevated ~0.83, accent lightness 0.30–0.44, secondary text ~0.34, divider black 10%.
3. Fade palette changes over **260ms**; decode/resize input at ~128px before sampling for performance.
4. For monochrome content, keep saturation near zero — do not force a hue.
5. Layer a subtle **mesh gradient** behind hero/player surfaces: 3–5 radial blobs in palette colours, heavy blur (64dp), slow drift (~8s, linear), crossfade between palettes (~1.4s). Pause drift while reading/scrolling/overlays.
6. For cards/lockups: use the content's own dominant colour as the placeholder background (`--artwork-bg-color`) so loading feels continuous; overlay a `#3333334d` scrim on hover.
7. Artwork/video edges get a **0.5px white inner stroke** (25% alpha dark, 10% light) so bright media doesn't bleed into the page.

---

## 3. Motion system

BitChord's motion is the difference between “a nice dark UI” and “an Apple app”. It is not decorative: every animation explains state, continuity or physicality.

### 3.1 Motion principles

1. **Continuity over replacement.** When a selection changes, the indicator *travels* there; it does not fade out and fade in. Menus grow out of the button that opened them. Sheets slide from the edge they belong to.
2. **One primary motion per interaction.** A tap moves the selection pill and scales the icon slightly — nothing else bounces. A sheet drag moves the sheet and dims scrim proportionally.
3. **Springs for things you touch; tweens for things that appear.** Selection, switches, drag-settle and press use springs. Fades, modal zoom, sheet slides and scrims use short eased tweens.
4. **Short and decelerating.** Most UI tweens are 150–300ms with fast-out/slow-in or `cubic-bezier(0.215, 0.61, 0.355, 1)`. Nothing interactive takes > 500ms.
5. **Momentum & deformation.** The nav pill stretches along travel and squashes under acceleration; the iOS switch thumb stretches toward its destination while pressed; buttons scale down 2–3% on press.
6. **No endless ambient loops except content.** Artwork mesh drifts, lyrics bloom, shimmer sweeps — all slow, low-contrast and disabled under reduce-motion.
7. **Reduce motion snaps.** `PlayerSettings.reduceAnimation` (and OS reduce motion) snaps every spring to its target and removes ambient loops. Sheet/dialog transitions become instant or fade-only.
8. **Haptic punctuation** (Android): selection tick on segmented/nav change, light tick on switch flip, subtle on play/pause; never on scroll.

### 3.2 Motion tokens (measured from Compose code)

#### Durations

| Duration | Typical use |
|---|---|
| 100–150ms | menu out (130ms), hover/press wash, opacity fades, tooltip |
| 180–220ms | tab icon tint (200ms), sheet exit (180ms), menu open (120–200ms), row state changes |
| 220–260ms | sheet enter (260ms), accordion/list expansion, pill catch, scroll-to-top |
| 300–320ms | panel transitions (0.3s), full-screen enter/exit, crossfades |
| 360–420ms | player deck/artwork square↔full transitions, lyrics settle, toast |
| 500ms | artwork press shrink (0.88/0.94), nav pill travel (spring, ~0.5s) |
| 600ms | full-screen controls settle |
| 1400ms | skeleton shimmer sweep (linear, infinite) |
| 1500–3000ms | quality-badge sheen, lyric word sweep (driven by line duration) |
| 8s+ | mesh gradient drift (linear, slow) |

#### Easing curves

- **Standard panel / enter**: `cubic-bezier(0.215, 0.61, 0.355, 1)` (Compose `FastOutSlowIn` equivalent).
- **Decelerate**: `cubic-bezier(0.0, 0.0, 0.2, 1)` (`LinearOutSlowIn`).
- **Menu/overlay**: `cubic-bezier(0.23, 1, 0.32, 1)` for short slide/glide; 130ms `ease-in` for close.
- **CSS linear() spring approximations** captured from BitChord-PC tokens:
  - `--spring-soft` (gentle settle, ~60 keyframes), `--spring-hero` (under-damped overshoot), `--spring-envelope` (fade/opacity), `--spring-close`.

#### Springs

| Interaction | Damping ratio | Stiffness | Notes |
|---|---|---|---|
| Floating nav selection pill **travel** | **0.72** | **320** | settles in ~2 soft passes, no repeated bounce |
| Segmented control pill slide | **0.8** | medium-low | calmer than nav |
| iOS switch thumb | **0.78** | **700** | fast, decisive |
| iOS switch press stretch | **0.7** | **900** | 1.18× on press, origin at departure edge |
| Sign-in/action button press | — | **900** | scale to 0.98, quick |
| Sheet drag settle | 0.78 | medium-low | settle to nearest detent/anchor |
| Tab bar icon scale | 0.72 | 320 | active icon scale 1.08 |

### 3.3 Chrome, navigation & fluid selection

#### Floating bottom tab bar / glass nav (signature motion)

Anatomy (Android `FloatingBottomBar` / `GlassNavBar`):

- Floating capsule: horizontal margin **19dp**, lifted **6dp** above gesture inset (floor **15dp**), max width **440dp**, inner inset **4dp**.
- Tab column: icon **28dp**, gap **1dp**, label **10sp / 500 / +0.5sp**, vertical padding **6.5dp**; bar height ≈ **62dp**.
- Bar material: dark frost `#1C1C1E` ≈ 38–60% + blur; specular rim **1dp** gradient white 42% → 14%; flat fallback 72%.
- Selected tab: icon scales to **1.08**, tint animates (200ms), and a sliding capsule indicator sits behind it at primary 14% alpha (or liquid glass lens in iOS 26 mode).

**Liquid selection physics** (`GlassPillMotion`):

1. On tap the pill **lifts** past the bar (height +9dp) on two under-damped springs (X and Y separately) so it overshoots and rebounds.
2. Travel is its own spring (damping 0.72 / stiffness 320).
3. While travelling it samples position each frame and differentiates twice: it **stretches wide/flat on launch** (STRETCH 0.16 = up to +16% width) and **squashes narrow/tall while braking** (SQUASH 0.5), undeformed at constant speed. Direction stays one sense for the whole trip.
4. At ~70–80% of travel (`HANDOVER_START`) the lift releases and the pill **deflates where it stands**, dipping slightly under rest size and settling.
5. Material/glass is a third faster spring; it sheds glass presence near landing and flips to a flat fill seamlessly.
6. Drag: finger picks up the pill where it stands; drag moves it under the finger with raw acceleration deformation; release snaps to nearest tab and plays the same landing.
7. Re-tapping the active tab **scrolls the current page to top** (no pill motion).
8. `reduceMotion` snaps to destination immediately, no lift/stretch.

**How to translate to web / any app:**

- Persistent selection indicator: a single absolutely positioned pill behind nav items; measure `offsetTop/offsetHeight` of the active row and animate `transform: translateY()` + `height` with `transition: top/height 0.5s var(--spring-soft)` or Framer `layoutId`.
- For a bottom tab bar, use a horizontal pill with `translateX` and width transitions; add slight horizontal stretch `scaleX(1.06)` mid-travel via CSS keyframes/animation or spring.
- Active icon: `transform: scale(1.08)` with 200ms color tween; idle icons secondary grey.
- Hover (desktop): a separate gliding hover pill follows the pointer over rows (translucent white 6%), 220–260ms decel curve; it fades out on pointer leave while the active pill stays.
- On narrow/mobile, collapse sidebars to a drawer; top bar becomes 52dp glass with menu button + centred wordmark + account button.

#### Sidebar (desktop/tablet)

- Navigation rows: 36dp height, 8–11px radius, 4px margin bottom, 14/20 text, 24px glyphs; selected row uses white/5 fill and **key-coloured icon**, label stays primary.
- Section headers: 12/15 semibold secondary, normal case, padding 4px 8px; generous 16px top margin.
- Width animation: 300ms `cubic-bezier(0.215,0.61,0.355,1)`; labels fade in after 120–150ms on expand, disappear immediately on collapse.
- Hover rows use subtle white/5 wash; drag/hover selection pill glides; no blue focus rings.

#### Top bar (frosted)

- Content height 52dp + safe area; transparent over content; on scroll it becomes frosted glass + 0.5px bottom hairline at ~60% alpha.
- Large in-list title owns the top at rest; when content scrolls, small centred title fades in (~220ms), large title fades out.
- Back control: 44dp circular glass at gutter 16. Right: optional 44dp search accessory pill + 44dp actions pill (28px avatar). Actions that overflow become a glass menu.
- Top fade blur: height = top bar + 16dp; bottom fade scrim 180dp (254dp with mini player) from transparent → canvas.
- Pull-to-refresh puck: 40dp, drops below bar, rotates with drag progress.

#### Sheets & drawers

- Full-height pickers: square full-screen surface, no drag handle, status-bar padding, 52dp header with close/title/confirm, 0.5px bottom divider; section headings uppercase 12/600 at 22/16/22/4; action rows 22px vertical padding.
- Bottom drawer/sheet: top corners **26dp**; enter slide **260ms** FastOutSlowIn, exit **180ms**; drag-to-dismiss with scrim alpha tied to offset; no spring bounce at detent.
- Back/scrim tap dismisses; Escape/back closes.

#### Player chrome

- Floating glass player pill: 668×56, full radius, bottom 20px, frosted material + inner 0.5px rim. Centres in content area; shifts/re-centres when side panel opens (0.3s panel easing).
- Full-screen player: artwork card expands from mini/player into full-screen with scale + slide (~420–600ms soft spring), underlying page scales to 0.92 and dims to 55% over ~480ms; closing runs reverse; controls fade/slide with staggered delays (`0.62s` spring for controls, `0.64s` for lyric column, `0.54s` for corner buttons).
- Now Playing controls: Play/pause glyph 74dp in 92dp touch target, skips 53×0.85 vertical squash, 60dp press circle; artwork shrink on press 0.88 (drag 0.94), 500ms ease; scrubber 7px-thick active bar with white thumb/marker; timestamps 12/600 white 55%.
- Artwork mesh backdrop: 4 radial blobs from palette, blur 64dp, drift 8s linear, colour crossfade 1400ms; pauses during scroll/overlays.
- Quality badge upgrading wave/glow: 1.5s loop, resolves into sealed badge; toast/notice flat #282828 radius 5 or glass radius 16 with 4px shadow.

### 3.4 Component motion recipes

| Component | Motion |
|---|---|
| **Primary pill / circle button** | Press scale 0.97–0.98 on spring stiffness 900; hover opacity 90% or bg white/10; release springs back. Disabled opacity 40%. |
| **Ghost / icon button** | Hover subtle white/5–8% wash; press scale 0.94–0.96; color transition 150ms. |
| **Icon-only nav/action** | Color 150–200ms; active icon scales 1.08; overflow chevron rotates 180° in 200ms. |
| **Chips / filters** | Selected swaps fill/label (solid ink ↔ 10% ink) over 150–200ms; press scale 0.97; no shadow. |
| **Segmented control** | Selected pill slides spring (damping .8, medium-low); labels swap white/black with 150ms; overflow scrolls with 28dp edge fades. |
| **Switch** | Thumb translation spring damping .78 stiffness 700; press stretches thumb 1.18× from leaving edge with spring .7/900; track color 200ms; haptic on flip. |
| **Slider** | Thumb scales up on drag/hover (~1.1); fill updates continuously; touch target ≥44dp even when track is 2–4px. |
| **Checkbox / radio** | Check mark draws or pops in 200–300ms (`pop-in` scale .95→1, opacity); selected row washes 150ms; no ripple. |
| **Menu (iOS style)** | Panel anchored to trigger; open morph from trigger bounds using spring (no bounce, ~0.5s), close 0.3s spring-close then fade; first item focused; scrim behind; quick actions strip 66dp high with 16dp-radius tiles; row hover white/10 wash. |
| **Dialog / alert** | Scrim fades in 150ms; card zooms from 0.97 + fades 200ms ease-out; alert card 270dp/14px radius; action rows 44dp with 9% press wash; destructive red; separator 0.5px. |
| **Toast / notice** | Enter fade+zoom 180–200ms; centered near bottom above player; auto-dismiss; glass or flat charcoal. |
| **Skeleton** | Base `surfaceVariant`, highlight = onSurfaceVariant at 16% composited over base; 50%-wide gradient band sweeps fully across in **1400ms linear**, then rests; row metrics mirror content exactly. |
| **Card / lockup hover** | Artwork scrim `#3333334d` fades 100ms; play platter (30×30 glass) fades in bottom-left, more menu top-right; card content unchanged; don't translate the card. |
| **Play/pause** | Glyph morphs play→pause with spring; glyph scale 0.88 on press, 0.94 while dragging scrub; 500ms ease back. |
| **Accordion / inspector section** | Height + opacity 240–260ms `cubic-bezier(.22,1,.36,1)` with overflow hidden; chevron rotates 90° 200ms; active row wash crossfades. |
| **Page transition** | Enter fade + scale 1.02→1, 300ms ease-out; no slide for top-level tabs. Sub-pages slide horizontally 300ms panel ease. |
| **Sidebar / panel collapse** | Width/flex transition 300ms panel ease; labels crossfade (out immediate, in delayed 120–150ms); panel button icon spins while animating (~360ms). |
| **Loading skeleton → content** | Crossfade 180–220ms or content fade-up 6px; avoid layout shift by matching skeleton dimensions exactly. |

### 3.5 Interaction details worth copying

- **Touch targets**: 44–48dp minimum for row actions, back buttons, alert actions, transport controls; visual glyphs can be 20–26dp. Row overflow "⋯" can be 28–36dp visual but needs 44dp hit area.
- **Focus**: on web, use a 2px key-colour/65% outline offset 2px on `:focus-visible` only; do not show rings on mouse press. Android suppresses ripple in favour of subtle press wash/scale.
- **Scroll**: hide scrollbars (or keep thin 6px low-contrast overlay); sections use `scroll-snap-type: x mandatory` for shelves; smooth anchor scroll to top on active tab retap.
- **No layout jitter**: reserve trailing icon/menu column width even when hidden on hover (opacity/visibility, not display).
- **No attention-seeking loops**: only skeleton shimmer, slow mesh drift and live status shimmer animate continuously.
- **Reduced motion**: snap springs, disable shimmer/ambient loops, keep opacity fades under 100ms.
- **Reduced transparency**: replace glass fills with solid surfaces and add a hairline border.
- **Performance**: prefer `transform`/`opacity`; avoid animating blur/layout on long lists; use offscreen-layer `graphicsLayer` for artwork press; cap blur radius/sampling; pause mesh/lyrics animations off-screen.

---

## 4. Component library

### 4.1 Settings group

```
Section header: UPPERCASE · 11/600 · letter-spacing ~0.12em · secondary (80% opacity)
  inset left: group inset + 4dp (≈20dp) · top 26dp · bottom 8dp

Group card: radius 14dp · flat surfaceVariant / #1C1C1E or white/5 · no shadow · horizontal inset 16dp

Row: min-height 52dp · padding 16dp × 12dp · leading icon 22–24dp · gap 12–14dp
     title 16/22 (Android) or 15/20 (web) · subtitle 14/20 or 12/15 secondary
     trailing value 16/20 secondary + 4dp gap + 16dp chevron at 70% secondary
Disabled row: alpha 0.45

Divider: 0.5–1px · starts at text column (16+22+14 = 52dp) · outline/white 10%

Footer: 12–14dp regular secondary · 20dp inset · 8dp above
```

- On Android, settings row icons are **monochrome 22dp glyphs**, not coloured tiles; on BitChord-PC/Web (Apple Music account settings), rows may use **24dp rounded-[6px] brand icon tiles** with white 15px glyphs (YouTube red, Spotify green, Discord blurple, extension grey, etc.). Choose one convention per product; never mix randomly.
- Inline actions (desktop/web) use a compact grey pill: `rounded-full bg-white/[0.10] px-2.5 py-1 text-[12px] font-semibold` (hover white/16).
- Sub-rows attached to a parent row: no icon, no divider above, tighter top padding, bottom 10dp; standalone sub-rows get top 10dp + divider.
- Choice pages: same card, every option min 52dp, trailing check 20dp in key colour; destructive option centered red.
- Settings search: 38px pill field above first group on web; 46dp field Android.

### 4.2 iOS switch

- Track **64×28dp** (web/compact **38×22px**), radius full.
- Thumb **40×24dp** (web 18px), 2dp padding, white, tiny shadow.
- ON: `#30D158` dark / `#34C759` light. OFF: `#8E8E93` at 36% dark / 22% light.
- Thumb translation spring **0.78 / 700**; press stretch **1.18×** spring **0.7 / 900**, origin at leaving edge.
- 48dp minimum touch target (invisible padding). Haptic tick on value change, not on tap.

### 4.3 Buttons & controls

| Control | Recipe |
|---|---|
| **Primary pill** (Play/Generate) | height **36dp** standard, **48–50dp** large; full radius; white fill black ink; padding 12–24dp; icon 18 + gap 8; 15/20 semibold; press scale 0.98 spring 900; disabled 40% |
| **Red CTA / Sign In pill** | height **32dp**, full radius, `#FA233B` background, white 13/16 semibold, padding 16; hover 90% |
| **Secondary pill** | height 32–50dp, fill white 7–10%, 0.75–1px white/10 rim, white ink; hover white/16 |
| **Glass circle** | **36–50dp**, fill white 5–7%, 0.75–1dp white/10 edge, glyph ≈44% diameter; dark press wash |
| **Ghost / text pill** | no fill, secondary ink, hover white/6 + primary ink; height 28–32dp |
| **Icon button** | 36–44dp circular hit target, 20–24dp glyph, no visible fill until hover |
| **Chip / filter pill** | height **34dp**, full radius, padding 16, 14–15/600-ish; unselected = ink 10% fill + primary ink; selected = solid white + black (dark) / black + white (light); gap 8; no “All” chip |
| **Segmented control** | full-width capsule track (padding 4dp, `#767680` 24% dark), selected pill `#636366` dark / white light; label 12/500–600; padding 18×9; springs between; edge fade 28dp when scrolling |
| **Search field** | standalone 46dp Android / 38px web, radius 11px or full pill; fill surfaceVariant (Android) or page bg + white/15 border (web); magnifier 15–20px secondary; clear button 28dp; 13–16px input; focus brightens rim/key ring |
| **Text field** | height 36–38px web; radius 8–10px; fill white/7–10%; no heavy border; subtle inset shadow; placeholder 40% secondary; focus ring key/60 |
| **Slider** | track 2–4px white/10 idle, white/key active; thumb 10–16px; row label 13/400–500; mono tabular value; touch target 44dp |
| **Select / dropdown** | pill/rounded 8px; height 32–38px; fill white/7–10%; trailing chevron 14px; options in dark #262628; menu animations inherit |
| **Badge / status** | uppercase 11/600 or 10/600; pill or 5px radius; fill ink 10–16%; semantic color only when status matters (green valid, red error, yellow warning) |
| **Tooltip** | charcoal `#282828` bg, white 11px medium, radius 8px, 5px padding, 4px offset; fade/zoom spring-in |

### 4.4 Lists, rows & cards

#### Track / list row (Android)

- Height 46dp (album) / 54dp (playlist) / 52dp settings.
- Leading artwork 40–52dp square (radius 5–8dp) or 24dp index column; gap 12–16dp.
- Title 16/600 or 13–15/500 primary, subtitle 14/400 or 12/15 secondary.
- Trailing: duration 12/500 secondary; overflow "⋯" 28–40dp target revealed on hover; playing indicator (3-bar equalizer) replaces index/art centre.
- Hover: row fill `#ffffff0f` (radius 6–12dp); playing row fill key/12% or primary/12%; hairlines hide on hover.
- Dividers 0.5px inset to text column (52–84dp); active row title/accent optionally key colour.
- Press: no ripple; subtle hover/pressed wash.

#### Shelf cards / lockups (Android)

| Type | Width / aspect | Radius | Caption |
|---|---|---|---|
| Square album/playlist | **150dp** (Home) / 144–204 responsive web; 1:1 | 12dp (Android) / 7px web | 10dp gap; title 16/600, subtitle 14/400 secondary (web 12/15) |
| Track lockup | 270dp column, 4 rows; art 40dp radius 5 | 55dp row | title 13/16, subtitle 12/15; row padding 7.5/14 |
| Horizontal lockup | 97dp art, 2 lines | 5 | title 15/20, subtitle 12/15 |
| Video card | 248×139.5 (16:9) | 12 | title/subtitle |
| Circular artist | 118dp circle | 50% | centered name; hover underline |
| Top Picks | 3:4 portrait, width 60% max 280 | 12–14 | caption 13/17/13; eyebrow colors pastel `#FFD2DA`/`#CDBDFF`; white logo top-right |
| Editorial | 298+ wide, 16:9 | 10 | eyebrow 11/600 uppercase; title overlay on bottom gradient |

- Horizontal scroll with `scroll-snap: x mandatory`, hidden scrollbar, 15px bleed for hover shadows.
- Fixed grid columns at desktop: e.g. square cards 4/5/6/6 across breakpoints; gap 20px; row gap 24px.
- Hover: artwork scrim darkens, circular play platter appears bottom-left (30dp), overflow menu top-right (28dp glass); **card itself doesn't move**.
- Empty/placeholder artwork uses dominant background colour, not grey boxes.

### 4.5 Chrome components

#### Floating bottom tab bar / Glass nav

- 19dp side margin, 6dp lift (15dp gesture floor), 4dp inner inset, max 440dp width, 62dp height.
- 4 tabs: icon 28dp + label 10/500 letter-spaced .5; active icon scale 1.08 + key/primary tint; sliding glass selection pill with lift/stretch/squash spring physics.
- Frosted backdrop (`saturate(2.2) blur(16px)`), 1px-ish rim gradient, 0.5px hairline top highlight.
- Mini-player pill (56dp high) sits 8dp above tabs, artwork 40dp radius 6, title 13/16 600, subtitle 12/15 500 secondary, controls 24dp; shares glass surface and springs.

#### Frosted top bar

- 52dp content + insets; transparent at rest with floating circular controls; sticky blur + 0.5px bottom hairline on scroll.
- Large title in list header at 34/40 (or wordmark 30.6dp height); small centred title crossfades in on scroll (220ms).
- Left back circle / wordmark; right optional 44dp search pill + 44dp actions pill; 16dp gutter alignment; 12dp content gap.

#### Sidebar (desktop)

- 260px width; glass material; 72px header with 22px mark + 19/24 bold wordmark; nav rows 36px height, radius 8–11px, 14/20 text, 24px glyphs, 10px gaps; selected row white/5–10% fill + key-coloured icon; section headers 12/15 600 secondary at 16px top margin; account/settings row pinned bottom.
- Scrollable nav area uses top/bottom fade masks rather than hard clipping.
- Hover glides a subtle pill; active selection pill uses spring; sidebar collapse/expand 300ms panel ease with delayed label fade.

### 4.6 Overlays

#### iOS context menu / popover

- Width **256px** (menus), radius **16–30px** continuous; background dark `#1C1C1E` at 60–80% + blur or `#28282c6e` glass web; 0.5px rim; shadow `0 12px 40px rgba(0,0,0,.35–.5)`.
- Quick actions strip: 66dp high, tiles radius 16, icon 23dp + label 12/15 medium, 4dp gaps.
- Rows: 44dp min height, 12×14 padding, radius 14, icon column 28px + gap 10, label 17/21 (or 13/16 web), description 14/17 secondary, trailing value 15; pressed fill white/10 dark; destructive red `#FF3B30`.
- Separators 17px tall with 1px line inset 18px; open morph from trigger bounds, close back into it.

#### Alerts / dialogs

- Alert card **270px** (web dialog 420px), radius **14px**, frosted page/surface; scrim black 28% (web ~#00000073).
- Content padding 16×19; title 17/600 (web 17/22 700), body 13/17 secondary; action rows/buttons 44px high (web compact 12/15 600 pills/14px radius).
- Actions: emphasized primary, destructive red, cancel normal; press wash 9% ink; 0.5px separators.
- Web settings dialog: 720px max width, 20px radius, large 34/40 title, 20px title/group-header inset, 14px group cards.

#### Bottom sheets / drawers

- Top radius 26px, canvas fill; header close/centered title/confirm; 0.5px dividers; uppercase section headers; 22px action rows.
- Enter slide 260ms fast-out-slow-in; exit 180ms; drag-to-dismiss with scrim alpha.

#### Toasts / notices

- Flat charcoal `#282828`, radius 5px, 4px shadow, 16px vertical padding; or glass radius 16 with player haze; text white 75–90%; single action in primary/white; anchored above player/bottom bar; fade+zoom 180–200ms.

#### Tooltips

- `#282828` container, white text, radius 8px, 11px/medium; android PlainTooltip uses #282828; web adds shadow and zoom/fade entrance.

#### Skeletons

- Base `surfaceVariant`; highlight composited onSurfaceVariant at 16%; sweep 1400ms linear; blocks radius 6, lines radius 4; ragged widths so rows read as text, not a barcode; exact row/card metrics; show after brief delay only if needed (avoid flash for <150ms loads).

---

## 5. Page-by-page breakdown

The goal here is not to clone a music app. It is to see how every page is assembled from the same small vocabulary — and then map those page archetypes to another domain.

### 5.1 Home / Browse

**Purpose:** discovery feed. Content-first, shelf after shelf.

**Layout**

1. **Header**: monochrome wordmark (not a text title) height ~30.6dp (34sp × 0.9), aspect 730:484, 8dp top/bottom, 16dp side gutter. No "Listen now" title; the wordmark is the title.
2. **Filter chips row**: horizontal scrolling row of 34dp pill chips, 16dp gutter, gap 8dp, bottom margin 14dp. Unselected = ink at 10% alpha; selected = solid ink, label surface. Tapping selected clears filter (no "All" chip). Label ~15/600.
3. **Shelf stack**: each section:
   - Header: padding 16dp horizontal / 10dp vertical; large Home style 20/26 W700, normal 16/600; optional subtitle 14 secondary; "Show all" 12/600 primary or trailing 28dp chevron.
   - Horizontal shelf: cards 150dp square, radius 12dp, 1dp white/15 border, 10dp gap to caption; title 16/600, subtitle 14/400 secondary; horizontal gap 14dp, content padding 16dp; shelf bottom padding 26dp.
   - Video cards 248×139.5 (16:9); "New playlist" tile 150×150 surfaceVariant with 34dp primary glyph; service tiles mesh gradient blur 24 with 40dp white glyph.
   - Top Picks: 3:4 portrait cards, 60% viewport width capped 280dp, radius 12, border, caption overlay 13/17/13 with pastel eyebrow colors; white logo mark top-right.
   - Recent tracked rows: 48dp art radius 7, 12 gap, 16/600 title, 14 subtitle, 4dp vertical, trailing ⋮.
4. **Behavior**: infinite scroll (loads ~3 shelves before end with sentinel); pull-to-refresh puck; chips filter feed; active card shows animated playing bars; hover/touch reveals play platter; content under floating mini-player/tab bar with 140–210dp bottom padding; top/bottom fades rather than hard edges.

**Motion:** chip selected fill/label 150–200ms; shelves scroll-snap; card hover scrim 100ms + play platter fade; skeleton shelves match card metrics.

### 5.2 Explore / New

**Purpose:** editorial discovery — new releases, trending, moods.

**Layout**

- Large title **"New"** 34/display, 16dp gutter, 8dp top, 14dp bottom.
- Shelves similar to Home; category/mood cards:
  - Grid gap 12dp, 2–6 columns responsive, min card width ~220dp.
  - Card aspect **1.72:1**, radius **18dp**. Left 28% is a solid stripe of the hue darkened ~8%; right 72% is cover art duotoned (base blended 68% black → base +32% white). Top scrim black 24% → transparent at 62%. Title white bold 14/12 with black 35% text shadow at bottom-left.
- Top Picks portrait cards (3:4) as Home; branded eyebrow pastel colors.

**Motion:** cards press/hover scrim; shelves snap; loading uses matching card skeletons.

### 5.3 Library

**Purpose:** the user's own collection — dense, personal, fast to scan.

**Layout**

- Large **34px title** (16dp gutter, 8 top, 14 bottom).
- Filter chips row (Playlists / Albums / Artists): 34dp height, full radius, surfaceVariant, 16dp horizontal padding, gap 8, top 4 / bottom 12; label 15/600 ink. Selected chip solid ink/surface.
- Shelves capped at 5 cards with "Show all" trailing link/chevron.
- "Show all" grid: adaptive min 140dp cards, gap 12, row gap 20, max 5 columns (phone) / more on tablet.
- Folder/link list rows: min **54dp**, leading 24dp icon, gap 16dp, title 16/500–600, trailing 20dp chevron at 60% secondary; 0.5px divider inset 56dp.
- Recent/track rows use shared 52dp art radius 8, 14dp gap, title 16/600, subtitle 14 secondary, 8dp vertical, trailing actions.
- Playlists page: cover tiles, shared square cards; edit/reorder affordances (drag handles 24dp, reorder sheet).
- Library is scroll-under-chrome; bottom padding clears floating bars.

**States:** empty library shows centered glyph + one-line explanation + primary action; skeleton grid/cards; filter switches instant crossfade with short stagger.

### 5.4 Search

**Purpose:** query entry and fast result triage.

**Layout**

1. **Search field**: 46dp high Android / 38px web, radius 11 / pill; surfaceVariant fill (Android) or page bg + white/15 border (web); left magnifier 32dp round target with 20px glyph, 4dp gap, input 16/body; right clear 28dp circle with 18px × when non-empty; placeholder secondary.
2. **Source / scope switcher**: PillSegmentedControl below field (Apple Music / Your Library; or search categories).
3. **Suggestions dropdown**: 302px wide (web), 3px below field; glass thick material (`#282828b3` + blur 60px saturate 2.2), radius 9px, padding 6/0, hairline + inset ring, shadow; rows 23–46px: search hint rows with 16px magnifier + typed primary/rest secondary; lockup suggestions with 46px artwork radius 5 (circle for artists) + title/subtitle; hover/keyboard selection fills key-bg, text white.
4. **Empty state**: "Browse Categories" grid — 4 columns at 1440px (256px), gap 20px, 16:9 tiles radius 10px with title overlaid bottom-left on duotone/scrim. Category cards use the same duotone recipe as Explore.
5. **Results**: sticky search/scope bar (62px, glass when scrolled); **Top Results** grid 3 columns gap 20, cards 118px min height, 90px artwork (circle for artists) radius 8; then shelves: Artists (circles), Albums (square), Songs (track lockups 3 rows), Playlists, Stations, Videos.
6. **Browse rows** (artists/playlists): 52dp art (circle for artists, radius 8 otherwise), 14dp gap, title 16/600, subtitle 14, vertical 8dp; recent rows 6dp vertical with 40dp clear button; song rows 52 art / 8 radius / 14 gap / dividers inset 84dp.

**Motion:** field focus brightens rim; segmented control pill slides; suggestions list enters glass morph/fade 120ms, keyboard selection instant; result shelves fade in; no loading spinner—use skeleton rows/cards.

### 5.5 Album / Playlist detail

**Purpose:** the content showcase; hero artwork + linear track list.

**Layout**

- **Detail header**: artwork sleeve width **76%** of page capped to **50% viewport height**, radius **12dp**, shadow `0 18px 20px rgba(0,0,0,.3)` (radiosity glow optional: blurred copy scale .88 opacity .30 blur 20 saturate 2 behind). On web: 270×270 artwork with 34px gap to headings.
- Header text centered (Android): title 22/700 max 2 lines; credit/artist 19/400 secondary (2dp top gap); metadata 12/600 with 4dp gap. Web large layout: 26/32 heading; artist as 26/400; metadata 12/15 600 secondary.
- **Action row**: 18dp above, gap 14, horizontal 24, max width 420:
  - Play pill: height **50dp** (web 36px default / 48px large), full radius, white fill/black content, icon 18 + gap 8, label 16/600, 24dp side padding.
  - Side circles: **50×50dp** (web 36px, 48px large), white/7 veil, 1px white/10 edge, glass rim; glyph 44% of diameter; Shuffle, Add/Check, More.
  - On web, play pill min-width 150px in centre column, circles flank at 1fr ends.
- **Track list**: header row 32dp (optional, web playlist columns Song/Artist/Album/Time 12/600 secondary); rows 46dp album / 54dp playlist (web 46/54); leading index 24dp column or 40dp artwork; title 16/600 (web 13/16), subtitle 14 secondary; duration 12/500; overflow 36dp target; hover row wash radius 6–12; current row key/primary tint + accent title; dividers 0.5px inset 56/84dp; double-click/row tap plays; row menu opens anchored iOS menu with quick actions + queue actions + download/share.
- **Footer**: release date, song count/duration, label — 13/18 secondary, padding under list.
- **Alternate sections**: "More by", "You might also like" shelves on opaqueShelfBG blended with content dominant color.

**Motion:** header enters with fade/scale; art press shrinks 0.88; play pill press scale 0.98; row hover wash; track current indicator bars animate while playing; context menu morphs from ⋯; scroll causes top bar frosted title crossfade.

### 5.6 Artist

**Purpose:** immersive artist identity.

**Layout**

- Full-bleed hero ~604px tall at desktop (content column): photo/video fills, bottom melts into page via radial mask blur; artist colour at 95% tint below image. Centered stack: badge pill (30dp) above name/logo; Play **70dp** circle (white fill, black triangle punched/cut out), side circles **52×52dp** gap 24; info/favorite pills 36dp.
- Sections: Pinned/Top Songs (160px art for pinned item then 4-column 50px rows), Albums (square shelf), Music Videos (16:9 cards), Artist Playlists, Singles & EPs, Upcoming concerts (2-col calendar rows), More To See, Similar Artists (circle lockups 118dp).
- Section headings 22/700; "Show all" titleSmall accent; generous whitespace between shelves.
- Back button glass circle top-left over hero; top bar transparent then frosted on scroll.

**Motion:** hero parallax/scroll scrim darkening; title lifts slightly on scroll; play circle press scale; shelves snap.

### 5.7 Now Playing / full-screen player

**Purpose:** the visual centrepiece; artwork-driven colour.

**Layout**

- Full-window sheet over a mesh gradient backdrop generated from artwork colours (radial blobs, blur 64dp).
- Content column gutter **30dp**, max width **560dp**.
- Header 60dp: chevron down circle, centred context label ("Playing from …"), right queue/lyrics buttons 34dp.
- Artwork: largest square fitting width/height after reserving 20dp title gap + 60dp header; shadow 10dp; radius small only when docked/mini; press shrink 0.88 (drag 0.94).
- Title **20sp W700** white; artist **20sp W500** white 55%; marquee/fade overflow.
- Scrubber: 7px active bar, white 92% active / 26% inactive, 0.5px marker; timestamps 12/600 white 55% appearing on drag/hover; labels lifted.
- Transport: play/pause **74dp glyph in 92dp target**, skip glyphs **53×0.85 vertical squash** in 53dp targets; press circle 60dp; loading spinner 38dp/3dp; disabled 30%.
- Volume row 32dp high, 20px speaker glyphs, 10 gap, 6–10px track.
- Bottom action row 44dp: lyrics, queue, devices/party capsule; active lyrics/queue is a 35×35 tile radius 7 with cut-out glass.
- Lyrics preview strip 32dp; full lyrics panel replaces/parallels player on tablet/desktop (see lyrics section).

**Motion:** mesh drifts 8s and crossfades 1400ms on track change; artwork expands/shrinks between player bar and full screen over 420–600ms soft spring; controls stagger in 40–100ms; play press scale; scrubber thumb grows on drag; background page scales to 0.92 & dims while full player open.

### 5.8 Queue

**Purpose:** reorder and see what's next.

- Rows radius 8dp, 6dp vertical padding, hover/selected white 6%; 44dp artwork radius 6, 12 gap; title 16/600 white 92%, artist 14 white 55%; trailing 24dp handle column with 20dp drag glyph white 40%.
- Headings 16/600 white 75%; "Clear" full-radius text pill 8×4.
- Drag reorder uses move animations (animateItemPlacement) and lifts row slightly; swipe-to-remove reveals red destructive; autoplay section follows queue; now-playing row highlighted.

### 5.9 Lyrics

**Purpose:** reading-first, karaoke-grade typography.

- Full-screen over mesh; left column artwork + transport (tablet/desktop), right lyrics column; phone full-screen lyrics replaces player.
- Synced line **34/41 ExtraBold**; unsynced 30/38 ExtraBold; translation 20/25 Bold; backing vocal 23/29 @72%; sub-backing 16/21.
- Falloff: unsung words white 45%; line alpha/falloff `[1,.8,.7,.58,.46]` with blur `[0,1,1,1.7,2.4]`; active line pure white with 6dp bloom at .62 max; word rise 2dp; instrumental break 3×13dp dots, 5 gap, 40dp row height.
- Motion: word-level progress tween linear over line span; settle 400ms `cubic-bezier(0.41,0,0.12,0.99)`; tap lyric seeks; fade masks top/bottom 80px.
- Reduce motion disables bloom/scale/marquee; still highlights line.

### 5.10 Replay / stats / other utility pages

- **Replay**: poster-like cards/blocks, big rank badges in AccentRed, year digits SF Pro Display Heavy 900, editorial staggered grids, gradient artwork washes. Same type scale but bolder display for celebratory content.
- **Downloads / History / Equalizer / Sources / Connect / Account & Scrobbling / Listen Together**: settings-family pages. Large 34 title, grouped 14px cards, 52dp rows, inline status pills/text, 22dp glyphs or small brand icon tiles; destructive actions centered red text rows; explanatory footers 12/15 secondary; animations limited to row hover/expand and switches.
- **Onboarding / Sign-in**: centered or hero mesh card; radius 22, 20/18 padding; white Google pill 15/700; large title 20/22; short supporting copy 13–14; one primary action per screen; no multi-column forms.

### 5.11 Dialogs, menus, sheets across pages

- Every "more" (⋯) opens an anchored glass menu: quick tiles top, separators, actions with 21px glyphs, destructive red.
- Removing/downloading/reordering confirm with 270px alert or 320–420px dialog; heavy text compression; one destructive accent.
- Sharing/adding to playlist uses full-height picker with search field and 52dp rows.
- Update/announcement dialogs mirror alerts with a title, 2–3 line body, primary + secondary actions.
- All overlays steal focus, scrim background, close on Escape/back/scrim tap, restore focus to trigger.

### 5.12 Mixes, Top Picks, Mood & Speed Dial

**Mixes / Radio shelves**

- Page title 34/display at 8/14dp; signed-out banner uses mesh card; station grid 3 columns (6 at ≥600dp), gap 12dp, square tiles radius 12dp.
- Station tile: artwork resized to 48px source, blurred 24dp with 1.5 overscan, black veil 18%, white brand/mark at 42% width centered, title bottom-left 12/15 semibold white with 8/9dp inset. Player fits the same visual language.
- "Yours" carousel: 240dp wide cards radius 14dp, square art with artwork-tinted band beneath (padding 12×10dp), title max 2 lines 13/16 below; row gap 14dp.

**Top Picks / Find Your Mood**

- Top Picks cards: `min(60vw, 280dp)` wide, aspect 3:4, radius 12dp, snap; caption inset 16dp bottom 16dp — eyebrow 13/16 tinted pastel, title 17/21 600 white, subtitle 13/16 white 86%. Branded marks white 15dp high top-end inset 12dp. Photo cards use bottom gradient black 45%→72% at 45%→100% at 82%.
- Mood shelf: 150dp square tiles with white logo 11dp top-left, 10dp gap, title 16/600; full grid page uses library grid.
- Section headings 20/26 or 17/22; 26dp between shelves.

**Speed Dial**

- A compact 3-row grid at the top of Home: tile side `min((available - gutter - 3.35*gap)/3.35, 132dp)`, gap 8dp, radius 10dp, column gap 8dp; row bottom margin 26dp.
- Title overlays a transparent→black 60% gradient, white 12/15 semibold, padding 7/10/7/5; current item shows playing bars centered (3 bars, 3×14dp, periods 520/650/780ms capped to 30fps).

**Replay / celebratory pages**

- Mesh backdrop + ink gradient: dark black at 30/72/88%, light white at 25/65/82%; ink white/black, variant 55%.
- Heading: 48dp top, "Replay" 34/800 display, period label 16/600 at 60%; 14dp gap; period picker radius 12dp, 3dp padding, 2dp gap, labels 12/600 W700, active ink 92% (160ms tween); 18dp gap.
- Stats: rows padding 20/7dp with 48dp artwork radius 6 (or circle), gap 12, title/value rank; 3 stat tiles equal width radius 14dp, ink 9% fill, vertical padding 14, value 22/800, label 11/600 at 55% letter-spacing 1sp; 10/6dp notes.
- This page proves the system can flex celebratory: heavier display weights and accent red are allowed here because the content is celebratory — but chrome and spacing stay identical.

### 5.13 Downloads, local folders & download manager

**Local folder pages**

- Reuse `DetailScreen` header/tint model; previewable folder title and action row.
- `SegmentedControl` tabs Songs / Albums / Artists (tab set depends on folder) at 16dp side gutter, 14dp bottom padding.
- Songs mode uses standard SongRow (52dp art, gap 16dp) or compact grid cards radius 12dp with 4dp internal padding, artwork + 8dp + labels.
- Long-press enters multi-select: floating selection bar 48dp tall, radius 14dp, shadow 10, surfaceVariant, 48dp icon buttons, destructive action red #FF453A; selection check 20dp replaces art overlay; row ⋮ stays available.

**Download manager sheet/page**

- Summary header: padding start 20/end 8/top+8; bodyMedium secondary (error tint when failed).
- Row: padding 20×8dp, 44dp art radius 8dp, gap 14dp, title/subtitle, 3dp progress bar, 36dp action button.
- Top-bar download button: ring 26dp / glyph 22dp (15dp inset), progress tween 300ms, tint 220ms; expand+fade enter 260/160ms, exit 120/220ms; complete/failed icon swaps.

### 5.14 Connect, Listen Together, Equalizer, Sources & other settings pages

- **Connect**: settings template; visible switch; editable phone name using pill text field + TextButton; paired-PC group with live subtitle state (Off / Paired / Connected / Playing); add-on rows indented 56dp with Add/Added pill; PC download row; footer bodySmall with 32dp side padding.
- **Listen Together**: signed out = settings group/sign-in; landing hero has 104dp blurred glowing avatar (28dp blur), 30sp headline centered, 28dp gaps, 52dp capsule primary, 48dp text action. In-party = settings groups for code/status, members, controls, history, then bottom sheets (Create, Join, Confirm, Invite). Party code = six cells radius 12dp gap 8dp behind one invisible text field; invite sheet has 132dp QR and 3sp code tracking.
- **Equalizer**: settings title + enable group, segmented mode control, disabled body alpha 38% tween 220ms; curve pad 230dp tall with 19dp puck and 1dp strokes; manual faders 150dp tall, width 34dp, 5dp track, radius 10dp knob; preset page reuses title/choice pattern.
- **Sources / proxies / signature APIs**: settings groups, source rows with health/test inline pills, editor alerts use dialog field recipe.
- **Account & Scrobbling / History / Drive backup / Devices / Discord / Wear OS / Spotify Canvas**: all settings-template pages; History is a pure SongRow list with 10-row skeleton; errors show Try Again. Spotify auth is the lone Material Scaffold/OutlinedTextField page — a reminder to keep exceptions rare and contained.
- **Settings search**: 46dp (Android) / 38px (web) search field inset 20dp; typing searches across every group/category, hides non-matching rows and empty groups, resets scroll to top; divider placement adapts when rows are filtered out; first card suppresses its top header when it is a category page's first group.

### 5.15 Onboarding / sign-in

- Two lightweight pages (name → connect) over a full-screen cycling mesh (6s drift, crossfade), black base, vertical gradient overlay black 5% → transparent 55% → 45%. Respect status/navigation/IME insets.
- Content column max width 520dp, horizontal 28dp.
- Name page: 56dp top, logo 46×30, 24dp gap, 40/44sp title tracking −1.2sp, 17sp subtitle at 78% opacity, 12dp gap, 64dp capsule name field (white 14% fill, 24dp padding, 26/30sp tracking −0.6sp, placeholder 38%), 28dp gap, 56dp pill buttons (full width, 17/700, white primary vs white 16% secondary, press scale 0.97 spring 900, disabled 40% tween 180).
- Connect page: logo, subtitle 17/23 at 72%, white Google pill, 16dp secondary, 12dp text skip; 40dp round back control (white 16%).
- Page transition: horizontal 1/3 slide 420ms + fade in 320ms (100ms delay) / out 200ms. Button press scales 0.97.

### 5.16 Mini player, top bar & full chrome behavior

- **Mini player**: inline glass accessory inside the floating bottom bar or standalone pill; max 440dp; artwork 30.4dp radius 5.7; title 13/700, artist 12/500 at 60%; play/next glyphs 24–29dp; progress hairline under content; swipe to dismiss/expand; tapping expands to full-screen player with shared-element art morph.
- **Floating bottom bar**: 5 tabs max (Home, Explore, Mixes, Library, Search); gutter 19dp, lift 6dp above 15dp gesture floor, inner pill inset 4dp; icon 28dp, label 10sp/500/+0.5sp, unselected 65% alpha; the last tab (Search) can detach into a standalone circle; selected tab re-tap scrolls to top; pill has 9dp lift, 16% stretch, 50% squash physics and glass-to-flat handoff.
- **Frosted top bar**: 52dp content + 12dp gap; 44dp circular/glass controls; 16dp floating edge inset (4dp when compact); title 16/600 fades in centered only after the large in-list title scrolls out; root tabs show large 34/40 title or wordmark, subpages get a 44dp back chevron.
- **Top/bottom fades**: top blur height = bar + 16dp; bottom scrim 180dp (254dp with mini player); page lower content stays clear of floating chrome (140–210dp padding). This is why content never looks abruptly cut under bars.

### 5.17 Overlay surface rules

- Menus grow from the anchor's bounds (top-left/right or bottom-left/right origin); close collapses back into the trigger; scrim dims dark 30% / light 14%; first menu item receives focus; keyboard arrows cycle, Escape closes, focus returns to trigger.
- Alerts/dialogs: 270dp card, radius 14dp, scrim 28%; scrollable only for long content; destructive actions in semantic red; no stacked dialogs.
- Sheets: 26dp top corners, background canvas fill, concise header, drag handle only when not full-height; content groups inside follow the same settings-group metrics rather than inventing new paddings.

### 5.18 Detail page extra anatomy (album vs playlist vs artist)

- **Album**: numbered rows hide artwork (24dp number column replacing art), title/artist double line; dividers inset 56dp (numbered) vs 84dp (art rows); selected/playing row tints primary at 14% and numbers turn into animated playing bars. Description block: titleMedium + bodyLarge/Medium, 2–3 lines collapsed with labelLarge accent "More", `animateContentSize` 250–300ms.
- **Playlist**: art-thumbnail rows instead of numbers; optional extra columns on tablet/web (Song / Artist / Album / Time in 36.5 / 25.25 / 25.25 / 13 fractions); header search collapses sort/search/more pills into a single pill field (width 240→270px, spring-soft transition).
- **Artist**: hero photo with blurred colour wash and bottom radial mask; logo/name centered; Play 70dp circle with black triangle cut out, side circles 52dp gap 24dp; stats as glass pills (12/6 padding, 15dp icon, gap 6, 12/600); "Top Songs" section heading 22/700; top-songs grid 4 columns on wide screens; releases shelf 150dp cards / 248dp videos; top release card 24dp radius with 96dp cover; section gap 14dp.

---

## 6. How to apply this system to any domain

This is the heart of the document: a method to get “BitChord-level” polish on any product — CAD, notes, tasks, banking, health, commerce, analytics, messaging, booking, etc.

### 6.1 Step 1 — Inventory content types and entities

List everything your product shows and every action users take. Classify into:

1. **Primary content** (images, 3D models, documents, products, charts, media) → gets colour, large artwork-like surfaces, lockups/cards.
2. **Structure/navigation** (tabs, sidebar, sections, pages) → monochrome, glass/flat, icon + label, one accent.
3. **Settings/configuration** → grouped rows, green switches, selects, inline pills, footers.
4. **Transient states** → skeletons, empty states, errors, toasts, dialogs.
5. **Detail entities** → hero + metadata + actions + list/children + related shelves.

Write a table for your app:

| Entity | Primary visual | List representation | Detail layout | Actions |
|---|---|---|---|---|
| CAD model | 3D viewport render | chat/turn row + version rail | preview + inspector | generate, tune, export |
| Billing invoice | PDF/thumbnail | 52dp row with date + amount | header + line items | download, pay |
| Workout | route/map/photo | card with metric | hero chart + exercise rows | start, share |

### 6.2 Step 2 — Lock the token foundation first

Do not restyle page by page with ad-hoc values. Create:

- **Colour variables** (`--bg`, `--surface`, `--surface-variant`, `--text`, `--text-2`, `--text-3`, `--divider`, `--key`, `--key-bg`, `--success`, `--warning`, `--danger`, glass fills, rims) for dark and light.
- **Type tokens** (`display`, `page`, `panel`, `section`, `row`, `body`, `callout`, `caption`) with weights/tracking/line-heights as utilities.
- **Spacing scale** 4px base; page gutters 16/24/40; list row heights; group insets.
- **Radii** (pill, group 14, card 12, artwork/input 5–10, sheet 26, menu 16–30).
- **Motion tokens** (spring curves, durations, easing).
- Legacy aliases can be remapped to the new palette during migration so old screens immediately inherit the new mood; then refine per component.

### 6.3 Step 3 — Map hierarchy, not decoration

For each page choose one archetype:

| Archetype | Use when | Structure |
|---|---|---|
| **Feed / shelves** | browsing many items visually | page title/wordmark → chips → horizontal card rows → list rows |
| **Library / list** | user's own many items, scanning | title → filter chips → grouped lists / grids; dense rows |
| **Detail** | one entity with children | hero/visual → title/meta → primary pill + circular actions → row list → related shelves |
| **Workspace / inspector** | working on one object with controls | persistent header → visual stage → quiet side rail of flat sections + settings rows |
| **Player / focus** | immersive action/consumption | full-surface visual, minimal controls, large type, mesh/content tint |
| **Settings / account** | preferences | title → optional search → uppercase group headers → 14px groups of rows → footers |
| **Wizard / dialog** | short focused decision | centered card, title, 1–3 lines body, primary + secondary; or one-question stepper |

Dominant rule: **one main visual or list per region; never nest cards inside cards; use whitespace and hairlines before borders.**

### 6.4 Step 4 — Content-driven colour

- If your domain has visual content (photos, maps, renders, covers), compute a dominant/accent colour and apply the HSL clamp recipe from §2.6 to hero headers/player backgrounds; keep page chrome monochrome.
- If your domain is data-heavy (CAD, finance, analytics), keep chrome monochrome and use **small semantic colour tiles/icons** (24–32px rounded squares with white glyphs) for categories/sections — one hue per category, used consistently; avoid saturating the whole page.
- Use semantic colour only for meaning: green success/toggle, red destructive/error, yellow warning, blue informational link. Never use all three decoratively.
- Pick one **key accent** (e.g. pink/red, coral, blue) and reserve it for active nav icons, primary CTA/fill, focus rings, selection/pills, sliders, tiny emphasis. Let it occupy <5% of screen area.

### 6.5 Step 5 — Build the chrome model

- **Phone**: floating bottom tab bar or compact top bar; content scrolls underneath; sheets for secondary tasks; 16dp gutters; bottom content clearance for floating bars.
- **Tablet/desktop**: glass sidebar (240–260px) + content area with visible large titles; optional floating player/status pill or bottom dock; side panels slide in (300px) without reflowing content or re-centering floating bars.
- Every chrome piece gets glass or flat-surface material consistently; content never gets blurred.
- Global actions (search, account, settings) live in the top bar/sidebar footer, not scattered.

### 6.6 Step 6 — Reuse the component vocabulary

Do not invent a new widget per page. Pick from this shortlist and compose:

`PageTitle · SectionHeader · ChipRow · SearchField · SegmentedControl · Card/Lockup (square / wide / horizontal / circle) · ListRow (icon / art / number) · SettingsGroup/Row · PrimaryPill · RedPill · CircleButton · IconButton · GhostButton · Switch · Slider · Select · TextField · Badge · Menu · Alert · Sheet · Toast · Tooltip · Skeleton · EmptyState`

Map your domain's actions onto fixed button semantics:

- **Primary action** = white pill with black text (Play/Generate/Save/Pay). One per view.
- **Destructive/commitment/account notice** = red pill or red menu text (Sign in, Delete, Stop).
- **Secondary/tertiary** = subtle fill pill or neutral circle.
- **Navigation** = icon ± label rows; active row wash + key-coloured icon.
- **Overflow** = 28–36px circle with ⋯ opening anchored glass menu; never dump 5+ buttons in a row on mobile.

### 6.7 Step 7 — Choreograph motion, don’t sprinkle it

For each interactive change, decide **what stays continuous**:

| Change | Motion |
|---|---|
| Selection among nav/list rows | sliding pill, spring 0.72/320, subtle icon scale |
| Toggle | thumb spring + stretch on press + track color 200ms |
| Expand/collapse | height+opacity 260ms ease-out; chevron rotate 200ms |
| Open menu/sheet/dialog | enter from anchor/edge/scrim: 200–260ms; close faster 130–180ms |
| Page/tab switch | crossfade + scale 1.015 (no slide for top-level); subpage slide 300ms |
| Loading → content | skeleton exact metrics → fade/fade-up 220ms |
| Press | scale .97–.98 or subtle wash; no ripple; spring back |
| Hover (desktop) | 100–200ms wash/scrim; never move layout or translate whole cards |
| Drag/reorder | lift + soft spring settle; spring follows finger; haptic at detent |

Rules: default to subtle; animate max 1–2 properties per element; keep spring overshoot under ~2–3%; don’t animate lists on every scroll; disable loops under reduced motion; never block input waiting for animation (visual-only, instant state).

### 6.8 Step 8 — Design every state

For every screen/component ship:

1. **Loading**: skeleton mirroring real layout (never a lone spinner for page loads); shimmer linear 1.4s; chat/panel switches should show skeleton **immediately** while data hydrates; disable/skeleton composer to prevent wrong-context actions.
2. **Empty**: one icon + short title/copy + primary action if relevant; center in available space; no illustration soup.
3. **Error**: inline contextual banner/row with crisp red/amber text + retry/dismiss; never full-screen for recoverable errors.
4. **Partial/offline**: quiet status row/pill beside affected content; disable actions that need network; keep cached content usable.
5. **Success**: subtle state change (check/inline message/updated number), not a confetti modal.

### 6.9 Step 9 — Accessibility & platform polish

- Minimum 44×44px touch targets; visible focus-visible ring on web using key accent; ARIA labels/roles on switches, dialogs, menus; keyboard support (arrows/Enter/Escape); focus restoration after dialogs.
- Contrast: primary text on dark `#fff`/92%; secondary ≥ 60% for meaningful copy; don’t put long text in tertiary 40%.
- Support OS **prefers-reduced-motion**, **prefers-reduced-transparency**, **prefers-contrast**, light/dark (both designed, not auto-inverted).
- Haptics only on meaningful state changes (toggle, selection tick, drag detent); never continuous.
- Performance: virtualize long lists; `content-visibility: auto`; avoid animating filters/shadows on scroll; use `transform/opacity`.

### 6.10 Step 10 — QA like a designer, not a compiler

- Screenshot each component in **every state** (default, hover, active, disabled, loading, empty, error, dark/light, narrow/wide).
- Check alignment edges across grids (titles, group headers, cards, rows, list dividers) with ruler overlays; consistent insets are what makes it look professional.
- Audit colour usage: count accent pixels/areas; if more than ~5% or multiple unrelated brights, remove.
- Check typography: max 3 sizes per screen region; consistent weights/tracking; no arbitrary 11.5/12.5/13.5 soup.
- Test motion with slow-motion recording; ensure no layout shift, no competing simultaneous animations, no jank on 60fps, no motion when reduced-motion is on.
- Verify all interactive elements have visible affordance and keyboard/focus behaviour.

```
```

### 6.11 Domain translation examples

| BitChord | CAD copilot (Chamfer) | Notes app | Tasks / project app | Commerce |
|---|---|---|---|---|
| Home shelves | landing prompts + capability cards | recent notes shelves | project boards/shelves | collections / featured products |
| Library list | sessions + inspect rail | notebooks/tags list | lists/projects | orders/wishlists |
| Album detail | model detail: viewport hero + versions + params | note detail | task/project detail | product detail |
| Track row | chat turn / iteration row | note row | task row | product row |
| Now Playing | model preview + pose/inspect | focus editor | task focus | checkout / product viewer |
| Settings group | account, model defaults, appearance | sync/editor settings | notification prefs | payment/shipping settings |
| Floating pill player | floating composer/status bar | quick capture bar | timer/status | cart pill |
| iOS menu | context actions on message/part | note actions | task actions | product actions |
| Switch green | toggles (reduce motion, keyway, layer) | toggles | toggles | toggles |
| Red pill Sign In | Continue with Google | sign in | sign in | checkout CTA |

Key adaptation insight: **rename components after their role, not their music origin** (TrackRow → ListRow, AlbumLockup → ContentCard, NowPlaying → FocusSurface). Keep geometry/motion/color rules, change the data and iconography.

---

## 7. Implementation cookbook (Tailwind / CSS / React)

This section is a practical translation of the design system to web code. The patterns follow what BitChord-PC uses (`app/src/styles/tokens.css`, `global.css`) and what Chamfer AI's refactor adopted.

### 7.1 CSS tokens (copy into `:root`)

```css
:root {
  --font-family: 'DM Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;

  /* type scale */
  --header-emphasized: 700 34px / 40px var(--font-family);
  --large-title-emphasized: 700 26px / 32px var(--font-family);
  --title-1-emphasized: 700 22px / 26px var(--font-family);
  --title-2-emphasized: 700 17px / 22px var(--font-family);
  --title-3: 400 15px / 20px var(--font-family);
  --title-3-emphasized: 600 15px / 20px var(--font-family);
  --body: 400 13px / 16px var(--font-family);
  --body-tall: 400 13px / 18px var(--font-family);
  --body-reduced: 400 14px / 20px var(--font-family);
  --callout: 400 12px / 15px var(--font-family);
  --callout-emphasized: 600 12px / 15px var(--font-family);
  --subhead-emphasized: 600 11px / 14px var(--font-family);
  --caption-2: 500 10px / 13px var(--font-family);
  --footnote: 400 11px / 14px var(--font-family);

  /* dark palette */
  --pageBG: #1f1f1f;
  --systemPrimary: #ffffffeb;
  --systemSecondary: #ffffffa3;
  --systemTertiary: #ffffff66;
  --systemQuaternary: #ffffff1a;
  --systemQuinary: #ffffff0d;
  --key-rgb: 250 88 106;       /* #FA586A */
  --key-bg-rgb: 250 35 59;     /* #FA233B */
  --keyColor: rgb(var(--key-rgb));
  --keyColorBG: rgb(var(--key-bg-rgb));
  --systemRed: #ff453a;
  --systemGreen: #30d158;
  --systemYellow: #ffd60a;
  --systemBlue: #0a84ff;

  --labelDivider: #ffffff1a;
  --vibrantDivider: #ebebf530;
  --glassMaterialBackground: #26262899;
  --glassMaterialShadowColor: #00000033;
  --glassMaterialInnerStroke: #ffffff;
  --glassMaterialInnerStrokeAlpha: 0.25;
  --liquidGlassTint: #ffffff0f;
  --systemStandardThinMaterialSover: #28282880;
  --systemStandardThickMaterialSover: #282828b3;
  --menuMaterialBackground: #28282c6e;
  --systemHeaderMaterialSover: #1e1e1ecc;
  --navSidebarSelectedState: #ffffff0d;
  --tracklistHoverColor: #ffffff0f;
  --button-pill-color: #000000;
  --button-pill-background-color: #ffffff;
  --modalScrimColor: #00000073;
  --searchBarBorderColor: #ffffff26;
  --segmentedControlBG: #7676803d;
  --segmentedControlSelectedBG: #636366;

  /* motion */
  --spring-soft: linear(0, 0.0085, 0.0314, 0.0656, 0.108, 0.1564, 0.2088, 0.2634, 0.319, 0.3744, 0.4287, 0.4814, 0.5318, 0.5796, 0.6246, 0.6666, 0.7054, 0.7412, 0.774, 0.8038, 0.8307, 0.8549, 0.8766, 0.8959, 0.9129, 0.928, 0.9411, 0.9525, 0.9624, 0.9709, 0.9782, 0.9843, 0.9894, 0.9937, 0.9972, 1, 1.0023, 1.004, 1.0054, 1.0064, 1.007, 1.0075, 1.0077, 1.0077, 1.0076, 1.0074, 1.0072, 1.0068, 1.0064, 1.006, 1.0056, 1.0052, 1.0047, 1.0043, 1.0039, 1.0035, 1.0032, 1.0028, 1.0025, 1.0022, 1);
  --spring-hero: linear(0, 0.0111, 0.0407, 0.0844, 0.1382, 0.1988, 0.2634, 0.3297, 0.3961, 0.4611, 0.5236, 0.5828, 0.6381, 0.6893, 0.7361, 0.7785, 0.8165, 0.8502, 0.8799, 0.9057, 0.928, 0.9471, 0.9632, 0.9766, 0.9877, 0.9966, 1.0037, 1.0092, 1.0133, 1.0162, 1.0182, 1.0194, 1.0199, 1.0199, 1.0194, 1.0186, 1.0177, 1.0165, 1.0152, 1.0139, 1.0126, 1.0113, 1.01, 1.0088, 1.0077, 1.0066, 1.0056, 1.0048, 1.004, 1.0033, 1.0026, 1.0021, 1.0016, 1.0012, 1.0009, 1.0006, 1.0003, 1.0001, 1, 0.9999, 1);
  --ease-panel: cubic-bezier(0.215, 0.61, 0.355, 1);
}

:root[data-theme='light'] {
  --pageBG: #ffffff;
  --systemPrimary: #000000e0;
  --systemSecondary: #0000008f;
  --systemTertiary: #0000007a;
  --systemQuaternary: #0000001a;
  --systemQuinary: #0000000d;
  --key-rgb: 214 0 23;
  --key-bg-rgb: 214 0 23;
  --labelDivider: #00000026;
  --glassMaterialBackground: #f5f5f78c;
  --glassMaterialShadowColor: #0000001a;
  --glassMaterialInnerStroke: #000000;
  --glassMaterialInnerStrokeAlpha: 0.05;
  --menuMaterialBackground: #ffffffad;
  --searchBarBorderColor: #00000026;
  --segmentedControlBG: #7676801f;
  --segmentedControlSelectedBG: #ffffff;
  --button-pill-color: #ffffff;
  --button-pill-background-color: #000000;
}
```

### 7.2 Tailwind color mapping (runtime accent-friendly)

```js
// tailwind.config.js — theme.extend.colors
colors: {
  page: 'var(--pageBG)',
  label: 'var(--systemPrimary)',
  'label-2': 'var(--systemSecondary)',
  'label-3': 'var(--systemTertiary)',
  key: 'rgb(var(--key-rgb) / <alpha-value>)',
  'key-bg': 'rgb(var(--key-bg-rgb) / <alpha-value>)',
  red: 'var(--systemRed)',
  green: 'var(--systemGreen)',
  yellow: 'var(--systemYellow)',
  divider: 'rgba(255,255,255,0.10)',
  glass: 'var(--glassMaterialBackground)',
  segmented: 'var(--segmentedControlBG)',
  'segmented-selected': 'var(--segmentedControlSelectedBG)',
}
```

### 7.3 Core utility / component recipes

```css
.glass-pill {
  background: var(--glassMaterialBackground);
  backdrop-filter: saturate(2.2) blur(16px);
  box-shadow:
    0 10px 40px var(--glassMaterialShadowColor),
    inset 0 0 0 0.5px rgba(255, 255, 255, 0.25);
  border-radius: 9999px;
}

.btn-white {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 36px; padding: 0 20px; border-radius: 9999px;
  background: #fff; color: #000; font: 600 15px/20px var(--font-family);
  transition: opacity 150ms ease, transform 150ms ease;
}
.btn-white:hover { opacity: .9; }
.btn-white:active { transform: scale(.97); }

.btn-key {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 32px; padding: 0 16px; border-radius: 9999px;
  background: var(--keyColorBG); color: #fff; font: 600 13px/16px var(--font-family);
  transition: opacity 150ms ease, transform 150ms ease;
}
.btn-key:active { transform: scale(.97); }

.icon-circle {
  display: grid; place-items: center; width: 36px; height: 36px;
  border-radius: 9999px;
  background: rgba(255,255,255,.05);
  border: .75px solid rgba(255,255,255,.10);
  color: var(--systemPrimary);
  transition: background-color 150ms ease, transform 150ms ease;
}
.icon-circle:hover { background: rgba(255,255,255,.10); }
.icon-circle:active { transform: scale(.95); }

.input-pill {
  height: 38px; width: 100%; border-radius: 9999px;
  background: var(--pageBG); color: var(--systemPrimary);
  border: 1px solid var(--searchBarBorderColor);
  padding: 0 16px; font: 400 13px/16px var(--font-family);
  outline: none;
  transition: border-color 150ms ease, box-shadow 150ms ease;
}
.input-pill:focus { border-color: rgba(var(--key-rgb), .6); }

.segmented-track {
  display: inline-flex; align-items: center; gap: 2px; padding: 4px;
  border-radius: 9999px; background: var(--segmentedControlBG);
}
.segmented-pill {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 9px 18px; border-radius: 9999px;
  font: 500 12px/15px var(--font-family);
  color: var(--systemPrimary);
  transition: background-color 150ms ease, color 150ms ease;
}
.segmented-pill[aria-pressed='true'] {
  background: var(--segmentedControlSelectedBG);
}

.ios-switch {
  position: relative; width: 38px; height: 22px; border-radius: 9999px;
  background: rgba(255,255,255,.10);
  transition: background-color 200ms ease;
}
.ios-switch[aria-checked='true'] { background: var(--systemGreen); }
.ios-switch::after {
  content: ''; position: absolute; left: 2px; top: 2px;
  width: 18px; height: 18px; border-radius: 9999px; background: #fff;
  box-shadow: 0 1px 3px rgba(0,0,0,.3);
  transition: transform 320ms var(--spring-soft);
}
.ios-switch[aria-checked='true']::after { transform: translateX(16px); }
.ios-switch:active::after { transform: translateX(var(--x, 0)) scaleX(1.18); }
```

### 7.4 React patterns

#### Gliding selection pill

```tsx
function NavList({ rows, activeId, onSelect }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ top: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const row = list.current?.querySelector<HTMLElement>(`[data-key="${activeId}"]`);
    setPill(row ? { top: row.offsetTop, height: row.offsetHeight } : null);
  }, [activeId, rows]);

  return (
    <div ref={list} className="relative">
      <span
        aria-hidden
        className="absolute inset-x-0 z-0 rounded-[11px] bg-white/[0.06]"
        style={{
          top: pill?.top ?? 0,
          height: pill?.height ?? 0,
          opacity: pill ? 1 : 0,
          transition: 'top .5s var(--spring-soft), height .5s var(--spring-soft), opacity .18s ease',
        }}
      />
      {rows.map((r) => (
        <button
          key={r.id}
          data-key={r.id}
          onClick={() => onSelect(r.id)}
          className="relative z-10 flex h-9 w-full items-center gap-2.5 rounded-[11px] px-2.5"
        >
          <r.Icon
            size={18}
            className={r.id === activeId ? 'scale-110 text-key' : 'text-white/60'}
          />
          <span>{r.label}</span>
        </button>
      ))}
    </div>
  );
}
```

#### Accordion / inspector section

```tsx
<AnimatePresence initial={false}>
  {expanded && (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden"
    >
      <div className="pb-3 pt-1">{children}</div>
    </motion.div>
  )}
</AnimatePresence>
```

#### Modal enter/exit

```css
@keyframes modal-zoom { from { opacity: 0; transform: translate3d(0,2px,0) scale(.97); } to { opacity: 1; transform: none; } }
@keyframes modal-fade { from { opacity: 0; } to { opacity: 1; } }
.dialog-scrim { animation: modal-fade .15s ease-out both; }
.dialog-card  { animation: modal-zoom .2s cubic-bezier(.215,.61,.355,1) both; }
```

For exit animations in React, drive `AnimatePresence` or a `closing` state; don't unmount instantly if you want the reverse motion.

#### Skeleton

```tsx
function Shimmer({ className }: { className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-full bg-white/[0.06] ${className ?? ''}`}>
      <div className="absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-white/[0.10] to-transparent" />
    </div>
  );
}
/* @keyframes shimmer { to { transform: translateX(100%); } }  duration: 1.4s linear infinite */
```

#### Focus & accessibility

```tsx
<button role="switch" aria-checked={on} aria-label="Reduce motion" onClick={() => setOn(!on)} ... />
<button aria-expanded={open} aria-controls="section-1" ... />
```

### 7.5 Motion tokens in Framer Motion

```ts
export const springs = {
  selection: { type: 'spring', mass: 1, stiffness: 320, damping: 26 }, // ζ ≈ 0.72
  switchThumb: { type: 'spring', mass: 1, stiffness: 700, damping: 41 }, // ζ ≈ 0.78
  switchStretch: { type: 'spring', mass: 1, stiffness: 900, damping: 42 }, // ζ ≈ 0.70
  press: { type: 'spring', mass: 1, stiffness: 900, damping: 38 },
};
export const ease = {
  panel: [0.215, 0.61, 0.355, 1],
  decel: [0.22, 1, 0.36, 1],
  menuOut: [0.23, 1, 0.32, 1],
};
```

### 7.6 Responsive breakpoints & grids

| Width | Behaviour |
|---|---|
| < 484px | sidebar hidden → top bar (52dp) + drawer; page gutter 16; single column; tab bar floating full width minus 19px margins |
| 484–767px | sidebar constrained (~34vw) or collapsed; single-column grids; shelves touch-scroll at fixed card widths |
| ≥ 768px | content two columns/details; side panels overlay 300px; sidebar 260px (from ~767px) |
| ≥ 1000px | page gutter 25–40px; shelf columns expand; arrow buttons appear on shelves; hover states enabled |
| ≥ 1260px | medium grid columns (e.g. 5 square cards 1440px); player side palette layout |
| ≥ 1580px | large grids (6 square cards); wider editorial cards |
| ≥ 1940px | xlarge grids; max-width caps prevent components from stretching thin |

### 7.7 Z-index scale

```
default 1 · hover overlays 2–3 · bubbles 50 · GPU layers 1001 · web chrome (top bar/sidebar) 9901 · contextual menus 9951 · modal 10001 (or equivalent)
```
Keep menus above modals when they originate inside a modal; scriminlays just below their panel.

---

## 8. Worked example — Chamfer AI

Chamfer AI is a CAD copilot with a landing page, chat column, 3D viewport and inspector rail. The BitChord system was translated as follows:

| BitChord | Chamfer AI translation |
|---|---|
| Page canvas `#1f1f1f` | global page + panel background; pure `#1D1D1F`-like dark surfaces with glass sidebar/panels |
| SF Pro Display / DM Sans scale | DM Sans type tokens; page title 34/40 700; panel titles 17/22 700; section headings 11/14 600 caps .12em; row titles 15/20 500 |
| Accent red `#FA2D48` / key `#FA586A` | configurable accent (pink default) drive `--key-rgb`; active nav icons, primary/stop actions, selected chips, slider fills, focus ring |
| White Play pill / red Sign In pill | white “Generate” / store iteration pills; red “Continue with Google” pill; pink primary actions |
| Glass sidebar + nav list | glass left rail: New Creation row, search pill, chat history rows with gliding active selection pill, active icon scale 1.08, account/menu popover, settings gear |
| Settings group + rows + switches | Settings dialog: 720px modal, 14px groups, 52dp rows, colored icon tiles, inline pill buttons, green 38×22 switches, accent swatches |
| iOS menus | Provider and Reasoning popover menus use dark glass `surface-menu`, rounded 16, subtle entrance |
| Floating player pill | glass composer + chat HUDs + floating panel toggle nut buttons; Viewport HUD uses glass cards with 16px inset alignment |
| Album lockups / shelves | landing feature cards (14px radius, white/5 fill, colored 32px icon tiles) and suggestion chips (34px pills) |
| Now playing / focus surface | 3D preview stage with glass HUD, pose panel, part info card, loading shimmer; inspect rail uses flat monochrome sections and a quiet validation state |
| Skeleton loading | immediate editor switch on session click: sidebar spinner + chat shimmer skeleton, inspect shimmer, preview loading state; composer disabled during hydration |
| Motion system | CSS spring tokens (`--spring-soft`/`--spring-hero`), Framer Motion accordion, modal fade+zoom, entrance scale 1.015, switch thumb stretch, glide hover/active pills, panel transitions 300ms |

### Chamfer component translation

- **Headings**: one hierarchy only — page 34/40 700, panel 17/22 700, row 15/20 500, section 11/14 600 uppercase .12em, caption 10/13 600 uppercase .12em.
- **Right inspector**: flat BitChord-sidebar-style list: monochrome 18px icons, active section row wash + key icon, quiet trailing counts, hairline separators, animated collapse; content-forward parts/parameters/export/code sections without coloured tile noise.
- **Settings modal**: grouped 14px cards, 52px rows with coloured app-style icon tiles, inline pill actions, green switches with stretch, accent palette (persisted), reduce-motion preference, reset actions.
- **Motion**: sidebar active pill springs between chats; section expand/collapse 260ms ease-out; modals fade+zoom; page/editor entrance scale+fade; buttons press .97; chips and cards hover softly; reduce-motion pref disables all.

---

## 9. QA checklist

Use this before shipping any screen built on this system.

### Layout & alignment
- [ ] Page content starts at the same gutter as headers and floating chrome (16px phone / 24–40px desktop).
- [ ] Every group card has equal left/right inset; header inset = card inset + 4px.
- [ ] Divider start positions equal the text column inset (52px settings, 56px numbered rows, 84px art rows).
- [ ] Icons in a vertical list share the same column and optical size.
- [ ] Floating bars are inset 16–19px and aligned with content edges.
- [ ] No horizontal clipping when the window is narrow (controls wrap/shrink; send button pinned).
- [ ] Modal/sheet contents don’t overflow at 320px width and scroll safely when taller than the viewport.

### Colour
- [ ] Chrome is monochrome; content carries colour.
- [ ] One accent colour; used on active nav icon, primary CTA, selection/slider/focus only.
- [ ] Status colours are semantic (green success, red error/destructive, yellow warning) and consistent everywhere.
- [ ] Secondary text hits at least 60% white on dark; tertiary only for non-essential metadata.
- [ ] Glass surfaces sit over content correctly with a fallback when transparency is reduced.

### Typography
- [ ] Page/section/row/body/caption sizes come from the token scale — no 11.5/12.5/13.5 drift.
- [ ] Section labels are one consistent style; panel titles match across sibling panels.
- [ ] Long titles truncate or fade; numeric values use tabular figures.
- [ ] No heading uses emphasis inconsistently (same size/weight/colour for same level).

### Components
- [ ] Primary action is a white pill; secondary actions are quiet pills/circles; danger uses red only for destructive meaning.
- [ ] Settings rows share 52px height, icon tile 24px, title 15/20, subtitle 12/15, pill actions 12/15 600.
- [ ] Switches 38×22 (or 64×28 native) with green ON, stretch on press, 44px hit area.
- [ ] Chips 34px, full radius; selected/unselected states clear.
- [ ] Search fields and inputs share one radius/fill/focus treatment.
- [ ] Every overflow action is a 28–36px circular ⋯/icon opening a context menu; menus are keyboard navigable and close on Esc/outside.
- [ ] No card inside card without a deliberate inset/contrast reason.

### Motion
- [ ] Selection pill actually glides between items on a soft spring; active icon scales subtly.
- [ ] Expand/collapse animates height/opacity; chevron rotates.
- [ ] Modals/menus animate in from their anchor/edge; exits are faster than enters.
- [ ] Switch thumb stretches on press; button presses scale 0.97–0.98.
- [ ] Skeleton shimmer 1.4s linear, exact metrics, no layout jump when content arrives.
- [ ] Reduce-motion disables spring travel, ambient loops, shimmer; reduce-transparency replaces glass.
- [ ] No animation longer than 500ms on interactive feedback; no infinite loops except live status/shimmer.

### States & accessibility
- [ ] Loading / empty / error / partial / offline states designed and reachable.
- [ ] Focus-visible ring is visible in key colour on every interactive element.
- [ ] Controls have aria-label/role/expanded/pressed; dialogs trap focus and restore on close.
- [ ] Touch targets ≥ 44px; scrollbars hidden/subtle; keyboard shortcuts work where expected.
- [ ] Text remains readable at 200% zoom; layouts reflow without overlap.

### Cross-surface
- [ ] Desktop, tablet, and phone widths verified via screenshots.
- [ ] Dark and light themes checked independently.
- [ ] All accent themes verified for contrast on buttons and tinted surfaces.
- [ ] Settings persist and survive reload (localStorage/backend).
- [ ] No console errors; build and typecheck clean.

---

## 10. Source map

### Android / Compose files that define the system

| Area | Files |
|---|---|
| Theme / typography / colour | `app/src/main/java/com/music/bitchord/ui/theme/Theme.kt`, `sharedUi/.../ui/theme/ArtworkPalette.kt`, `sharedUi/.../ui/player/MeshGradient.kt` |
| Spacing/layout/shared components | `sharedUi/.../ui/components/Common.kt`, `Skeleton.kt` (`Skeletons.kt`), `SongText.kt`, `SquirclePillShape.kt`, `SourceQualityBadge.kt` |
| Settings | `app/.../ui/screens/SettingsSheet.kt` (`SettingsGroup`, `SettingsRow`, `SettingsSubRow`, `SettingsPageTitle`, `RowDivider`), `IosSwitch.kt` |
| Navigation / chrome | `app/.../ui/components/FloatingBottomBar.kt`, `GlassNavBar.kt`, `floatingtabbar/GlassSelectionPill.kt`, `floatingtabbar/FloatingTabBar.kt`, `FrostedTopBar.kt`, `TopFadeBlur.kt`, `BottomFadeScrim.kt`, `MiniPlayer.kt`, `LiquidGlass.kt` |
| Inputs / controls | `PillSegmentedControl.kt`, `SearchField.kt`, `IosMenu.kt`, `IosSwitch.kt`, `ShelfRow.kt` |
| Pages | `sharedUi/.../ui/screens/HomeScreen.kt`, `ExploreScreen.kt`, `LibraryScreen.kt`, `SearchScreen.kt`, `SpotifyStyleLibraryPage.kt`, `TopPicksShelf.kt`, `SpeedDialShelf.kt`, `MixesScreen.kt`; `app/.../ui/screens/DetailScreen.kt`, `SettingsSheet.kt` |
| Player | `sharedUi/.../ui/player/NowPlayingScreen.kt`, `PlayerControls.kt`, `PlayerDrawer.kt`, `PlayerQueue.kt`, `PlayerLyrics.kt`, `ExpandedPlayPauseMotion.kt`, `ArtworkMeshBackdrop.kt` |
| Overlays | `IosMenu.kt`, `AccountAlerts.kt`, `UpdateAvailableDialog.kt`, `PlaylistPickerSheet.kt`, `SongActionsMenu.kt`, `HeldContextMenu.kt` |
| Haptics / settings | `app/.../ui/haptics/`, `data/settings/AppSettings.kt`, `Theme.kt` |

### Web reference (`BitChord-PC`)

- `app/src/styles/tokens.css` — measured Apple Music colour/type/motion tokens.
- `app/src/styles/global.css` — glass, artwork stroke, type utilities, keyframes.
- `docs/apple-music-dom.md` — measured layout, type scale, page anatomy.
- `app/src/components/{PageHeader,Dialog,ConfirmDialog,Menu,LiquidSwitch}.tsx` — modal/menu/switch recipes.
- `app/src/pages/settingsStyles.ts`, `app/src/pages/{SettingsPage,PlaybackSettingsPage,AccountSettingsPage}.tsx` — grouped settings rows/icon tiles/footers.
- `app/src/shell/{Sidebar,PlayerBar,Banner,AppShell}.tsx` — sidebar/glass pill/banner recipes.
- `app/src/components/music/{Lockups,TrackList,DetailHeader,SearchField,AlbumActions}.tsx` — shelf cards, rows, detail actions, suggestions.

### Key constants quick reference

- Page gutter **16dp**; bar gutter **16dp**; floating tab bar gutter **19dp**; floating bar max width **440dp**; player max **560dp** with **30dp** gutter.
- Top bar **52dp** + **12dp** content gap; floating controls **44dp**.
- Settings group inset **16dp**, radius **14dp**, row min-height **52dp**, row padding **16×12**, icon **22dp**, gap **14dp**, divider inset **52dp**.
- Chips **34dp** height, padding **16dp**, gap **8dp**.
- Shelf square card **150dp**, radius **12dp**, gap **14dp**, shelf bottom **26dp**.
- Track row **52dp** art radius **8dp**, gap **14dp**, divider inset **84dp**.
- Search field **46dp** (Android) / **38px** (web); segmented track padding **4dp**, label padding **18×9dp**.
- iOS switch **64×28dp**, thumb **40×24dp**, padding **2dp**; web compact **38×22px**, thumb **18px**.
- Nav selection spring **damping 0.72 / stiffness 320**; switch thumb **0.78 / 700**; switch stretch **1.18×** at **0.7 / 900**; button press scale **0.98** spring **900**; tab icon active scale **1.08**; nav pill STRETCH **0.16**, SQUASH **0.5**, lift **+9dp**.
- Skeleton shimmer **1400ms linear**.
- Panel transition **0.3s** `cubic-bezier(0.215,0.61,0.355,1)`; sheet enter **260ms**, exit **180ms**; modal zoom **200ms**, fade **150ms**.

---

## 11. Appendix — exact Android motion constants (source-level audit)

This appendix records the full-resolution physical constants behind the motion chapter, for teams that want to reproduce BitChord's feel precisely in React/CSS/Framer Motion or native code.

### 11.1 Liquid glass selection pill (`GlassSelectionPill.kt`)

The glass pill does **not** use Compose `spring()`; it runs a custom semi-implicit Euler loop at `dt = 1/240 s` so position, lift, deformation and glass handover share one clock.

| Channel | Stiffness | Damping | Ratio | Notes |
|---|---|---|---|---|
| Travel | 280 | 31.4 | ≈0.94 | reaches ~92% then handover |
| Lift X | 250 | 19 | ≈0.60 | under-damped, overshoots raised width |
| Lift Y | 250 | 22.1 | ≈0.70 | under-damped, overshoots raised height |
| Material | 1000 | 63.3 | ≈1.0 | glass arrives fast, sheds on landing |

- Resting size = tab cell; lifted height = row height + vertical padding + **9dp**; width scales proportionally.
- Travel position sampled each frame; acceleration over a **0.3s** window is scaled by `0.00007`, clamped to **±12%**, smoothed with response **0.18s**. Drawn size = `(w·(1+deviation), h·(1−deviation))`.
- Handover starts at travel progress **0.92**; glass τ **0.09s** on, **0.05s** return; drag follow τ **0.05s**; travel-direction τ **0.25s**.
- Lens: height `12dp × glassPresence`, amount `14dp × material`, chromatic aberration on; rim/shadow alpha `material × rimOf(presence)` where `rimOf` is 0 below `0.45` and rises to 1 at 1.
- `isFlat` flips only once all channels settle; flat pill and glass pill swap with **no crossfade** (identical picture).
- Drag: pill follows finger with τ 0.05s, clamps at ends, haptic `Tick` when rounded tab changes; release snaps to nearest tab (no velocity fling).
- Plain (non-glass) fallback: offset spring `GlassSpring(0.72, 320)`; deformation derived from remaining distance: `lag = |target-offset|/step`, `scaleX = 1 + lag·0.16`, `scaleY = 1 − lag·0.16·0.5`.
- Reduced motion snaps position, skips lift/stretch; reduce-dynamic-blur disables lens but keeps flat pill motion.

### 11.2 Floating tab bar / glass nav (`FloatingTabBar.kt`, `GlassNavBar.kt`)

- Inline/expanded tab chrome: `AnimatedContent` fade in/out; inline ↔ expanded driven by accumulated scroll with a **50dp** threshold, reset on direction reversal; tapping active tab scrolls content to top over **550ms** FastOutSlowIn.
- Tab glyphs animate `1 → 1.08` on `GlassSpring` / snap.
- Inline/expanded tab enter/exit: **150ms** keyframes — entering alpha 0 at 50% → 1 at 80%; blur 12dp at 50% → 0 at 80%; exits to alpha 0 / blur 12dp.
- Now-playing accessory press: whole pill scales `1 → 1.04` on `spring(stiffness = StiffnessMediumLow)`, no ripple; artwork width default `animateDpAsState`, base 30.4dp (16:9 for video).
- Shared elements morph the detached Search circle into the expanded tab pill (`"tabGroup"`, `"tab#…-icon"`, `"standaloneTab"`).

### 11.3 Top/bottom fades, top bar, menus

- **TopFadeBlur**: height = top bar + **16dp**, blur **24dp**, vertical EaseInOut gradient, inputScale 0.33, no tint; static scroll-edge blur (not a scroll animation).
- **BottomFadeScrim**: **180dp**; **254dp** with mini player; height animates `tween(220)`; 16-stop EaseInCubic alpha ramp of page colour.
- **FrostedTopBar**: title/divider alpha `tween(220)`; actions pill uses `animateContentSize(spring(NoBouncy, MediumLow))`; refresh puck follows pull fraction (40dp, slows to 35% rate past threshold, arc 0.8, rotate `180°·f`); avatar drag ≥28px nudges ±9px then returns with default spring.
- **IosMenu**: open `spring(NoBouncy, 600)` after two frames (+ up to 150ms settle wait); exit `tween(170, FastOutSlowIn)`. Panel scales **0.3 → 1** around the anchor corner; alpha `min(p·2.5, 1)`; scrim alpha 0.30 dark / 0.14 light. Reduced motion: no scale, open 120ms linear / exit 100ms. Rows use instant pressed wash (no ripple).
- **HeldContextMenu**: open `spring(0.72, 420)`, close `tween(230, FastOutSlowIn)`; card scales from 1 to fit scale ≤1 and translates from held-item centre; panel grows `0.55 → 1` from item-side corner; reduced: open 140ms linear / close 110ms. Scrim 0.30/0.10 (0.62/0.36 when blur reduced).

### 11.4 Player motion (`PlayerSheetMotion`, `NowPlayingScreen`, `PlayerControls`, `PlayerSkipMotion`)

- **Player sheet** open/close: critically damped `spring(NoBouncy, stiffness 195)` (~0.45s), drag tracks 1:1; release opens only if velocity ≥ **400dp/s** or past halfway; velocity injected into spring. Scrim alpha `0.32 × openFraction`; artwork flight interpolates from sheet offset (no separate animation).
- **Queue/lyrics collapse**: shared progress 420ms FastOutSlowIn; queue drag release commits at 30% travel or 450px/s flick; panel mounts after collapse and fades in 200ms.
- **Artwork pose**: portrait paused `1 → 0.86` on `spring(LowBouncy, Low)`; landscape `1` playing / `0.88` paused / `0.94` scrubbing over 500ms `cubic-bezier(.215,.61,.355,1)`; paused wins over scrubbing.
- **Skip swipe**: threshold 72dp; artwork translate = 35% of finger on `spring(MediumLow)`; committed settle 280ms `LinearOutSlowIn`; haptic SkipNext/Previous on release.
- **Now Playing layers**: hero/deck 420ms FastOutSlowIn; chrome alpha 180ms; backdrop crossfade 360ms; deck fade-in 700ms linear; Canvas dim 0→0.5 in 420ms; lyrics controls auto-hide after 5000ms idle; translate toggles fade 220ms in / 160ms out.
- **Expanded play/pause** (`ExpandedPlayPauseMotion`): phase `spring(damping 0.68, stiffness 170)`; old/new icon cross-blend smoothstep alpha, scale `0.35 → 1.08`, blur up to 16% icon width; press scale `0.90` over 100ms LinearOutSlowIn; press circle 45ms in / 100ms out, hold 85ms, diameter 1.7× glyph, alpha 0.08.
- **Skip conveyor**: 600ms cubic Hermite easing (start slope ≤2, end slope 1); front gone by 35%, settled 90%, new onset 28%; press circle hold 125ms; one pending cycle max.
- **Mini/nav play-pause**: contour morph `spring(LowBouncy, Low)`; pulse dips to 0.12 on 2500/1, returns on 322/0.68; circle hold 85ms.
- **ThinSlider**: height spring `MediumBouncy/MediumLow`; transition-window fade 500ms FastOutSlowIn; loading sheen morph 450ms (min 600ms), sheen 1000ms linear ping-pong, band 34% width; fill retract/return 450ms.
- **PlayerControls**: compact action row slides 220ms; output/party pill `animateContentSize(spring(.82, MediumLow))`; repeat/autoplay badge 180ms FastOutSlowIn scale 0.8→1; icon Crossfade 180ms; pill Crossfade 200ms; Best Part expand 280ms + fade 280ms delay 140ms (exit same shrink/fade); quality pulse 900ms 1↔0.4; Lossless shimmer 3000ms linear; marquee 26dp/s, gap 48dp, rest 5000ms, artist stagger 3000ms.
- **Mini player gestures**: horizontal swipe threshold 72dp (left next / right previous, one skip per gesture on release); upward pull wins if `|dx| < 1.5·dy`; bar lift `0.5·2·ease·(√(1+pulled/ease)−1)` with `ease=72dp`, release `spring(damping 0.65, MediumLow)`.
- **Queue**: headings 80ms out + 120ms in = 200ms with `cubic-bezier(.35,0,.65,1)` and FastOutSlowIn placement; rows enter 160ms after 40ms delay, leave 200ms; actions 80/120ms; `animateItem` fade/placement 200ms; drag direct 1:1 overlay, swap at neighbour centre, edge auto-scroll 40dp at 340dp/s; swipe-to-remove commit 45%, re-arm 36%, commit slide 180ms, snapback 220ms, return 160ms.
- **Lyrics**: shared `cubic-bezier(.41,0,.12,.99)`; settle 400ms for alpha/blur/scale/scroll; falloff `[1,.8,.7,.58,.46]` desktop / `[1,.74,.6,.48,.4,.34]` phone; blur `[0,1,1,1.7,2.4]dp`; active scale 1, inactive 0.98, pressed 0.96 (120ms vs 400ms); glow 420ms to .62 alpha; word rise 2dp; wipe feather 30dp; backing opens 400ms / closes 450ms starts 250ms early; sub-lyrics open 460ms / close 260ms FastOutSlowIn; scroll lead 350–500ms; strip line change 340ms slide 35% height + fade.
- **Onboarding**: page slide 1/3 width 420ms + fade in 320ms (100ms delay) / out 200ms; mesh drift 6s crossfade; button press scale .97 spring 900.

### 11.5 Haptics vocabulary (`Haptics.android.kt`)

Short rhythms built from `Tick` (~8ms, amp 110), `LowTick` (10ms, 95), `Click` (14ms, 210). Selected patterns:

| Event | Pattern |
|---|---|
| Tick / Tap | Tick .35 / Click .5 |
| Select | Tick .4 → Click .75 (18ms gap) |
| ToggleOn | Tick .4 → Click .9 (14ms) |
| ToggleOff | Click .75 → Tick .3 (14ms) |
| SkipNext | Tick .4 → Tick .55 (16) → Click .7 (16) |
| SkipPrevious | Click .7 → Tick .55 (16) → Tick .4 (16) |
| Resume / Pause | LowTick .5 → Click .85 (22) / Click .85 → LowTick .4 (22) |
| Expand | Tick .3 → Tick .45 (12) → Click .6 (12) |
| TrackChange | LowTick .45 → Click .6 (45) |

Gate duplicate playback haptics for 600ms; require both app settings and system haptics; no-op on desktop. Fire on meaningful thresholds, never every drag frame.

### 11.6 Reduced-motion & reduced-blur gaps to close in your own port

BitChord honours its in-app reduce-animation in nav pills/icons, segmented controls, queue/lyrics, transport, menus, player dock and most Now Playing motion; menus also check system animator scale 0. Some older components (IosSwitch, FrostedTopBar scrim, skeletons, mini-player pull spring, Home chips/logo) don't yet consult the app flag. In a new implementation, route **all** motion through the same token/reduced-motion check at the primitive level rather than per component. Keep reduced-dynamic-blur separate: swap glass for solid surfaces while retaining flat motion.

### 11.7 React/Framer conversion formulas

```ts
// damping ratio ζ → Framer damping for mass = 1:
const damping = 2 * zeta * Math.sqrt(stiffness);

selection:      { type: 'spring', stiffness: 320, damping: 2 * 0.72 * Math.sqrt(320) } // ≈25.8
segmented:      { type: 'spring', stiffness: 400, damping: 2 * 0.80 * Math.sqrt(400) } // 32
switchThumb:    { type: 'spring', stiffness: 700, damping: 2 * 0.78 * Math.sqrt(700) } // ≈41.3
switchStretch:  { type: 'spring', stiffness: 900, damping: 2 * 0.70 * Math.sqrt(900) } // 42
menuOpen:       { type: 'spring', stiffness: 600, damping: 2 * 1.0  * Math.sqrt(600) } // ≈49 (NoBouncy)
heldMenuOpen:   { type: 'spring', stiffness: 420, damping: 2 * 0.72 * Math.sqrt(420) } // ≈29.5
playerSheet:    { type: 'spring', stiffness: 195, damping: 2 * 1.0  * Math.sqrt(195) } // ≈27.9 (critical)
```

```tsx
// Glass pill in React: spring position + lag-derived deformation
const lag = Math.abs(targetX - animatedX) / stepWidth;
const scaleX = 1 + Math.min(lag, 1) * 0.16;
const scaleY = 1 - Math.min(lag, 1) * 0.08;
```

Use a dedicated motion-value loop (`useMotionValue` + `useAnimationFrame`) only for true glass deformation; everywhere else a single CSS/Framer spring is enough. Keep one spring clock per gesture family so indicator, icon and label never drift apart.

---

*End of playbook. Treat the values as a calibrated starting point: keep the relationships (scale, rhythm, contrast, motion hierarchy) and adapt the literal numbers only when your domain's content demands it.*
