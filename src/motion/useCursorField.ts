/* ---------------------------------------------------------------------
   The cursor field, carried over from the Grand Finale.

   One rule, and everything else follows from it: a piece answers the cursor
   in proportion to how near it already is. Near letters are tactile, far
   ones are nearly inert, and the wordmark reads as a surface being pushed
   rather than as nine elements each running their own hover state.

   Two details that matter more than they look:

   - The response is written as custom properties, never as `transform`.
     GSAP owns the transform on every letter and would overwrite anything
     written there sixty times a second. CSS composes the two instead, on a
     nested span the sequence never touches.

   - Element centres are measured once when the field wakes, not per frame.
     Reading a rect off an element the field is currently moving feeds its
     own output back in, and nine forced layouts a frame is not free either.

   The whole thing is an enhancement: gated on a real hovering cursor, off
   under prefers-reduced-motion, and nothing is reachable only through it.
   --------------------------------------------------------------------- */

import { useEffect } from 'react';
import type { RefObject } from 'react';
import { subscribe, damp } from './ticker';
import {
  CURSOR_LAMBDA,
  CURSOR_LEAN,
  CURSOR_REACH,
  CURSOR_RISE,
  CURSOR_TURN,
  FOLLOWER_LAMBDA,
} from './timings';

/** below this the motion has arrived and the loop can be given up */
const REST = 0.0006;

type Item = { x: number; y: number; s: number; tx: number; ty: number; ts: number; dirty: boolean };

export type CursorFieldOptions = {
  /** where pointer movement is listened for */
  rootRef: RefObject<HTMLElement | null>;
  /** the elements that lean. Each needs the composing rule in CSS. */
  items: () => (HTMLElement | null)[];
  /** optional light that trails the cursor */
  glowRef?: RefObject<HTMLElement | null>;
  /** how strongly this surface answers, 0..1 */
  strength?: number;
  active: boolean;
  reduced: boolean;
};

export function useCursorField({
  rootRef,
  items,
  glowRef,
  strength = 1,
  active,
  reduced,
}: CursorFieldOptions) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !active || reduced) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const els = items().filter((el): el is HTMLElement => !!el);
    if (!els.length && !glowRef?.current) return;

    const glow = glowRef?.current ?? null;
    const state: Item[] = els.map(() => ({
      x: 0, y: 0, s: 0, tx: 0, ty: 0, ts: 0, dirty: false,
    }));
    let centres: { cx: number; cy: number }[] = [];

    const measure = () => {
      centres = els.map((el) => {
        const r = el.getBoundingClientRect();
        return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      });
    };
    measure();

    let px = -1e5;
    let py = -1e5;
    let inside = false;
    let gx = -1e5;
    let gy = -1e5;
    let gPlaced = false;
    let release: (() => void) | null = null;

    const wake = () => {
      if (!release) release = subscribe(frame);
    };

    function aim() {
      for (let i = 0; i < els.length; i += 1) {
        const s = state[i];
        if (!inside) {
          s.tx = s.ty = s.ts = 0;
          continue;
        }
        const c = centres[i];
        const dx = px - c.cx;
        const dy = py - c.cy;
        const dist = Math.hypot(dx, dy);
        // proportional to how near it already is, and nothing past the reach
        const near = Math.max(0, 1 - dist / CURSOR_REACH);
        const fall = near * near * strength;
        s.tx = dist ? (dx / dist) * fall : 0;
        s.ty = dist ? (dy / dist) * fall : 0;
        s.ts = fall;
      }
    }

    /* Sideways travel is the one axis a wordmark cannot spend.

       Letters lean TOWARD the cursor, so the two sides of the pointer
       converge — and at tight display tracking there is no room for that:
       fifteen pixels each way closed the gap between the two Ks and they
       overlapped. Depth and turn cost nothing horizontally and read as more
       anyway, so the response lives mostly in Z and rotateY, and the x
       component is kept to a few pixels of drift. */
    function write(i: number) {
      const el = els[i];
      const s = state[i];
      el.style.setProperty('--hx', (s.x * CURSOR_LEAN * 0.22).toFixed(2) + 'px');
      el.style.setProperty('--hy', (s.y * CURSOR_LEAN * 0.8).toFixed(2) + 'px');
      el.style.setProperty('--hz', (s.s * CURSOR_RISE).toFixed(2) + 'px');
      el.style.setProperty('--hr', (s.x * CURSOR_TURN).toFixed(2) + 'deg');
      el.style.setProperty('--hs', (1 + s.s * 0.016).toFixed(4));
    }

    function frame(dt: number) {
      let moving = false;

      for (let i = 0; i < els.length; i += 1) {
        const s = state[i];
        s.x = damp(s.x, s.tx, CURSOR_LAMBDA, dt);
        s.y = damp(s.y, s.ty, CURSOR_LAMBDA, dt);
        s.s = damp(s.s, s.ts, CURSOR_LAMBDA, dt);

        const done =
          Math.abs(s.x - s.tx) < REST &&
          Math.abs(s.y - s.ty) < REST &&
          Math.abs(s.s - s.ts) < REST;

        /* Only a letter that is actually going somewhere is written.
           Hovering one must not cost nine style writes a frame for the
           eight that are sitting still. */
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

      if (glow) {
        gx = damp(gx, px, FOLLOWER_LAMBDA, dt);
        gy = damp(gy, py, FOLLOWER_LAMBDA, dt);
        glow.style.setProperty('--fx', gx.toFixed(1) + 'px');
        glow.style.setProperty('--fy', gy.toFixed(1) + 'px');
        if (Math.abs(gx - px) > 0.15 || Math.abs(gy - py) > 0.15) moving = true;
      }

      if (!moving && release) {
        release();
        release = null;
      }
    }

    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      if (!gPlaced && glow) {
        // the first sighting lands with no travel, so the light does not
        // come flying in from the corner
        gPlaced = true;
        gx = px;
        gy = py;
        glow.style.setProperty('--fx', gx.toFixed(1) + 'px');
        glow.style.setProperty('--fy', gy.toFixed(1) + 'px');
        glow.style.setProperty('--fo', '1');
      }
      inside = true;
      aim();
      wake();
    };

    const onLeave = () => {
      inside = false;
      aim();
      if (glow) glow.style.setProperty('--fo', '0');
      wake();
    };

    const onResize = () => {
      measure();
      aim();
      wake();
    };

    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);
    window.addEventListener('resize', onResize);

    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('resize', onResize);
      release?.();
      release = null;
      for (const el of els) {
        el.style.removeProperty('--hx');
        el.style.removeProperty('--hy');
        el.style.removeProperty('--hz');
        el.style.removeProperty('--hr');
        el.style.removeProperty('--hs');
      }
      if (glow) glow.style.setProperty('--fo', '0');
    };
    // `items` is read once on activation by design — the elements do not
    // change identity for the life of the field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootRef, glowRef, strength, active, reduced]);
}
