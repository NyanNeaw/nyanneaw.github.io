/**
 * useInteraction.js - hover and cursor response.
 *
 * PHASE 3. Two things live here, and both are damped through the shared
 * ticker so they share one frame loop with the rail.
 *
 *   createHoverField  the pieces in Featured answer the cursor
 *   createFollower    something tracks the cursor with lag
 *
 * The rule the whole phase is built on: a piece answers the cursor in
 * proportion to how near it already is. Phase 2 decided nearness from the
 * size Phase 1 prints each piece at, and phase 3 reuses that exact number,
 * so a large near piece is tactile and a small far one is nearly inert.
 * Reading depth twice and getting the same answer is what makes the field
 * feel like a space rather than a pile of independent effects.
 *
 * Everything here is an enhancement and nothing here is load-bearing. It is
 * gated on a device that actually has a hovering cursor, it is switched off
 * entirely under prefers-reduced-motion, and no title, category, year or
 * link is reachable only by hovering.
 */

import { subscribe, damp } from '../core/ticker.js';

/* a real cursor, not a finger pretending to be one */
const fine = matchMedia('(hover: hover) and (pointer: fine)');
const still = matchMedia('(prefers-reduced-motion: reduce)');

export const canHover = () => fine.matches && !still.matches;

/* how far a piece leans toward the cursor, in px, at maximum nearness */
const LEAN = 11;

/* how much a piece grows under the cursor, at maximum nearness */
const RISE = 0.022;

/* how far the artwork slides against the lean, in % of the frame */
const SLIDE = 1.9;

/* damping rate for the lean: 100ms, quick enough to feel connected to the
   hand without snapping hard enough to look like a hover state */
const LEAN_LAMBDA = 10;

/* below this the motion has arrived and the loop can be given up */
const REST = 0.0004;

/**
 * The pieces in Featured lean toward the cursor.
 *
 * Writes its own custom properties (--hx --hy --hs, and --hmx on the
 * artwork) rather than the ones phase 2 owns, so CSS composes the two and
 * neither phase can overwrite the other.
 */
export function createHoverField(items, nearness) {
  const state = items.map(() => ({
    x: 0, y: 0, s: 0,      // current
    tx: 0, ty: 0, ts: 0,   // target
    dirty: false,          // has anything to write
  }));

  let release = null;
  let enabled = false;

  function wake() {
    if (!release) release = subscribe(frame);
  }

  function frame(dt) {
    let moving = false;

    for (let i = 0; i < items.length; i++) {
      const s = state[i];

      s.x = damp(s.x, s.tx, LEAN_LAMBDA, dt);
      s.y = damp(s.y, s.ty, LEAN_LAMBDA, dt);
      s.s = damp(s.s, s.ts, LEAN_LAMBDA, dt);

      const done =
        Math.abs(s.x - s.tx) < REST &&
        Math.abs(s.y - s.ty) < REST &&
        Math.abs(s.s - s.ts) < REST;

      /* Only a piece that is actually going somewhere is written. Hovering
         one piece must not cost eight style writes a frame for the seven
         that are sitting still. */
      if (done) {
        if (s.dirty) {
          s.x = s.tx;
          s.y = s.ty;
          s.s = s.ts;
          write(i);
          s.dirty = false;
        }
      } else {
        moving = true;
        s.dirty = true;
        write(i);
      }
    }

    if (!moving) {
      release();
      release = null;
    }
  }

  function write(i) {
    const el = items[i];
    const s = state[i];
    const near = 0.35 + nearness[i] * 0.65;

    el.style.setProperty('--hx', (s.x * LEAN * near).toFixed(2) + 'px');
    el.style.setProperty('--hy', (s.y * LEAN * near).toFixed(2) + 'px');
    el.style.setProperty('--hs', (1 + s.s * RISE * near).toFixed(4));

    if (el.media) {
      el.media.style.setProperty('--hmx', (-s.x * SLIDE * near).toFixed(2) + '%');
      el.media.style.setProperty('--hmy', (-s.y * SLIDE * near).toFixed(2) + '%');
    }
  }

  /** where the cursor is inside this piece, -1..1 on both axes */
  function aim(i, event) {
    const r = items[i].getBoundingClientRect();
    if (!r.width || !r.height) return;
    const s = state[i];
    s.tx = Math.max(-1, Math.min(1, ((event.clientX - r.left) / r.width) * 2 - 1));
    s.ty = Math.max(-1, Math.min(1, ((event.clientY - r.top) / r.height) * 2 - 1));
    s.ts = 1;
    wake();
  }

  function drop(i) {
    const s = state[i];
    s.tx = 0;
    s.ty = 0;
    s.ts = 0;
    wake();
  }

  /* pointerenter/leave rather than mouseover/out: no bubbling to untangle,
     and it covers pen as well as mouse */
  const bound = items.map((el, i) => {
    const move = (e) => enabled && canHover() && aim(i, e);
    const leave = () => enabled && drop(i);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  });

  function clear() {
    for (let i = 0; i < items.length; i++) {
      const s = state[i];
      s.x = s.y = s.s = s.tx = s.ty = s.ts = 0;
      items[i].style.removeProperty('--hx');
      items[i].style.removeProperty('--hy');
      items[i].style.removeProperty('--hs');
      if (items[i].media) {
        items[i].media.style.removeProperty('--hmx');
        items[i].media.style.removeProperty('--hmy');
      }
    }
  }

  return {
    set enabled(value) {
      enabled = value;
      if (!value) clear();
    },
    get enabled() {
      return enabled;
    },
    /** for the checks */
    state,
    clear,
  };
}

/**
 * Damped cursor follow. Used by the Full index preview, which trails the
 * cursor rather than being pinned to it - the lag is what stops a card that
 * appears under the pointer from feeling like a tooltip.
 */
export function createFollower(el, { lambda = 13, lead = 0 } = {}) {
  let tx = 0;
  let ty = 0;
  let cx = 0;
  let cy = 0;
  let release = null;
  let active = false;
  let placed = false;

  function wake() {
    if (!release) release = subscribe(frame);
  }

  function frame(dt) {
    /* reduced motion still gets a position, it just does not travel to it */
    if (still.matches) {
      cx = tx;
      cy = ty;
    } else {
      cx = damp(cx, tx, lambda, dt);
      cy = damp(cy, ty, lambda, dt);
    }

    el.style.setProperty('--fx', cx.toFixed(1) + 'px');
    el.style.setProperty('--fy', cy.toFixed(1) + 'px');

    if (Math.abs(cx - tx) < 0.1 && Math.abs(cy - ty) < 0.1) {
      cx = tx;
      cy = ty;
      release();
      release = null;
    }
  }

  return {
    /** point at a place on screen; the first aim lands with no travel */
    aim(x, y) {
      tx = x + lead;
      ty = y;
      if (!placed) {
        placed = true;
        cx = tx;
        cy = ty;
      }
      if (active) wake();
    },
    set active(value) {
      active = value;
      if (value) wake();
      else placed = false;
    },
    get active() {
      return active;
    },
  };
}
