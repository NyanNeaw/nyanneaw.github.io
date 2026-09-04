/**
 * depth.js - scroll-linked spatial movement.
 *
 * PHASE 2. Every value here is a pure function of one number: how far the
 * rail has travelled. Nothing animates on its own, nothing loops, nothing
 * moves unless the user moves it.
 *
 * The depth model is taken from the composition rather than invented on top
 * of it. Phase 1 already prints each piece at its own size; that size is
 * read here as distance. A piece printed large is near, so it travels
 * slightly faster than the rail. A piece printed small is far, so it lags.
 * The eight pieces stop being a row that slides as one object and become a
 * field with pieces at different distances in it.
 *
 * Four scroll-linked properties, all subtle, all composed into a single
 * transform by CSS so this file never clobbers the arrangement Phase 1 set:
 *
 *   --px   parallax along the rail, signed by nearness
 *   --py   a slight lift as a piece reaches the middle
 *   --s    a slight scale as a piece reaches the middle
 *   --ry   the turn onto the arc: the eight pieces sit on the inside of a
 *          cylinder with the reader at its axis, so each one faces the
 *          middle rather than facing straight out of the screen
 *   --tz   how far round that cylinder it has fallen back
 *   --dim  aerial perspective: pieces away from the middle sit back
 *   --mx   the artwork drifts inside its own frame, so the frame reads as
 *          a window onto something deeper rather than a printed rectangle
 *
 * Geometry is measured once per layout, never per frame, so the loop does
 * no work that forces the browser to recalculate layout.
 */

/* travel difference between the nearest and farthest piece, in px */
const PARALLAX = 30;

/* how far a piece lifts as it reaches the middle, in px */
const LIFT = 14;

/* How much a piece grows as it reaches the middle. Small now: the
   perspective does most of this on its own, and doubling up on it made the
   centre piece bloom. */
const SWELL = 0.01;

/* How far a piece turns to face the middle of the arc, in degrees at one
   viewport from centre. The pieces sit on the inside of a cylinder with the
   reader at its axis, so a piece to the right turns its right edge away. */
const CURVE = 30;

/* and how far round that cylinder it has travelled, in px */
const RECEDE = 240;

/* past this a piece is edge-on and unreadable, so the turn stops */
const CURVE_MAX = 46;

/* how far back the pieces at the edges of the view sit, 0..1 */
const RECESSION = 0.3;

/* artwork drift inside the frame, in % of the frame - the artwork is
   printed at MEDIA_ZOOM so this can never expose an edge */
const MEDIA_DRIFT = 5.2;
const MEDIA_ZOOM = 1.13;

/* the width, in rail-widths, over which a piece falls fully back */
const FALLOFF = 1.15;

/**
 * Nearness, 0..1, derived from the size Phase 1 prints each piece at.
 * Exported because phase 3 scales the cursor response by the same number:
 * a piece that is near enough to outrun the rail should also be the piece
 * that answers the cursor most, or the two readings of depth disagree.
 */
export function nearnessOf(items) {
  const scales = items.map((el) => el.project.scale);
  const lo = Math.min(...scales);
  const hi = Math.max(...scales);
  return items.map((el) =>
    hi === lo ? 0.5 : (el.project.scale - lo) / (hi - lo)
  );
}

export function createDepth(items, rail, plate) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 901px)');

  let base = [];
  let plateBase = null;
  let span = 1;
  let enabled = false;

  /* nearness, 0..1, from the printed size Phase 1 gave each piece */
  const nearness = nearnessOf(items);

  /* last written values, so a settled rail writes nothing at all */
  const memo = items.map(() => ({}));

  /* What the pass worked out about each piece this frame. Phase 4 reads it
     rather than recomputing the same geometry a second time - there is one
     description of where a piece is, and everything downstream shares it. */
  const readings = items.map((el) => ({
    el,
    media: el.media,
    c: 0,
    ry: 0,
  }));

  const horizontal = () => desktop.matches;

  /** cache every geometry read; nothing below this line touches layout */
  function measure() {
    span = (horizontal() ? rail.clientWidth : rail.clientHeight) || 1;

    base = items.map((el) => ({
      el,
      img: el.media,
      start: horizontal() ? el.offsetLeft : el.offsetTop,
      size: horizontal() ? el.offsetWidth : el.offsetHeight,
    }));

    plateBase = plate
      ? {
          el: plate,
          start: horizontal() ? plate.offsetLeft : plate.offsetTop,
          size: horizontal() ? plate.offsetWidth : plate.offsetHeight,
        }
      : null;
  }

  /** set a custom property only when it has actually changed */
  function put(el, store, prop, value) {
    if (store[prop] === value) return;
    store[prop] = value;
    el.style.setProperty(prop, value);
  }

  /**
   * Apply the field at a scroll position.
   * `c` is a piece's distance from the middle of the view, in view-widths:
   * 0 dead centre, negative behind, positive ahead.
   */
  function apply(scroll) {
    if (!enabled || !base.length) return;

    const middle = span / 2;
    const flat = still.matches;
    const wide = horizontal();

    for (let i = 0; i < base.length; i++) {
      const { el, img, start, size } = base[i];
      const store = memo[i];

      const c = (start + size / 2 - scroll - middle) / span;
      const away = Math.min(1, Math.abs(c) / 0.9);
      const centre = 1 - away;

      readings[i].c = c;
      readings[i].ry = 0;

      if (flat) {
        put(el, store, '--px', '0px');
        put(el, store, '--py', '0px');
        put(el, store, '--s', '1');
        put(el, store, '--dim', '0');
        put(el, store, '--ry', '0deg');
        put(el, store, '--tz', '0px');
        if (img) put(img, store, '--mx', '0%');
        continue;
      }

      /* A piece's screen position works out as
             middle + distance * (1 + spread * PARALLAX / span)
         so a positive spread widens its travel and a negative one narrows
         it. Near pieces therefore cover more ground than far ones across
         the same scroll, which is what makes the rail read as a field with
         depth rather than one sheet sliding past. */
      const spread = (nearness[i] - 0.5) * 2;
      const px = wide ? spread * c * PARALLAX : 0;
      const py = wide ? -centre * LIFT : 0;
      const s = wide ? 1 + centre * SWELL : 1;
      const dim = Math.min(1, Math.abs(c) / FALLOFF) * RECESSION;

      /* the arc. A piece turns to face the axis the reader is standing on,
         and falls back around the cylinder as it does - which is why the
         recession goes with the square of the distance rather than with it */
      const ry = wide
        ? Math.max(-CURVE_MAX, Math.min(CURVE_MAX, -c * CURVE))
        : 0;
      const tz = wide ? -Math.min(1.8, c * c) * RECEDE : 0;

      put(el, store, '--px', px.toFixed(2) + 'px');
      put(el, store, '--py', py.toFixed(2) + 'px');
      put(el, store, '--s', s.toFixed(4));
      put(el, store, '--dim', dim.toFixed(3));
      put(el, store, '--ry', ry.toFixed(2) + 'deg');
      put(el, store, '--tz', tz.toFixed(1) + 'px');
      readings[i].ry = ry;

      if (img) {
        const drift = -c * MEDIA_DRIFT;
        const clamped = Math.max(-MEDIA_DRIFT, Math.min(MEDIA_DRIFT, drift));
        put(img, store, wide ? '--mx' : '--my', clamped.toFixed(2) + '%');
      }
    }

    /* the opening plate is the farthest thing in the field, so it lags most */
    if (plateBase && !flat && wide) {
      const { el, start, size } = plateBase;
      const c = (start + size / 2 - scroll - middle) / span;
      el.style.setProperty('--px', (c * PARALLAX * 0.8).toFixed(2) + 'px');
    }
  }

  /** hand every piece back to Phase 1's static composition */
  function clear() {
    for (let i = 0; i < items.length; i++) {
      const el = items[i];
      const store = memo[i];
      for (const prop of ['--px', '--py', '--s', '--dim', '--ry', '--tz']) {
        el.style.removeProperty(prop);
        delete store[prop];
      }
      if (el.media) {
        el.media.style.removeProperty('--mx');
        el.media.style.removeProperty('--my');
        delete store['--mx'];
        delete store['--my'];
      }
    }
    if (plate) plate.style.removeProperty('--px');
  }

  return {
    get zoom() {
      return MEDIA_ZOOM;
    },
    /** where every piece is, as of the last apply() */
    get readings() {
      return readings;
    },
    set enabled(value) {
      enabled = value;
      if (value) measure();
      else clear();
    },
    get enabled() {
      return enabled;
    },
    measure,
    apply,
    clear,
  };
}
