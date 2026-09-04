/**
 * useScroll.js - the rail's scroll engine.
 *
 * PHASE 2. Phase 1 left the rail on the browser's own horizontal scrolling,
 * which meant a plain mouse wheel could not move it at all. This takes the
 * axis over on desktop: wheel and keys feed a virtual target, the target is
 * damped toward, and the result is written to scrollLeft once per frame.
 *
 * Three decisions worth knowing:
 *
 * 1. The rail keeps `overflow-x: auto`. Native scrolling stays the source of
 *    truth, so the scrollbar, touch, focus and scrollIntoView all keep
 *    working - this engine only drives the same number more smoothly. When
 *    something else moves the rail, the engine resynchronises instead of
 *    fighting it.
 *
 * 2. Damping is frame-rate independent: `1 - exp(-lambda * dt)` rather than a
 *    fixed per-frame fraction, so a 144Hz screen and a 60Hz screen settle in
 *    the same wall-clock time instead of the fast one feeling twice as stiff.
 *
 * 3. The loop stops when the rail settles. Nothing here runs while the page
 *    is still - no idling requestAnimationFrame.
 *
 * On mobile the rail is a vertical column and the native scroll is already
 * physical and correct, so the engine only observes it and reports position.
 *
 * The frame loop itself lives in core/ticker.js, shared with phase 3.
 */

import { subscribe } from '../core/ticker.js';

/* Damping rate in 1/s. 15 gives a 67ms time constant: 95% of any move is
   done in 200ms. For comparison a per-frame lerp of 0.1 - the usual default
   in this kind of scroll - is a 158ms constant, more than twice as floaty. */
const LAMBDA = 15;

/* Below half a pixel the rail has arrived: an exponential never truly
   reaches its target, and chasing the last fraction of a pixel would keep
   requestAnimationFrame alive for a third of a second after the motion has
   visibly stopped. */
const EPSILON = 0.5;

/* a wheel notch reported in lines rather than pixels */
const LINE_HEIGHT = 16;

/* how much of the rail a Page key travels */
const PAGE = 0.82;

export function createRailScroll(rail, { onUpdate, onWrap } = {}) {
  const desktop = matchMedia('(min-width: 901px)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  let target = 0;
  let current = 0;
  let written = 0;
  let release = null;
  let live = false;

  /* px/s, signed. Phase 4 reads this: a lens throws more colour the faster
     what it is looking at moves. */
  let velocity = 0;
  let stamp = 0;

  /* The width of ONE copy of the eight pieces. The rail holds three of
     them, and the reader is kept inside the middle one: cross either edge
     and both the position and the target shift by exactly one copy, which
     is invisible because what is on screen either side of that seam is the
     same content. Zero means the rail has ends, as it did before. */
  let loopWidth = 0;

  /* drag */
  let dragging = false;
  let dragTravel = 0;
  let dragX = 0;
  let dragTime = 0;
  let dragEnded = 0;
  let captured = 0;

  const horizontal = () => desktop.matches;
  const max = () =>
    horizontal()
      ? Math.max(0, rail.scrollWidth - rail.clientWidth)
      : Math.max(0, rail.scrollHeight - rail.clientHeight);

  const read = () => (horizontal() ? rail.scrollLeft : rail.scrollTop);

  function write(value) {
    written = value;
    if (horizontal()) rail.scrollLeft = value;
    else rail.scrollTop = value;
  }

  function emit() {
    onUpdate?.(current, max(), velocity);
  }

  /* --- the loop ------------------------------------------------------- */

  /** keep the reader inside the middle copy; the seam is unobservable */
  function wrap() {
    if (!loopWidth) return;
    let shift = 0;
    while (current + shift >= loopWidth * 2) shift -= loopWidth;
    while (current + shift < loopWidth) shift += loopWidth;
    if (shift) {
      current += shift;
      target += shift;

      /* THE SEAM IS ONLY UNOBSERVABLE TO THINGS THAT KNOW ABOUT IT.

         Every element in the rail is about to move by the opposite of this
         in a single step, and anything following those elements has to be
         told, or it reads the jump as real motion and reacts to it. The
         scene does exactly that: its planes damp toward their elements, so
         they run a fixed distance behind while the rail is moving, and a
         plane arriving from the next copy would otherwise start with no
         lag at all - which lurches the whole composition forward by
         however far behind it was. Reported in SCREEN terms, because that
         is what the follower cares about: this is how far everything just
         moved. */
      onWrap?.(-shift);
    }
  }

  function tick(dt) {
    const was = current;
    current += (target - current) * (1 - Math.exp(-LAMBDA * dt));
    velocity = dt > 0 ? (current - was) / dt : 0;
    wrap();

    if (Math.abs(target - current) < EPSILON) {
      current = target;
      velocity = 0;
      write(current);
      emit();
      stop();
      return;
    }

    write(current);
    emit();
  }

  function run() {
    if (!release) release = subscribe(tick);
  }

  function stop() {
    if (release) {
      release();
      release = null;
    }
  }

  /** move the target, clamped to the rail, and start the loop if needed */
  function push(delta) {
    target = loopWidth ? target + delta : Math.max(0, Math.min(max(), target + delta));

    if (still.matches) {
      current = target;
      wrap();
      write(current);
      emit();
      return;
    }
    run();
  }

  function jump(value) {
    target = loopWidth ? value : Math.max(0, Math.min(max(), value));
    if (still.matches) {
      current = target;
      write(current);
      emit();
      return;
    }
    run();
  }

  /* --- input ---------------------------------------------------------- */

  /** the dominant axis of a wheel event, normalised to pixels */
  function wheelPixels(e) {
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (e.deltaMode === 1) return d * LINE_HEIGHT;
    if (e.deltaMode === 2) return d * rail.clientWidth;
    return d;
  }

  function onWheel(e) {
    if (!live || !horizontal()) return;
    if (e.ctrlKey) return; // leave browser zoom alone

    const delta = wheelPixels(e);
    if (!delta) return;

    /* Only claim the gesture while the rail can still travel, so the page
       and the browser's own back-gesture keep their behaviour at the ends. */
    if ((delta < 0 && target <= 0) || (delta > 0 && target >= max())) return;

    e.preventDefault();
    push(delta);
  }

  function onKey(e) {
    if (!live || e.metaKey || e.ctrlKey || e.altKey) return;

    const span = horizontal() ? rail.clientWidth : rail.clientHeight;
    const step = span * 0.22;
    let delta = 0;

    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        delta = step;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        delta = -step;
        break;
      case 'PageDown':
        delta = span * PAGE;
        break;
      case 'PageUp':
        delta = -span * PAGE;
        break;
      case 'Home':
        e.preventDefault();
        jump(0);
        return;
      case 'End':
        e.preventDefault();
        jump(max());
        return;
      default:
        return;
    }

    e.preventDefault();
    push(delta);
  }

  /**
   * Something other than this engine moved the rail - touch, a scrollbar
   * drag, or the browser scrolling a focused link into view. Adopt the new
   * position rather than yanking it back.
   */
  function onScroll() {
    const actual = read();
    /* only an in-flight frame of ours can be mistaken for our own write;
       once the loop has stopped, every scroll event is somebody else's */
    if (release && Math.abs(actual - written) < 1.5) return;

    /* a native scroll - touch, a scrollbar drag - carries its own speed,
       which the damped loop never sees */
    const now = performance.now();
    const elapsed = (now - stamp) / 1000;
    velocity = elapsed > 0 && elapsed < 0.25 ? (actual - current) / elapsed : 0;
    stamp = now;

    target = actual;
    current = actual;
    written = actual;

    /* A touch drag, or anything else that moves the rail rather than asking
       this engine to, lands here - and a looping rail has to be wrapped
       wherever it is set, not only where this engine set it. Without this
       the reader walks straight out of the middle copy and eventually into
       the real end of the third one, which is the single place the rail has
       an edge at all. */
    wrap();
    if (current !== actual) write(current);

    emit();
  }

  function onResize() {
    /* Clamping to the ends is right for a rail that has ends. A looping one
       does not - clamping it drags the reader to a boundary that only
       exists in the maths, so it is wrapped back into the middle copy
       instead. */
    target = loopWidth
      ? target
      : Math.max(0, Math.min(max(), target));
    current = target;
    wrap();
    write(current);
    emit();
  }


  /* --- drag ------------------------------------------------------------
     A rail you can only reach with a wheel is a rail half the people
     looking at it cannot move. Dragging is the same gesture the touch
     screen already had, given to the mouse: the content follows the hand
     exactly while the button is down, and is thrown when it lets go.
     -------------------------------------------------------------------- */

  /* px of movement before a press stops being a click and becomes a drag */
  const DRAG_SLOP = 6;

  /* how much of the hand's speed carries on after it lets go, in seconds */
  const FLING = 0.14;

  function onDown(e) {
    if (!live || e.button !== 0 || e.ctrlKey) return;

    /* Adopt whatever the rail is actually showing before taking it over.
       A scroll event is asynchronous, so if anything else moved the rail in
       the same tick the engine's own position is still the old one, and the
       drag would start by teleporting the difference. */
    current = read();
    target = current;

    dragging = true;
    dragTravel = 0;
    dragX = horizontal() ? e.clientX : e.clientY;
    dragTime = performance.now();

    /* Capture is NOT taken here. Capturing on every press redirects the
       pointer stream to the rail, and the click that a plain press-and-
       release produces then lands on the rail instead of the link the
       reader aimed at - which is how a drag gesture quietly breaks every
       click in the gallery. It is taken below, once this is actually a
       drag and there is no click left to protect. */
  }

  function onDrag(e) {
    if (!dragging) return;

    const at = horizontal() ? e.clientX : e.clientY;
    const delta = dragX - at;
    dragX = at;
    dragTravel += Math.abs(delta);

    const now = performance.now();
    const dt = (now - dragTime) / 1000;
    dragTime = now;
    if (dt > 0 && dt < 0.2) velocity = delta / dt;

    if (dragTravel < DRAG_SLOP) return;

    if (!captured) {
      captured = e.pointerId;
      /* Capture throws if the pointer is no longer active, and an
         exception here would abandon the rest of the gesture. It is a
         convenience - the drag works without it - so it is never allowed
         to take the handler down with it. */
      try {
        rail.setPointerCapture?.(e.pointerId);
      } catch {
        /* carry on uncaptured */
      }
    }

    /* the content tracks the hand exactly - no damping while held, or it
       feels like dragging something through water */
    e.preventDefault();
    target += delta;
    current = target;
    wrap();
    write(current);
    emit();
  }

  function onUp(e) {
    if (!dragging) return;
    dragging = false;

    if (captured) {
      try {
        rail.releasePointerCapture?.(captured);
      } catch {
        /* already gone */
      }
      captured = 0;
    }

    if (dragTravel >= DRAG_SLOP) {
      dragEnded = performance.now();
      push(velocity * FLING);
    }
  }

  /**
   * A drag that ended on a link must not also open it.
   *
   * This used to be a class, which was a bug: a drag does not always
   * produce a click, so the class could survive the gesture and swallow
   * the NEXT press - after one drag, the gallery stopped opening at all.
   * A timestamp cannot get stuck, because it expires on its own.
   */
  function onClick(e) {
    if (performance.now() - dragEnded < 220) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  /* the belt to the CSS braces: even with -webkit-user-drag off, a nested
     element can still raise dragstart, and one dragstart ends the gesture */
  rail.addEventListener('dragstart', (e) => e.preventDefault());
  rail.addEventListener('pointerdown', onDown);
  rail.addEventListener('pointermove', onDrag);
  rail.addEventListener('pointerup', onUp);
  rail.addEventListener('pointercancel', onUp);
  rail.addEventListener('click', onClick, true);

  /* --- lifecycle ------------------------------------------------------ */

  rail.addEventListener('wheel', onWheel, { passive: false });
  rail.addEventListener('keydown', onKey);
  rail.addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onResize);

  return {
    /** Featured turns the engine on; Full has nothing to drive. */
    set live(value) {
      live = value;
      if (value) onResize();
    },
    get live() {
      return live;
    },
    get position() {
      return current;
    },
    get velocity() {
      return velocity;
    },
    get max() {
      return max();
    },
    get horizontal() {
      return horizontal();
    },

    /** ease a project to the middle of the rail instead of snapping to it */
    toElement(el) {
      if (!el) return;
      if (horizontal()) {
        jump(el.offsetLeft - (rail.clientWidth - el.offsetWidth) / 2);
      } else {
        jump(el.offsetTop - (rail.clientHeight - el.offsetHeight) / 2);
      }
    },

    reset() {
      target = loopWidth;
      current = loopWidth;
      write(current);
      emit();
    },

    /** the width of one copy of the set; 0 gives the rail ends again */
    set loop(width) {
      const next = width || 0;

      if (!next) {
        loopWidth = 0;
        return;
      }

      /* Keep the reader where they were in the cycle rather than putting
         them back at the start of it.

         This is re-set on every resize, and a resize is not only somebody
         dragging the window: it fires when the browser's own scrollbar
         appears, on every zoom step, and when a phone retracts its address
         bar. Parking the reader at the beginning each time is a teleport
         out of a rail whose whole point is that it does not have a
         beginning. The fraction is the right thing to hold on to, because
         the layout scales with the window and the position does not. */
      const where = loopWidth ? (current - loopWidth) / loopWidth : 0;
      loopWidth = next;
      current = loopWidth * (1 + where);
      target = current;
      wrap();
      write(current);
      emit();
    },
    get loop() {
      return loopWidth;
    },

    /** how far through one cycle the reader is, 0..1 */
    get cycle() {
      return loopWidth ? ((current - loopWidth) / loopWidth + 1) % 1 : 0;
    },

    /** re-measure after a layout change, then repaint the depth pass */
    refresh: onResize,

    destroy() {
      stop();
      rail.removeEventListener('pointerdown', onDown);
      rail.removeEventListener('pointermove', onDrag);
      rail.removeEventListener('pointerup', onUp);
      rail.removeEventListener('pointercancel', onUp);
      rail.removeEventListener('click', onClick, true);
      rail.removeEventListener('wheel', onWheel);
      rail.removeEventListener('keydown', onKey);
      rail.removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
    },
  };
}
