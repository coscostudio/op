# Outside Perspective — Claude Code Guidance

This repo builds custom JavaScript/TypeScript features for the **Outside Perspective** Webflow site.

- **Webflow site:** Outside Perspective
- **Staging domain:** https://op-web-329358.webflow.io/
- **Stack:** TypeScript + esbuild, bundled and served to Webflow via `<script>` tag

The UI, DOM structure, and responsive CSS live entirely in Webflow. This repo handles complex logic only.

---

## Core Rules

### 1. Fix Issues at Source in Webflow First
If an issue is layout, styling, visibility, or HTML structure — do **not** write JavaScript workarounds here. Instead, tell the user what to change natively in Webflow (settings to click, HTML to modify in the builder).

### 2. Handle CSS Globally in Webflow
Provide base CSS directly so the user can paste it into the `.global-styles` custom code embed in Webflow. Do **not** use JS inline styles (`element.style.width = '100%'`) for static layout. Only use JS for styling when it strictly requires dynamic calculation (e.g. scroll progress interpolation) that CSS cannot handle.

### 3. Keep Repo Code Focused on Logic
This repo is for: complex logic, data integrations, state management, and advanced interactivity (GSAP animations, hls.js streaming, Lenis/smooothy scrolling). Leave HTML structure and responsive CSS to Webflow.

---

## Dev Workflow

```bash
pnpm dev      # Build + local server at http://localhost:3000 with live reload
pnpm build    # Production build → dist/
pnpm lint     # ESLint + Prettier check
pnpm check    # TypeScript type check (no emit)
```

During development, load scripts in Webflow via:
```html
<script defer src="http://localhost:3000/index.js"></script>
```

For production, point to the built `dist/index.js` hosted wherever the project deploys.

---

## Project Structure

```
src/
  index.ts                    # Orchestrator — Webflow.push, patchMainWrapperCSS, barba.init + global hooks
  features/
    barbaTransitions.ts       # Barba transition definition (fade leave/enter/once, updateBodyTheme, patchMainWrapperCSS)
    barbaViews.ts             # Barba view lifecycle hooks for all namespaces (home, about, work, cases)
    loopSlider.ts             # Infinite scroll slider with Lenis smooth scroll, scale/blur focus FX
    videoPlayer.ts            # HLS.js video player for .home-project-card elements
    nav.ts                    # Nav w--current state sync after barba page transitions
    samePageLinks.ts          # Same-page link clicks scroll to top instead of a full reload
  utils/
    entrance.ts               # Shared page-entrance stagger (hideForEntrance / playEntrance)
    hlsQuality.ts             # Shared hls.js quality config + rendition caps
bin/
  build.js                    # esbuild config (entry points, dev server, live reload)
  dev-tunnel.js               # Dev tunnel helper
  live-reload.js              # Live reload injection for dev
dist/                         # Production build output (gitignored)
```

### Path Alias
`$utils/*` → `src/utils/*`

---

## Key Features

### Barba.js page transitions (`src/features/barbaTransitions.ts`, `src/features/barbaViews.ts`, `src/index.ts`)

**Architecture:** `index.ts` is the orchestrator only. `barbaTransitions.ts` owns the generic fade transition. `barbaViews.ts` owns all namespace-specific lifecycle hooks.

**Transition (`barbaTransitions.ts`):**
- Sequential (non-sync): leave (0.35s) completes before enter (0.4s) — old container removed before `beforeEnter` fires
- `updateBodyTheme(namespace)` adds/removes `.dark` combo class on `body` during `beforeEnter` (screen is blank — no flash). Currently: `about` → `.dark`, all others → light
- `patchMainWrapperCSS()` strips `display:none` or `opacity:0 !important` Webflow injects on `.main-wrapper` — called once on init
- Persistent nav (`.logo-container`, `.nav`, `.nav-wrapper-mobile`) revealed once on hard load via `once` hook
- `gsap.set(container, { opacity: 0 })` in `beforeEnter` guarantees the container is hidden regardless of whether the CSS rule loaded

**Views (`barbaViews.ts`) — namespaces:**
Page entrances share `src/utils/entrance.ts` (`hideForEntrance` in `beforeEnter`, `playEntrance` in `afterEnter`): `opacity 0→1`, `y: 16→0`, 0.45s `power2.out`, 0.07s stagger, in the order the selectors are listed. They start on `waitForPageReveal()` (introSequence) — 0.25s after the intro overlay starts its 0.62s fade (hard load), immediately on barba navs. The hard-load `once` container fade also starts there and isn't awaited, because barba only runs views' `afterEnter` after `once` resolves.
- `home`: fan wheel init in `beforeEnter` (cards hidden), `revealHomeFanWheel()` fades all WebGL cards in together once the intro overlay is fully gone (`waitForIntro`): adds `.is-revealed` to the stage, and CSS transitions on the canvas (opacity 0.5s + a rise from `clamp(40px, 8vh, 80px)` below over 0.75s; short, because a slow drift gets lost next to the entry spin; no rise on touch devices (`(hover: none) and (pointer: coarse)`), where it looked glitchy on iPhone; injected styles) run on the compositor so it stays smooth while the card streams start. Alongside, an entry spin (`CONFIG.entrySpin*`: +2.6 rad/s on top of idle, `power3.out` to 0 over 2.4s ≈ a quarter turn) makes it look freshly flicked; cancelled by drag/scroll spin/featured slider, off for reduced motion. No per-card stagger or rise in WebGL (they stuttered on busy frames and were too much motion on mobile); `.home-blurb-v3` + `.section_about-video` stagger alongside
- `about`: staggers blurb, services title, each `.service-card`, statement/video, featured heading, each featured card. Theme handled by transition
- `work`: staggers `.worklist-item` (list) or grid cards (`GRID_ITEM_SELECTOR`), then `initWorkView`
- `cases`: hero media (`.case-hero-video`) fades on its own (0.8s, no y); hero copy, sound toggle and `.case-hero-heading` children stagger
- `404`: staggers each child of `.notfound_content` (label, h1, links). Webflow page uses the same shell as About/Work (`page-wrapper[data-barba=wrapper]` > Global Styles, `nav-unified`, `main.main-wrapper[data-barba=container]` > `.notfound-main` + `footer 2`) but no `intro` instance, so all `waitFor*` promises resolve immediately. Usually reached by a hard load (barba falls back to a full navigation when a fetch fails); its nav/links leave via barba.

**`.home-blurb` special handling:**
`.home-blurb` is `position:fixed` + `mix-blend-mode:difference` + `transition: opacity 0.2s`. Animating the parent container's opacity creates a compositing stacking context — the blend mode only resolves globally when the parent reaches `opacity:1`, causing the element to visually "pop". Fix: GSAP sets it to `opacity:0` in `beforeEnter` and fades it in independently in `afterEnter` after the container is at `opacity:1`.

**Required CSS in Webflow `.global-styles` embed:**
```css
[data-barba="container"] { opacity: 0; }
.main-wrapper { opacity: 0; }
.logo-container, .nav, .nav-wrapper-mobile { opacity: 0; }
```
`[data-barba="container"]` ensures the incoming container is invisible the moment barba inserts it into the DOM (before any JS hooks run). Without it, new page content flashes in during the leave fade.

**Status bar / page background (nav.ts `syncChromeTheme`):** sets `html[data-chrome="dark"|"light"]` from the nav's own state — `cases`: dark while the logo is light over the hero, light once the logo switches to primary (`isActiveBg`); `about`: always dark; everything else light. Enabled via `enableChromeThemeSync()` at `waitForIntroFadeOut()` (until then head CSS `html:not([data-chrome])` keeps body + intro dark). `.global-styles` maps the attribute to html/body `background-color` (0.62s `power3.in` transition to match the intro fade). In iOS Safari 26+ this only shows at scroll position 0 and in overscroll bounce areas — once scrolled, the status bar shows the page content underneath.

**Pages must set** `data-barba-namespace` on their barba container: `home`, `about`, `work`, `cases`, `404`

### homeFanWheel (`src/features/homeFanWheel.ts`)
three.js "fan wheel" hero on the home page. In `section` layout (content below the hero), scroll input is split between the page and the wheel:
- **Scrolling down always moves the page** (wheel, trackpad, touch). Scrolling up (only at `scrollY ≈ 0`), left or right spins the wheel, as do pointer/touch circular drags. When the page is scrolled, vertical input is never intercepted.
- Vertical wheel/trackpad spin is side-aware, like a drag at the pointer: scrolling up = dragging down, so it turns one way right of the wheel's centre and the other way left of it (`getWheelSpinDelta`). The side is locked per gesture; within `CONFIG.wheelSideDeadzonePx` of the centre line the previous side is kept. Horizontal scrolling and touch/pointer circular drags are unchanged.
- Wheel mode is locked per gesture (`CONFIG.wheelGestureGapMs`), so trackpad momentum from a page scroll that reaches the top keeps scrolling the page rather than grabbing the wheel.
- Touch: `.home-fan-wheel__interaction` is `touch-action: pan-y` (native scroll by default). The first move of a touch decides ownership. Finger-up, or any vertical move once scrolled, stays native. A sideways start, or finger-down at the top, is claimed by the wheel via a non-passive `touchmove` `preventDefault`.
- Featured slider: only horizontal input navigates it (sideways wheel/trackpad scrolls, horizontal drags), at any scroll position. Horizontal wheel events are always claimed so the ends don't trigger browser back/forward. Vertical wheel and touch input always scroll the page. (Locked layout keeps the old any-axis wheel behavior.)
- `prefers-reduced-motion`: wheel scroll is never captured (drags still spin). `locked` layout keeps capturing all wheel input (nothing to scroll to).
- No global smooth-scroll lib; page scroll is native.
- **Media loading order on a hard load (intro first impression):** the intro video downloads alone first (capped at 720p, `INTRO_VIDEO_MAX_SHORT_SIDE`; it's frosted-glass blurred throughout). `waitForIntroVideo()` (intro ready or its 1.2s timeout) gates the fan wheel posters and page-video buffering (`videoPlayer` hls `autoStartLoad: false`); the fan wheel's ~10 HLS streams wait for `waitForIntroFadeOut()`. Before this, ~11 MB (10 streams at 1080p + posters) raced the intro video, so the intro never got its video and hls.js then dropped the cards to 240p.
- Posters decode off the main thread (`ImageBitmapLoader`; stored upside down, flipped back via negative `repeat.y` in `applyTextureCover`) and upload one per frame (`posterQueue`). `<img>` posters decoded synchronously inside the WebGL upload (30–480ms frames). `applyTextureCover` must not set `needsUpdate` (that re-uploads the texture). Cards without media yet show a flat `--base-color-brand--dark-accent` fill.

### workView (`src/features/workView.ts`)
Manages the three list/grid UI modes on the Work page.
- Default view is `grid` (`DEFAULT_VIEW_MODE`); the visitor's pick persists in `sessionStorage['work-view-mode']`.
- `list-expanded` is disabled (`EXPANDED_VIEW_ENABLED = false`) until every row has expand media: a stored value falls back to `list`, the toggle click is a no-op, and `.global-styles` hides `.view-toggle[viewtrigger="list-expanded"]`.
- Grid cards are `.workgrid > .w-dyn-item` (Webflow class `.top-projects-card`), via `GRID_ITEM_SELECTOR`.
- Handles transitions between `list`, `list-expanded`, and `grid` views by cross-fading `.component-worklist` and `.component-workgrid`.
- Enforces strict tween cancellation using `gsap.killTweensOf()` and `overwrite: 'auto'` on all visibility animations to prevent conflicting GSAP states during rapid UI mode toggles or item hovers.
- Provides a fixed, mouse-following custom cursor card for the `list` view using `gsap.quickTo()`.
- Cursor card media: the row's "Image - Hero" (bound as the background of the collapsed `.worklist-expand .work-media-embed`) is shown on its own for rows without a video, and as the poster under the video while the stream starts. The card is only revealed once the image is decoded or the video is playing; rows with neither stay hidden. Hover images are preloaded after init (hover devices only), two at a time in list order; a hovered row jumps the queue.

### samePageLinks (`src/features/samePageLinks.ts`)
Barba 2.10 bails on a link to the current URL without `preventDefault` (no `self` transition), so the browser did a full reload (logo/footer on home, Work on /work, a case's own card in its featured list). A capture-phase document click listener catches plain left clicks on same-path links (same origin + pathname + search, no hash) and instead closes the mobile drawer and smooth-scrolls to the top (instant for reduced motion). Modifier/middle clicks, `target`, `download`, `data-barba-prevent` and `#hash` links are left alone.

### nav (`src/features/nav.ts`)
`updateNavCurrentState(href?)` sets `w--current` + `aria-current="page"` on every `<a>` whose pathname matches. Webflow only sets these on hard load. Called in `barba.hooks.before` with the next URL (the active pill switches as the leave fade starts) and again in `after`. Current-page pill styling lives in Webflow (the `.nav-link-2` Current state).

**Nav pill hover (`.nav-link-2`) must not transition `background-color`.** In Chrome it drew stray frames of the previous color (hover → base → hover on hover-in, the reverse on hover-out), even though `:hover`, computed styles and `transitionrun` all changed exactly once. Not caused by repo JS, Webflow CSS or extensions: it reproduced in a clean profile and with `--disable-features=CompositeBGColorAnimation`. Fix: the pill keeps its native light background, `border-radius`, `overflow: hidden` and `position: relative` (Webflow style panel). Without `position: relative`, the overscanning layer sizes itself to `.nav-unified` and darkens the whole nav bar. The label `.nav-link-2-text` is `position: relative; z-index: 2`. In `.global-styles` (all pill hover/current styles live there, none in the style panel) a dark `::before` overscans the pill (`inset: -2px`, `z-index: 1`, between background and label) and fades `opacity`. The pill's own clip gives it the rounded edge. A layer with the same radius sitting exactly on the background let the light background bleed through the anti-aliased edge as a pale fringe. Once the layer is fully in (`.w--current` / `:hover`), the pill's own background switches to `transparent` (`transition: background-color 0s .2s`), and back instantly on the way out (`0s`), so at rest there's a single background and smooth edges. The faint edge during the 0.2s fade itself is an accepted trade-off. Every single-background `background-color` fade glitched when the user tested it (2026-11-30): on the pill, on a clipped `::before`, with the text-color transition moved to the label, and with `will-change: transform`. Don't retry those. Use the same pattern for other hover background fades that glitch.

Home logo condense (`shouldCondense`): after scrolling `HOME_CONDENSE_VIEWPORT_FRACTION` (15%) of the viewport height, capped at half the page's scrollable distance. The home page is barely taller than a desktop viewport, so the old trigger (`#home-2` reaching the logo) was unreachable there (1200×800 scrolls 607px; it needed 762px).

`expandNavLogoForTransition()` runs in `barba.hooks.before`: every page opens at the top with the full logo, so a condensed logo expands during the leave fade (same 0.52s / ease) while the main thread is idle — starting it at the scroll reset put it on top of the home fan wheel's init (~300ms blocked) and it rendered as a jump cut. The logo shape is held full until `updateNavPageState()`; the text color keeps following the page underneath.

`ensureNavVisible()` is a no-op while `isIntroActive()` (introSequence): the intro overlay is transparent, so scroll/resize updates during the intro (scroll restoration, iOS toolbar resizes on reload) must not reveal the nav — the barba `once` hook fades it in after the intro.

### caseSlider (`src/features/caseSlider.ts`)
Finite drag sliders on case pages (`.slider` > `.case-slider-wrapper` > `.slide-w`; every slide gets the same `translateX`). Own implementation — smooothy was dropped here because its drag eased ~300ms behind the pointer at ~1.8× speed, so near the ends the slider kept moving after the hand stopped or briefly went the wrong way after a reversal (and its `destroy()` never removed its window listeners).
- Drag (mouse/touch) is 1:1 with the pointer. Past either end: iOS-style rubber band (give tops out at 30% of the slider width), springs back on release.
- Release keeps the drag velocity and glides (exponential settle, `SETTLE_RATE`; glide distance = velocity / rate, so it starts at the release speed), clamped to the ends. Pressing during a glide/spring catches it in place.
- Touch: first 6px decide the axis — sideways drags the slider (non-passive `touchmove` only attached while that touch is down), vertical leaves the page scroll native.
- Horizontal wheel: trackpad-sized deltas apply 1:1, mouse-wheel notches ease; always claimed so the ends don't trigger back/forward. Vertical wheel is left to the page.
- `mousedown` is `preventDefault`ed (+ `selectstart`/`dragstart`): no selection highlight in Safari. Clicks after a drag are suppressed.
- `.global-styles` needs `-webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent` on `.case-slider-wrapper` (Safari ignores unprefixed `user-select`; iOS otherwise flashes a gray tap overlay).

### loopSlider (`src/features/loopSlider.ts`)
Infinite-scroll slider driven by Lenis smooth scroll. Supports:
- CSS class selectors with `data-loop-slider="*"` attribute overrides for flexible Webflow targeting
- Per-slide scale + blur + opacity focus effects based on viewport visibility
- Active slide detail sync (title, subtitle, services list) to `.activeitem-*` elements in the DOM
- `data-loop-slider-snap` body attribute to snap to targets on initial load
- Respects `prefers-reduced-motion`
- Exposes `initLoopSlider`, `destroyLoopSlider`, `remeasureLoopSlider` for barba lifecycle hooks

**Webflow selectors used:**
- Root: `.loop-slider-wrapper`, `.slider-section`
- Items: `.slide`, `.slide-w`
- Content: `.home-project-card`
- Active title target: `.list-title-normal`, `.list-title-super`
- Active services: `.activeitem-services-list`

### caseHeroSound (`src/features/caseHeroSound.ts`)
Mute/unmute switch for case study hero videos (`cases` namespace), per Figma "sound-toggle". Built in the Webflow case template; JS only wires state.
- Toggle is looked up inside the hero, then in the surrounding `.section_case-header` (Webflow currently wraps it in `.case-sound-toggle-wrapper` — absolute, `100svh`, pointer-events none — so it sits above iOS Safari's floating toolbar).
- Mobile hero sizing (Webflow, small breakpoint): `.component-case-header-top` is `calc(100lvh + 4rem)`. In iOS 26/27 Safari the layout viewport never extends under the status bar or the floating toolbar (`viewport-fit=cover` has no effect, safe-area insets read 0); there's a ~58px strip below `100lvh` on every tested iPhone, so the hero overshoots it. iOS Safari 26+ never paints `position: fixed` content in the strip under its floating toolbar (only in-flow/absolute content), so the intro overlay and its blurred video layer are `position: absolute` on all screens, pinned at the current scroll position (scroll is locked during the intro; re-pinned on resize/scroll) — see `prepareIntroOverlay`. Phones and touch tablets (`pointer: coarse` or ≤767px) also overscan it (`100dvh + 14rem`, centred); desktop keeps an exact viewport-sized box.
- Markup inside `.component-case-header-top`: `.case-sound-toggle[data-video-sound="toggle"]` > `.case-sound-indicator[data-video-sound="indicator"]` (sliding active bg, absolute, behind) + two `.case-sound-btn` with `data-video-sound="mute"` / `"unmute"`, each holding a `.case-sound-icon` SVG embed (stroke `currentColor`).
- Indicator is moved with GSAP `x` (travel = unmute.offsetLeft - mute.offsetLeft). A ResizeObserver on the toggle + buttons re-snaps it when the travel changes (breakpoint button sizes, or the toggle being hidden until `.is-available`). Tap a side, drag the indicator (snaps to nearest side), or Enter/Space/arrow keys.
- JS classes: wrapper `.is-available` (video confirmed to have audio via `watchVideoAudio`), `.is-sound-on`, `.is-dragging`; `.is-active` on the button matching the state.
- Preference persists for the session in `sessionStorage['op:video-sound']`. Restored on the next case video with audio (barba nav or reload) after `waitForIntroFadeOut()`: probes autoplay without touching the video (`getAutoplayPolicy` in Firefox; otherwise a throwaway AudioContext — Chrome creates it 'suspended' and flips to 'running' a beat later only if allowed, so wait for `statechange` up to 400ms). If allowed: unmute at volume 0, `play()`, fade up 0.6s; then watch 1s for a browser-initiated `pause` (Chrome/Safari let `play()` resolve, then pause a disallowed unmuted video → frozen frame) and fall back to muted playback. If blocked: stay muted, keep the pref. Never unmutes on unrelated clicks. Clicks fade in 0.35s / out 0.3s. Don't gate on `navigator.userActivation.hasBeenActive` (false after a same-origin reload even when Chrome allows sound).
- `.global-styles` hides the toggle until `.is-available` and sets `touch-action: pan-y` + `user-select: none` for dragging.

### caseHeroOverlay (`src/features/caseHeroOverlay.ts`)
iOS/iPadOS Safari 26+ tints the status bar from fixed/sticky elements touching the top edge, so the sticky case-hero title block (`.case-hero-overlay-sticky`) turned the otherwise see-through status bar opaque once the end of the hero pushed it up to the edge. While being pushed, a sticky element moves 1:1 with the page, so 32px into the push (well clear of the edge) it's switched to `position: relative` at the identical spot and then scrolls natively under the see-through status bar; scrolling back up it's switched back to sticky 16px before its stuck position (both hand-offs are inside the push, so there's no visual jump). Re-measures on resize. Init/destroy in the `cases` view.

### hlsQuality (`src/utils/hlsQuality.ts`)
Shared hls.js quality setup used by every HLS player (videoPlayer, homeFanWheel, workView ×2, introSequence): spread `HLS_QUALITY_CONFIG` into `new Hls({...})` and call `applyHlsQuality(hls, video, opts)`.
- **hls.js Web Worker:** `bin/build.js` aliases `hls.js` → `hls.js/dist/hls.js` (UMD). The package's default ESM build (`hls.mjs`) ships without its worker, so with no `workerPath` hls.js silently transmuxed every MPEG-TS segment on the main thread: 20–45ms per segment on a 4×-throttled phone profile, which stalled the fan wheel entrance while its ~10 streams fetched their first segments (worst frame 117–124ms → 34–41ms with the worker). Keep the alias if hls.js is upgraded; one worker is shared by all players.
- `abrEwmaDefaultEstimate: 12 Mbps` so the first segment is already ~1080p. hls.js' default (0.5 Mbps) opened on 240p/360p, and since loops replay buffered segments, every loop started blurry. hls.js measures real throughput after the first segment, so slow connections still adapt later segments.
- Renditions above 1440p (by short side, so vertical cuts count the same) are removed (`hls.removeLevel`) at MANIFEST_PARSED; 1080p for videos with `matchElementSize: false` (fan wheel, intro). With the element-size cap, 1440p is only fetched for large/hi-DPI boxes (e.g. full-bleed hero on a retina laptop or 1440p monitor); 1080p monitors and phones stay at 1080p.
- `matchElementSize` (default on) caps ABR to what the element needs for `object-fit: cover`: required width = max(boxW, boxH × aspect) × DPR (max 2), 10% tolerance, re-checked on resize. Don't use hls.js' `capLevelToPlayerSize` — it picks the first rendition that's wide *or* tall enough, which caps a portrait phone hero to 480p. Off for the fan wheel (WebGL texture) and the intro (grows from a circle to full screen).
- Re-fetching a low-quality opening on loop (flush + refetch) was tried and dropped: it caused stalls and buffer gaps.

### videoPlayer (`src/features/videoPlayer.ts`)
**Vertical (9:16) cuts:** a page video can set `data-src-vertical` (case hero embed, bound to the CMS "Video Link - Case Hero - Vertical - 9x16" field; empty = none). It's used only when `(max-width: 600px) and (max-aspect-ratio: 3/4)` matches (phone portrait, Slide Over, skinny desktop windows; portrait tablets at 744px+ keep the landscape cut). Crossing the threshold swaps the source live (new hls instance, restarts from the top, keeps muted/sound state; `VIDEO_SOURCE_CHANGE_EVENT` lets `watchVideoAudio` re-attach). `hlsQuality`'s rendition cap compares the short side, so vertical renditions (e.g. 720×1280) aren't dropped.
**Resume after the page was hidden:** on `visibilitychange` → visible (and `pageshow` from bfcache), every managed video that should be playing is restarted. If the browser refuses to resume it with sound, it falls back to muted so the frame never freezes (caseHeroSound listens for `volumechange` and flips the toggle to muted, keeping the session preference). If it still isn't advancing 1.5s later, the stream is kicked (`hls.recoverMediaError()` + `startLoad`, or `video.load()` for native).
Autoplaying page videos (`initPageVideoPlayers`) buffer immediately but only start on `waitForIntroFadeOut()` (introSequence) — on a hard load they begin as the intro overlay starts fading; on barba navs the promise is already resolved. `waitForIntro()` by contrast resolves when the overlay is fully gone.
Initialises HLS.js (or native HLS on Safari) for `video.project-media` elements inside `.home-project-card`. Falls back to standard `<video>` for non-HLS sources. Reads URL from `data-src` or `src`.

---

## Dependencies

| Package | Purpose |
|---|---|
| `@barba/core` | Client-side page transitions (SPA navigation) |
| `gsap` | GSAP animations — crossfade transitions, opacity/position tweens |
| `hls.js` | HLS video streaming |
| `lenis` | Smooth scroll for loopSlider |
| `smooothy` | Smooth scroll (currently unused — case sliders have their own implementation) |
| `@finsweet/ts-utils` | Webflow utilities (publish date, etc.) |

---

## Commits
Do **not** add Claude or Anthropic as a co-author on any commits.
