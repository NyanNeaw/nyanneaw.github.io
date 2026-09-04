# The interaction layer — a brief for review

This document describes one subsystem of a personal portfolio site. It is written
to be read by someone with no access to the repository, so the load-bearing code
is quoted inline. **What I want back is criticism**: correctness bugs, performance
traps, accessibility gaps, and places where the design is more complicated than the
problem deserves. There is a list of specific open questions at the end, but do not
feel bound by it.

---

## 1. Context

**Stack:** React 19.2, TypeScript 6.0, Vite 8.2, GSAP 3.15. No other runtime
dependencies. No Tailwind, no component library, no animation library other than
GSAP. This is deliberate, not an oversight.

**The site** is a five-section portfolio: Home, About, Certificates, Contact, and
Projects. Projects is a separate Vite entry — a vanilla-JS WebGL gallery built
earlier — that ships its own bundle under `/projects/`.

**The problem this subsystem solves.** The WebGL gallery is highly tactile: pieces
lean toward the cursor, a preview card trails the pointer, a damped virtual scroll
drives the rail, and chromatic aberration is thrown through a simulated lens
proportional to rail speed. The React site next to it was, by comparison, static —
CSS `:hover` and nothing else. The brief was: *"make the whole site have the same
interactive level as the projects tab."*

So the gallery's interaction architecture was ported to React rather than
reimplemented from scratch, and extended where the two surfaces differ (the gallery
scrolls horizontally on a virtual rail; the site scrolls vertically and natively).

**Scale of the change:** 5 new files, ~900 lines including comments.

| File | Lines | Role |
|---|---:|---|
| `src/motion/useHoverField.ts` | 239 | pieces lean toward the cursor |
| `src/motion/useMagnetic.ts` | 216 | pills pull before the cursor arrives |
| `src/motion/useViewportField.ts` | 202 | scroll parallax + speed/progress meter |
| `src/motion/useReveal.ts` | 96 | staggered arrival on scroll |
| `src/site/CursorCue.tsx` | 140 | one card that trails the pointer |
| `src/styles/interaction.css` | 305 | what all of the above *means* visually |

Pre-existing and unchanged: `src/motion/ticker.ts` (35), `useCursorField.ts` (234,
used by the intro sequence), `useReducedMotion.ts` (22).

---

## 2. The organising rule

> **JS writes numbers. CSS decides what they mean.**

No hook knows what a card looks like. A hook writes CSS custom properties — `--hx`,
`--hl`, `--p`, `--mo` — and a stylesheet decides whether that becomes eight pixels
of lean, one hairline of brightness, or nothing at all.

This is why the same three hooks drive a photograph, a timeline row, a filter chip
and a certificate tile without any of them carrying a per-component special case,
and why turning an effect off is a stylesheet edit rather than a code path.

Three consequences worth stating explicitly, because they are the reason the
architecture is shaped this way:

1. **Nothing writes `transform` from JavaScript.** GSAP owns `transform` on some of
   these elements (the intro sequence). If a hook wrote `el.style.transform` it
   would be overwritten sixty times a second. CSS composes instead.
2. **Every property has a fallback in its `var()`.** A page with JS disabled, a
   phone with no hovering cursor, and a reader who asked for reduced motion all
   land on the same still page — not a broken one, and not one waiting for a number
   that is never coming.
3. **Transform and opacity only.** Nothing in the interaction layer can cause a
   layout.

---

## 3. The shared frame loop

Everything damps through one loop, which already existed for the intro:

```ts
// src/motion/ticker.ts  (pre-existing, unchanged)
import gsap from 'gsap';

/**
 * Frame-rate independent damping. A fixed fraction per frame settles in half
 * the wall-clock time on a 120Hz screen as on a 60Hz one; this settles in
 * the same time on both. `lambda` is a rate in 1/s, so the time constant is
 * 1/lambda.
 */
export const damp = (current: number, target: number, lambda: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-lambda * dt));

/**
 * Run `fn(dt)` every frame until the returned function is called. `dt` is in
 * seconds and clamped, so a backgrounded tab coming back does not teleport
 * everything across the screen on its first frame.
 */
export function subscribe(fn: (dt: number) => void): () => void {
  const wrapped = (_time: number, deltaMs: number) => {
    fn(Math.min(0.064, deltaMs / 1000) || 0.016);
  };
  gsap.ticker.add(wrapped);
  return () => gsap.ticker.remove(wrapped);
}
```

Two rules the whole layer obeys:

- **One rAF for the entire page.** GSAP already owns one. Two loops would mean two
  clocks that disagree about `dt` and two chances to leave one running after the
  thing it was driving is gone.
- **A loop unsubscribes the moment its motion arrives.** Nothing idles at zero for
  the life of the page. This is verified — see §7.

---

## 4. The four hooks

### 4.1 `useHoverField` — pieces lean toward the cursor

A piece leans toward the pointer in proportion to where the pointer sits inside it,
rises out of the page on Z, and slides its media the *other* way. The disagreement
between a frame and the picture inside it is what reads as depth rather than as a
hover state.

Constants:

```ts
const LEAN   = 10;      // px of lean at full strength
const RISE   = 26;      // px of Z
const SLIDE  = 2.6;     // % of the media's own frame, against the lean
const LAMBDA = 10;      // 100ms time constant
const REST   = 0.0008;  // below this the motion has arrived
```

Properties written: `--hx --hy --hz --hl` on the piece, `--hmx --hmy` on the media.
`--hl` is a plain 0..1 "how lit is this" number, so CSS can raise a border or an
accent tick off the same state the geometry uses.

**Bound by delegation**, not per element:

```ts
const onMove = (e: PointerEvent) => {
  const el = (e.target as Element | null)?.closest<HTMLElement>(selector) ?? null;
  if (el !== hot) { drop(hot); hot = el; }
  if (el) {
    // one rect read per move, on the one element under the cursor
    const r = el.getBoundingClientRect();
    if (r.width && r.height) {
      const p = pieceFor(el);
      p.tx = clamp1(((e.clientX - r.left) / r.width) * 2 - 1);
      p.ty = clamp1(((e.clientY - r.top) / r.height) * 2 - 1);
      p.ts = 1;
    }
  }
  wake();
};
```

The reason is the certificate grid: pressing a filter chip replaces every tile under
it, and rebinding six listeners on every keystroke is work nobody asked for. One
listener on the section survives the whole grid being swapped.

**Live pieces are kept in a `Map` and dropped when they come home:**

```ts
if (done) {
  p.x = p.tx; p.y = p.ty; p.s = p.ts;
  /* a piece that has come all the way back is not a piece any more */
  if (p.ts === 0) { clear(p); live.delete(p.el); }
  else { write(p); }
} else {
  moving = true;
  write(p);
}
```

So hovering one card never costs style writes for the five sitting still, and after
the pointer leaves, the inline properties are *removed* rather than set to zero.

Focus is wired too (`focusin`/`focusout` on the root), lighting the piece straight
on rather than leaning. This came from an earlier bug in the intro where
`:focus-visible` lit only the CSS half of an effect and focus and hover disagreed
about whether a thing was raised.

**Applied to:** certificate tiles (strength 1, media `.card__img`), About timeline
rows and skill clusters (strength 0.5), Contact direct links (strength 0.55).

Text blocks get half strength deliberately: a paragraph that leans as far as a
photograph reads as loose, so most of their response is spent on *brightness*
instead of travel — the body copy comes up out of the dim as the cursor nears, and
the tick on the timeline rail lights for the row you are reading.

Form fields deliberately do **not** respond. A text field that leans while you are
trying to click into it is harder to use than one that sits still.

### 4.2 `useMagnetic` — pills answer before you reach them

The hover field can only respond once the cursor is already on a piece. That is
right for something the size of a photograph and wrong for something the size of a
32px chip: by the time you are over it you have already committed, and a response
that arrives then is a `:hover` wearing a costume.

So this one measures **distance to the rectangle**, not to its centre, and starts
pulling a reach before the cursor arrives:

```ts
const REACH  = 104;  // px beyond the pill's own edge
const PULL   = 9;    // px it travels at maximum
const LAMBDA = 12;   // 83ms — quicker than the hover field
const REST   = 0.0006;

const aim = (px: number, py: number) => {
  for (const m of magnets) {
    /* distance from the point to the rectangle, zero inside it */
    const dx = Math.max(m.left - px, 0, px - m.right);
    const dy = Math.max(m.top - py, 0, py - m.bottom);
    const dist = Math.hypot(dx, dy);

    if (dist > REACH) { m.tx = m.ty = m.tn = 0; continue; }

    const near = 1 - dist / REACH;
    /* squared, so the pull is nearly nothing at the edge of the reach and
       concentrated where the cursor is actually heading */
    const fall = near * near;
    const cx = (m.left + m.right) / 2;
    const cy = (m.top + m.bottom) / 2;
    const ox = px - cx, oy = py - cy;
    const len = Math.hypot(ox, oy) || 1;

    m.tx = (ox / len) * fall;
    m.ty = (oy / len) * fall;
    m.tn = fall;
  }
};
```

Distance-to-rect rather than distance-to-centre means a wide button and a small chip
both begin to answer at the same distance from the thing you are actually aiming at.

Properties written: `--mx --my --mo`. Rects are **cached** and re-read lazily:

```ts
/* the page moving under a cached rect is the one thing that invalidates it;
   consumed lazily on the next move rather than eagerly here */
const invalidate = () => { stale = true; };
window.addEventListener('scroll', invalidate, { passive: true });
window.addEventListener('resize', invalidate);
```

Reading twelve rects on every `pointermove` would be twelve forced layouts a frame
for a decoration.

**Applied to:** every `[data-magnetic]` on the page — nav links, the nav wordmark,
CTA buttons, filter chips, the footer link, the form submit. Collected once per
route (one field for the whole page, re-collected on navigation, because the cursor
does not know where a section ends and neither should the thing that answers it).

### 4.3 `useViewportField` — parallax and the meter

Two jobs, one loop.

**Parallax.** Every `[data-parallax]` element gets `--p`: its own position through
the viewport, from −1 (entering at the bottom), through 0 (dead centre), to +1
(leaving at the top). CSS multiplies that by a per-element `--depth`, so how far a
thing travels is a decision made next to the thing it moves.

**Speed.** How fast the page is moving, damped, as `--speed`, alongside `--progress`
for a hairline under the nav.

```ts
const SPEED_LAMBDA = 6;     // 167ms — slow enough to read as momentum
const FAST = 2400;          // px/s that counts as fast
const REST = 0.004;
```

Two decisions worth challenging:

*No element's rect is read during the loop.* Position is cached in **document**
coordinates the moment an element enters view, so a frame is arithmetic and style
writes and nothing else:

```ts
const place = (el: HTMLElement): Layer => {
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight || 1;
  return {
    el,
    mid: r.top + window.scrollY + r.height / 2,
    span: (r.height + vh) / 2 || 1,
    last: 2,
  };
};
```

Reading a rect off an element this loop is currently moving would feed its own
output back in.

*`--speed` and `--progress` are written on one small element, not on `:root`.* An
inherited custom property changing on the root invalidates style for every
descendant that reads it, sixty times a second. The meter is four nodes.

Writes are also quantised, so a settled page stops writing entirely:

```ts
const q = Math.round(p * 500) / 500;
if (q !== layer.last) { layer.last = q; layer.el.style.setProperty('--p', q.toFixed(3)); moving = true; }
```

Only elements currently in view are computed, via an `IntersectionObserver` with
`rootMargin: '12% 0px 12% 0px'`. Six cards below the fold cost nothing until they
are near — the same bargain the gallery makes about pieces off the side of the rail.

**Applied to:** the home photograph, certificate tiles (`--p` inherits from the tile
to the picture inside it), timeline rows (the year drifts against its entry, so a
row has two speeds inside it).

### 4.4 `useReveal` — arrival

Blocks come up as they cross into view: a fade and eighteen pixels, staggered by
position among their siblings.

**The stagger index is computed from the DOM, not written into the markup.** An
index in JSX is a number that has to be kept correct by hand forever, and the answer
is already there — an element's place among the other revealing children of its own
parent:

```ts
const seen = new Map<Element, number>();
for (const el of blocks) {
  const parent = el.parentElement ?? root;
  const i = seen.get(parent) ?? 0;
  seen.set(parent, i + 1);
  el.style.setProperty('--reveal-i', String(i));
}
```

**The hidden state belongs to CSS, not to JS.** If JavaScript hid these on mount,
the first paint would show them, the effect would hide them, and the reader would
watch the page flinch. So the rest state lives in the stylesheet, scoped to
`.is-live` — a class React puts on the shell as it renders — and it is switched off
entirely under `prefers-reduced-motion`. Nothing is ever hidden by a rule that has
no counterpart coming to undo it.

**Arrival travels on the `translate` property, not on `transform`:**

```css
.is-live [data-reveal] {
  opacity: 0;
  translate: 0 18px;
  transition: opacity 620ms var(--ease-out), translate 620ms var(--ease-out);
  transition-delay: calc(var(--reveal-i, 0) * 70ms);
}
.is-live [data-reveal].is-in { opacity: 1; translate: none; }
```

A card both arrives *and* answers the cursor, and `transform` already belongs to the
hover field. The individual transform properties compose with `transform` instead of
replacing it, so the two never argue and neither has to know the other exists.

**Things do not leave again on the way back up.** Once a block has arrived it is
unobserved and never watched again. Content that flickers out from under the reader
is a page that has mistaken motion for life.

---

## 5. Where the numbers become pictures

All of `src/styles/interaction.css`. Representative rules:

```css
/* the pieces that answer the cursor */
.card, .rail__row, .cluster, .contact__direct dd a {
  transform: translate3d(var(--hx, 0px), var(--hy, 0px), var(--hz, 0px));
}

/* Depth needs somewhere to be seen from. The perspective origin is the
   container's own centre, so pieces at the edges of a wall turn away from the
   middle of it — the whole reason to use perspective rather than fake the rise
   with a scale. */
.certs__grid, .about__skills, .rail { perspective: 1400px; }

/* the lit number, spent on a border */
.card {
  border-color: color-mix(in srgb, var(--accent-lit) calc(var(--hl, 0) * 100%), var(--line));
}

/* the media slides against the lean and parallaxes on scroll, in one transform */
.card__img {
  transform:
    translate3d(var(--hmx, 0%), calc(var(--hmy, 0%) + var(--p, 0) * var(--depth, 1) * -2.2%), 0)
    scale(1.1);
}

/* magnetism */
[data-magnetic] {
  transform: translate3d(var(--mx, 0px), var(--my, 0px), 0) scale(var(--ms, 1));
}

/* A per-frame value cannot be transitioned: every write would start a new 420ms
   journey and the pill would smear along behind the cursor a third of a second
   late. Colour still transitions; position is driven. */
.btn[data-magnetic] {
  transition: border-color var(--dur-fast) var(--ease-out),
              color var(--dur-fast) var(--ease-out);
}

/* the physical push on click, composed with wherever the magnet has it */
.btn:active {
  --ms: 0.985;
  transform: translate3d(var(--mx, 0px), var(--my, 0px), 0) scale(0.985);
}
```

And the still page, which is the whole point of the fallbacks:

```css
@media (prefers-reduced-motion: reduce) {
  .is-live [data-reveal], .is-live [data-reveal].is-in {
    opacity: 1; translate: none; transition: none;
  }
  .card__img, .home__photo img, .rail__year, .btn[data-magnetic] .btn__arrow {
    transform: none;
  }
  .cue { display: none; }
}

@media (hover: none) {
  .cue { display: none; }
  .certs__grid, .about__skills, .rail { perspective: none; }
}
```

---

## 6. Gating

Every hook declines to run, at the top of its effect, when any of these hold:

```ts
if (!root || !active || reduced) return;
if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
```

- `active` is false while the site's cinematic intro still owns the screen, so
  nothing arrives behind the doors and nothing answers a cursor the reader cannot
  see yet.
- `reduced` comes from `useReducedMotion()`, which reads `matchMedia`
  **synchronously on first render** so the very first paint is already correct, and
  subscribes to `change` afterwards.
- `(hover: hover) and (pointer: fine)` — a real cursor, not a finger pretending to
  be one.

The CSS `@media` blocks in §5 duplicate this at the presentation layer. That
duplication is intentional (belt and braces for a JS failure) but it is one of the
things I would like a second opinion on — see Q7.

Accessibility position: **everything here is decoration in the strict sense.** The
cursor cue is `aria-hidden` and pointer-transparent. Every certificate tile is a
`<button>` that opens a real modal dialog (Escape closes, focus moves in and back
out to the originating tile, body scroll locked). Nothing — no title, category,
year, or link — is reachable only by hovering.

---

## 7. What was measured

Headless Chromium via Playwright, 1440×900 unless stated.

| Measurement | Result |
|---|---|
| Full pointer sweep across the certificate wall (60 moves, sinusoidal) | median **16.7ms**, p95 16.8ms, worst 16.8ms, **0 frames over 50ms** |
| Intro sequence, unregressed after the change | 584 frames, median **16.7ms**, worst 33.4ms, 0 over 50ms |
| Style writes over 2s on a still page (MutationObserver on a card and the nav) | **`[]` — zero** |
| Magnet response by distance from a chip's edge | 140px → property unset; 70px → `--mo` 0.107; 30px → 0.504; on it → 0.997 |
| Hover field cleanup after the pointer leaves | inline properties **removed**, computed transform back to identity |
| Horizontal overflow at 1600 / 1280 / 1024 / 768 / 390 | none |
| Every `[data-reveal]` block arrives, all five widths, after scrolling to the end | yes |
| Touch emulation (390×844, `hasTouch`) | cue not in the layout, `perspective: none`, tiles all arrive, tap still opens the viewer |
| Reduced motion | no cue rendered, hover writes nothing, everything visible, no transitions |
| Console errors, all routes | none |
| Production build | clean; main bundle 324.47 kB (109.48 kB gzip), CSS 22.58 kB (5.51 kB gzip) |

**Caveat on these numbers, stated because it matters:** headless Chromium here uses
SwiftShader (software rasterisation). A 16.7ms median means the main thread is not
the bottleneck, which is the thing being tested — but it is *not* evidence about GPU
compositing cost on real hardware. Compositor-thread cost of `perspective` on three
grid containers is specifically unmeasured.

### Three bugs found and fixed during verification

1. **A scaled card image covered its own caption.** The picture is scaled past its
   frame so the counter-slide and parallax have somewhere to travel; `overflow:
   hidden` on the *card* clipped at the card boundary, which let the image grow
   over the caption below it. Fixed by giving the picture its own clipping frame
   element that owns the aspect ratio.
2. **Two rows lit red at once on the timeline.** The rail's first row carried a
   permanent red tick as a "most recent" marker. Now that hover owns red, a
   permanently red row reads as a stuck hover state. The marker moved to the year
   (brought up out of the dim instead), so red means exactly one thing on that page.
3. **Jump past a block and it stayed hidden forever.** With a symmetric
   `rootMargin`, a reader who jumps rather than scrolls — End key, a restored scroll
   position, a fragment link — lands with blocks now *above* the viewport. Those
   never fired: they went from not-intersecting below to not-intersecting above in
   one frame, with no state change to report. Fixed by opening the top edge all the
   way out (`rootMargin: '100000px 0px -7% 0px'`), which makes "has reached the
   line" a one-way door.

---

## 8. Known gaps, stated before you find them

These are real and unresolved. I would rather name them than have them read as
oversights.

- **Magnetic rect cache invalidates on `scroll` and `resize` only.** A layout shift
  from another cause — a late-loading image above a button, a font swap, a
  collapsible opening — leaves the cached rects stale until the next scroll. A
  `ResizeObserver` on the root would close this. It has not been done.
- **The viewer's "Verify" button is never magnetic.** Magnets are collected once per
  route, and the modal renders later. It falls back to a plain `:hover`, which is
  correct but inconsistent.
- **`perspective` on grid containers is unmeasured on real GPU hardware.** See the
  caveat in §7.
- **Three `pointermove` listeners fire on the certificates route** — the site-level
  magnetic field, the section-level hover field, and the cursor cue. Each does its
  own work per event. Measured fine, but it is three where one delegated dispatcher
  could serve all three.
- **`color-mix()` in a per-frame-updated property.** `--hl` changes every frame and
  feeds `color-mix()` for border and text colour. This is a style recalculation per
  frame on those elements, not just a composite. It measured fine; I do not know
  whether it *should* have.
- **React StrictMode double-invokes effects in development.** Cleanups are written
  to be idempotent and it behaves, but it has not been stress-tested.
- **No unit tests.** Verification is end-to-end via Playwright harnesses. The damping
  maths and the distance-to-rect maths are both pure functions and both untested.

---

## 9. Questions I would most like answered

1. **Delegation vs. per-element binding.** `useHoverField` calls
   `getBoundingClientRect()` on one element per `pointermove`. `pointermove` can
   fire at pointer-poll rate (>60Hz on many mice). Is one forced layout per event
   acceptable, or should the rect be cached like `useMagnetic` does — and if cached,
   what invalidates it correctly without a `ResizeObserver` on everything?

2. **`color-mix()` driven by a per-frame custom property.** Is this a real cost
   worth avoiding? The alternative I considered was animating the `opacity` of an
   absolutely-positioned pseudo-element border, which is compositor-only but adds a
   node and a stacking context per card. Which is actually better?

3. **`rootMargin: '100000px 0px -7% 0px'`** to make arrival a one-way door. It
   works and the intent is clear, but a magic 100000 is a smell. Is there a cleaner
   idiom for "reveal once, and treat 'already scrolled past' as revealed"?

4. **Damping constants.** LAMBDA 10 (hover, 100ms), 12 (magnets, 83ms), 13 (cursor
   cue, 77ms), 6 (scroll speed, 167ms). These were tuned by feel, not derived. Is
   there a principled relationship they should hold — e.g. should the follower
   always be slower than the thing it follows, and by how much?

5. **The magnetic falloff is `near²`.** Chosen so the pull is nearly nothing at the
   edge of the reach and concentrated where the cursor is heading. Is a squared
   falloff right, or would a smoothstep / cubic feel better at a 104px reach?

6. **Two owners for one element's motion.** Arrival uses `translate`, the hover
   field uses `transform`, and they compose. This works, but it means an element's
   final position is the product of two systems that cannot see each other. Is that
   a design worth keeping, or a bug waiting for a third system?

7. **JS gating and CSS gating duplicate each other** (§6). Hooks bail on
   `prefers-reduced-motion` *and* the stylesheet neutralises the rest states. Is the
   redundancy defensible as robustness, or is it two places to forget to update?

8. **Is any of this too much?** The honest question. The gallery it is imitating is
   a WebGL piece where tactility *is* the content. This is a portfolio where the
   content is text and images. Which of these effects earn their place, and which
   would a good designer cut?

---

## 10. What I deliberately did not do

The site owner offered four libraries: Kokonut UI, Motion (`motion.dev`), anime.js,
and Bklit. None were used, for these reasons:

- **Motion and anime.js** are animation engines, and the project already has one
  (GSAP), with an existing cinematic intro built on it. Two engines means two rAF
  loops and two clocks that disagree about `dt` — precisely the thing §3 exists to
  prevent.
- **Kokonut UI** is Tailwind + shadcn components. The project has its own token
  system and a documented shape rule; adopting a component library would mean
  rebuilding the design system around theirs.
- **Bklit** is analytics, which is a separate question from interactivity.

If a reviewer thinks one of these would genuinely produce a better result than the
hand-rolled version — particularly Motion's spring physics versus the exponential
damping in §3 — that is a conclusion I would want to hear, with the reasoning.
