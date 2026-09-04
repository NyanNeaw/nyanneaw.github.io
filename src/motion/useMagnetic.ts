/* ---------------------------------------------------------------------
   Magnetism — the pills answer before you reach them.

   The hover field can only respond once the cursor is already on a piece,
   which is right for something the size of a photograph and wrong for
   something the size of a chip: by the time you are over a 32px pill you
   have already committed, and a response that arrives then is a hover
   state wearing a costume.

   So this one measures from the pill's *edge*, and starts pulling a
   reach before the cursor arrives. Distance to a rectangle, not to its
   centre, so a wide button and a small chip both begin to answer at the
   same distance from the thing you are actually aiming at.

   Rects are cached and re-read only when the page has moved under them.
   The alternative — reading twelve rects on every pointermove — is twelve
   forced layouts a frame for a decoration.
   --------------------------------------------------------------------- */

import { useEffect } from 'react';
import type { RefObject } from 'react';
import { subscribe, damp } from './ticker';

/* how far beyond its own edge a pill starts to notice the cursor, in px */
const REACH = 104;

/* how far a pill travels toward the cursor at maximum, in px */
const PULL = 9;

/* 83ms time constant — a shade quicker than the hover field, because these
   are small things and a small thing that lags reads as broken */
const LAMBDA = 12;

const REST = 0.0006;

type Magnet = {
  el: HTMLElement;
  /* current */
  x: number;
  y: number;
  n: number;
  /* target */
  tx: number;
  ty: number;
  tn: number;
  /* cached geometry, in viewport coordinates */
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type MagneticOptions = {
  rootRef: RefObject<HTMLElement | null>;
  /** the pills. Each needs the composing transform rule in CSS. */
  selector: string;
  active?: boolean;
  reduced: boolean;
  /** bump this when the set of pills under the root changes */
  epoch?: unknown;
};

export function useMagnetic({
  rootRef,
  selector,
  active = true,
  reduced,
  epoch,
}: MagneticOptions) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !active || reduced) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    let magnets: Magnet[] = [];
    let stale = true;
    let release: (() => void) | null = null;

    const collect = () => {
      magnets = Array.from(root.querySelectorAll<HTMLElement>(selector)).map((el) => ({
        el,
        x: 0, y: 0, n: 0,
        tx: 0, ty: 0, tn: 0,
        left: 0, top: 0, right: 0, bottom: 0,
      }));
      stale = true;
    };
    collect();
    if (!magnets.length) return;

    const measure = () => {
      for (const m of magnets) {
        const r = m.el.getBoundingClientRect();
        m.left = r.left;
        m.top = r.top;
        m.right = r.right;
        m.bottom = r.bottom;
      }
      stale = false;
    };

    const wake = () => {
      if (!release) release = subscribe(frame);
    };

    function write(m: Magnet) {
      m.el.style.setProperty('--mx', (m.x * PULL).toFixed(2) + 'px');
      m.el.style.setProperty('--my', (m.y * PULL).toFixed(2) + 'px');
      /* 0..1, how near the cursor is. CSS lifts the border and the arrow
         off this, so the pill brightens on approach and not on contact. */
      m.el.style.setProperty('--mo', m.n.toFixed(3));
    }

    function clear(m: Magnet) {
      for (const prop of ['--mx', '--my', '--mo']) {
        m.el.style.removeProperty(prop);
      }
    }

    function frame(dt: number) {
      let moving = false;

      for (const m of magnets) {
        m.x = damp(m.x, m.tx, LAMBDA, dt);
        m.y = damp(m.y, m.ty, LAMBDA, dt);
        m.n = damp(m.n, m.tn, LAMBDA, dt);

        const done =
          Math.abs(m.x - m.tx) < REST &&
          Math.abs(m.y - m.ty) < REST &&
          Math.abs(m.n - m.tn) < REST;

        if (done) {
          if (m.tn === 0 && m.n !== 0) {
            m.x = m.y = m.n = 0;
            clear(m);
          } else if (m.n !== m.tn || m.x !== m.tx || m.y !== m.ty) {
            m.x = m.tx;
            m.y = m.ty;
            m.n = m.tn;
            write(m);
          }
        } else {
          moving = true;
          write(m);
        }
      }

      if (!moving && release) {
        release();
        release = null;
      }
    }

    const aim = (px: number, py: number) => {
      for (const m of magnets) {
        /* distance from the point to the rectangle, zero inside it */
        const dx = Math.max(m.left - px, 0, px - m.right);
        const dy = Math.max(m.top - py, 0, py - m.bottom);
        const dist = Math.hypot(dx, dy);

        if (dist > REACH) {
          m.tx = m.ty = m.tn = 0;
          continue;
        }

        const near = 1 - dist / REACH;
        /* squared, so the pull is nearly nothing at the edge of the reach
           and concentrated where the cursor is actually heading */
        const fall = near * near;
        const cx = (m.left + m.right) / 2;
        const cy = (m.top + m.bottom) / 2;
        const ox = px - cx;
        const oy = py - cy;
        const len = Math.hypot(ox, oy) || 1;

        m.tx = (ox / len) * fall;
        m.ty = (oy / len) * fall;
        m.tn = fall;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (stale) measure();
      aim(e.clientX, e.clientY);
      wake();
    };

    const onLeave = () => {
      for (const m of magnets) m.tx = m.ty = m.tn = 0;
      wake();
    };

    /* the page moving under a cached rect is the one thing that invalidates
       it; consumed lazily on the next move rather than eagerly here */
    const invalidate = () => {
      stale = true;
    };

    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);
    window.addEventListener('scroll', invalidate, { passive: true });
    window.addEventListener('resize', invalidate);

    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', invalidate);
      window.removeEventListener('resize', invalidate);
      release?.();
      release = null;
      for (const m of magnets) clear(m);
      magnets = [];
    };
  }, [rootRef, selector, active, reduced, epoch]);
}
