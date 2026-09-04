/* ---------------------------------------------------------------------
   The viewport field — what the page does while you scroll it.

   Two jobs, one loop:

   1. PARALLAX. Every `[data-parallax]` element gets `--p`, its own
      position through the viewport as a number from -1 (entering at the
      bottom) through 0 (dead centre) to +1 (leaving at the top). CSS
      multiplies that by a per-element `--depth`, so the amount of travel
      is a decision made next to the thing it moves rather than in here.

   2. SPEED. How fast the page is moving, damped, as `--speed`, alongside
      `--progress` for the hairline under the nav. The gallery spends rail
      speed on chromatic aberration through a real lens; this page has no
      lens, so speed does the quiet version: the hairline is nearly out
      while the page is still and brightens with how fast it is travelling,
      which makes the meter something the page does rather than a widget
      bolted to the top of it.

   WHAT IS NOT DONE HERE, and why

   No element's rect is read during the loop. Position is cached in
   document coordinates the moment an element enters view, so a frame is
   arithmetic and style writes and nothing else. Reading a rect off an
   element this loop is currently moving would feed its own output back in.

   `--speed` and `--progress` are written on one small element rather than
   on the root. An inherited custom property changing on `:root` invalidates
   style for every descendant that reads it, sixty times a second; the meter
   is four nodes.
   --------------------------------------------------------------------- */

import { useEffect } from 'react';
import type { RefObject } from 'react';
import { subscribe, damp } from './ticker';

/** damping on the reported speed: 167ms, slow enough to read as momentum */
const SPEED_LAMBDA = 6;

/** px/s that counts as fast */
const FAST = 2400;

/** below this the page has stopped */
const REST = 0.004;

const clamp1 = (n: number) => (n < -1 ? -1 : n > 1 ? 1 : n);

type Layer = {
  el: HTMLElement;
  /** centre of the element in document coordinates */
  mid: number;
  /** half its height plus half the viewport — the span of its whole pass */
  span: number;
  last: number;
};

export type ViewportFieldOptions = {
  rootRef: RefObject<HTMLElement | null>;
  /** where `--speed` and `--progress` are written */
  meterRef?: RefObject<HTMLElement | null>;
  /** told how fast the page is moving, 0..1, whenever that changes */
  onSpeed?: (speed: number) => void;
  active?: boolean;
  reduced: boolean;
  /** re-arm when the content under the root is replaced */
  epoch?: unknown;
};

export function useViewportField({
  rootRef,
  meterRef,
  onSpeed,
  active = true,
  reduced,
  epoch,
}: ViewportFieldOptions) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !active) return;

    const meter = meterRef?.current ?? null;
    const layers = new Map<HTMLElement, Layer>();
    let release: (() => void) | null = null;
    let sy = window.scrollY;
    let speed = 0;
    let wrote = -1;
    let progress = -1;

    const wake = () => {
      if (!release) release = subscribe(frame);
    };

    /** cache an element's pass through the viewport, in document coordinates */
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

    /* Only what is on screen is computed. Eight cards below the fold cost
       nothing until they are near, which is the same bargain the gallery
       makes about pieces off the side of the rail. */
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (entry.isIntersecting) {
            layers.set(el, place(el));
          } else {
            layers.delete(el);
            el.style.removeProperty('--p');
          }
        }
        wake();
      },
      { rootMargin: '12% 0px 12% 0px' },
    );

    const watched = Array.from(root.querySelectorAll<HTMLElement>('[data-parallax]'));
    if (!reduced) for (const el of watched) io.observe(el);

    const docSpan = () =>
      Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

    function frame(dt: number) {
      const next = window.scrollY;
      const raw = (next - sy) / dt;
      sy = next;

      speed = damp(speed, raw, SPEED_LAMBDA, dt);
      const norm = clamp1(speed / FAST);
      const abs = Math.abs(norm);

      let moving = Math.abs(raw) > 0.5 || abs > REST;

      if (!reduced) {
        for (const layer of layers.values()) {
          const p = clamp1((sy + window.innerHeight / 2 - layer.mid) / layer.span);
          /* two decimal places is a quarter of a pixel at the depths in
             use here, and it keeps a still page from writing every frame */
          const q = Math.round(p * 500) / 500;
          if (q !== layer.last) {
            layer.last = q;
            layer.el.style.setProperty('--p', q.toFixed(3));
            moving = true;
          }
        }
      }

      const a = Math.round(abs * 100) / 100;
      if (a !== wrote) {
        wrote = a;
        meter?.style.setProperty('--speed', a.toFixed(2));
        onSpeed?.(a);
      }

      if (meter) {
        const g = Math.round((sy / docSpan()) * 1000) / 1000;
        if (g !== progress) {
          progress = g;
          meter.style.setProperty('--progress', String(Math.min(1, Math.max(0, g))));
        }
      }

      if (!moving && release) {
        speed = 0;
        if (wrote !== 0) {
          wrote = 0;
          meter?.style.setProperty('--speed', '0');
          onSpeed?.(0);
        }
        release();
        release = null;
      }
    }

    const onScroll = () => wake();

    const onResize = () => {
      for (const [el] of layers) layers.set(el, place(el));
      progress = -1;
      wake();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    /* one pass on arrival so nothing sits at a default it never chose */
    wake();

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      io.disconnect();
      release?.();
      release = null;
      for (const el of watched) el.style.removeProperty('--p');
      if (meter) {
        meter.style.removeProperty('--speed');
        meter.style.removeProperty('--progress');
      }
    };
  }, [rootRef, meterRef, onSpeed, active, reduced, epoch]);
}
