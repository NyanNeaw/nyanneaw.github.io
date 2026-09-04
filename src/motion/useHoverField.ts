/* ---------------------------------------------------------------------
   The hover field — the gallery's `createHoverField`, in React.

   One rule, the same one the Grand Finale is built on: a piece answers the
   cursor in proportion to where the cursor is inside it. Lean toward the
   pointer, rise a little, and slide the media the other way, so the frame
   and the picture inside it disagree by a couple of percent and the whole
   thing reads as depth rather than as a hover state.

   Three things carried over deliberately:

   - The loop is shared (GSAP's ticker) and it releases itself the moment
     the motion has arrived. Nothing idles at zero for the life of the page.

   - The response is written as custom properties, never as `transform`.
     CSS composes them with whatever else owns the element's transform.

   - A piece that has come all the way home is dropped from the map and its
     properties removed, so hovering one card never costs style writes for
     the five that are sitting still.

   Bound by delegation on the root rather than per element, because the
   certificate grid changes under it every time a filter is pressed and
   rebinding six listeners on every keystroke is work nobody asked for.
   --------------------------------------------------------------------- */

import { useEffect } from 'react';
import type { RefObject } from 'react';
import { subscribe, damp } from './ticker';

/* how far a piece leans toward the cursor, in px, at full strength */
const LEAN = 10;

/* how far a piece rises out of the page, in px of Z */
const RISE = 26;

/* how far the media slides against the lean, in % of its own frame */
const SLIDE = 2.6;

/* 100ms time constant: quick enough to feel connected to the hand, slow
   enough that it never snaps the way a CSS :hover does */
const LAMBDA = 10;

/* below this the motion has arrived and the loop can be given up */
const REST = 0.0008;

const clamp1 = (n: number) => (n < -1 ? -1 : n > 1 ? 1 : n);

type Piece = {
  el: HTMLElement;
  media: HTMLElement | null;
  /* current */
  x: number;
  y: number;
  s: number;
  /* target */
  tx: number;
  ty: number;
  ts: number;
};

export type HoverFieldOptions = {
  /** where pointer movement is listened for */
  rootRef: RefObject<HTMLElement | null>;
  /** the pieces inside it that answer */
  selector: string;
  /** the thing inside a piece that counter-slides, if there is one */
  mediaSelector?: string;
  /** how strongly this surface answers, 0..1 */
  strength?: number;
  active?: boolean;
  reduced: boolean;
};

export function useHoverField({
  rootRef,
  selector,
  mediaSelector,
  strength = 1,
  active = true,
  reduced,
}: HoverFieldOptions) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !active || reduced) return;
    /* a real cursor, not a finger pretending to be one */
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const live = new Map<HTMLElement, Piece>();
    let release: (() => void) | null = null;
    let hot: HTMLElement | null = null;

    const wake = () => {
      if (!release) release = subscribe(frame);
    };

    const pieceFor = (el: HTMLElement): Piece => {
      let p = live.get(el);
      if (!p) {
        p = {
          el,
          media: mediaSelector ? el.querySelector<HTMLElement>(mediaSelector) : null,
          x: 0, y: 0, s: 0,
          tx: 0, ty: 0, ts: 0,
        };
        live.set(el, p);
      }
      return p;
    };

    function write(p: Piece) {
      const el = p.el;
      el.style.setProperty('--hx', (p.x * LEAN * strength).toFixed(2) + 'px');
      el.style.setProperty('--hy', (p.y * LEAN * strength).toFixed(2) + 'px');
      el.style.setProperty('--hz', (p.s * RISE * strength).toFixed(2) + 'px');
      /* one number for how lit this piece is, so CSS can raise a border or
         an accent tick off the same state the geometry uses */
      el.style.setProperty('--hl', p.s.toFixed(3));
      if (p.media) {
        p.media.style.setProperty('--hmx', (-p.x * SLIDE * strength).toFixed(2) + '%');
        p.media.style.setProperty('--hmy', (-p.y * SLIDE * strength).toFixed(2) + '%');
      }
    }

    function clear(p: Piece) {
      for (const prop of ['--hx', '--hy', '--hz', '--hl']) p.el.style.removeProperty(prop);
      if (p.media) {
        p.media.style.removeProperty('--hmx');
        p.media.style.removeProperty('--hmy');
      }
    }

    function frame(dt: number) {
      let moving = false;

      for (const p of live.values()) {
        p.x = damp(p.x, p.tx, LAMBDA, dt);
        p.y = damp(p.y, p.ty, LAMBDA, dt);
        p.s = damp(p.s, p.ts, LAMBDA, dt);

        const done =
          Math.abs(p.x - p.tx) < REST &&
          Math.abs(p.y - p.ty) < REST &&
          Math.abs(p.s - p.ts) < REST;

        if (done) {
          p.x = p.tx;
          p.y = p.ty;
          p.s = p.ts;
          /* a piece that has come all the way back is not a piece any more */
          if (p.ts === 0) {
            clear(p);
            live.delete(p.el);
          } else {
            write(p);
          }
        } else {
          moving = true;
          write(p);
        }
      }

      if (!moving && release) {
        release();
        release = null;
      }
    }

    const drop = (el: HTMLElement | null) => {
      if (!el) return;
      const p = live.get(el);
      if (p) {
        p.tx = 0;
        p.ty = 0;
        p.ts = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>(selector) ?? null;
      if (el !== hot) {
        drop(hot);
        hot = el;
      }
      if (el) {
        /* one rect read per move, on the one element under the cursor */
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

    const onLeave = () => {
      drop(hot);
      hot = null;
      wake();
    };

    /* Keyboard gets the rise too, straight on rather than leaning: the same
       fix the enter button needed, where lighting only the CSS half left
       focus and hover disagreeing about whether a thing was raised. */
    const onFocus = (e: FocusEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>(selector) ?? null;
      if (!el) return;
      const p = pieceFor(el);
      p.tx = 0;
      p.ty = 0;
      p.ts = 1;
      wake();
    };

    const onBlur = (e: FocusEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>(selector) ?? null;
      if (el && el !== hot) drop(el);
      wake();
    };

    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);
    root.addEventListener('focusin', onFocus);
    root.addEventListener('focusout', onBlur);

    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('focusin', onFocus);
      root.removeEventListener('focusout', onBlur);
      release?.();
      release = null;
      for (const p of live.values()) clear(p);
      live.clear();
    };
  }, [rootRef, selector, mediaSelector, strength, active, reduced]);
}
