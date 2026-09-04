/* ---------------------------------------------------------------------
   Pointer velocity → separation.

   How fast the hand is moving, damped, normalised, and handed to the FX
   controller as a continuous baseline. Move slowly and there is nothing to
   see. Whip the cursor across the page and the type separates for as long
   as the movement lasts, then closes.

   THREE THINGS THAT KEEP THIS FROM BEING A JITTER MACHINE

   1. Raw pointer velocity is noise. A single frame where two events arrive
      close together reports a speed several times the truth, so the raw
      number is never used — it is damped, hard, and the damping is
      frame-rate independent.

   2. It decays to zero on its own. `pointermove` stops firing when the hand
      stops, and a value that is only updated by events would sit at
      whatever the last one said forever. The loop keeps running down to
      zero after the last event and only then gives itself up.

   3. It is clamped before it is damped, not after. One absurd sample from a
      tab regaining focus cannot drag the average up for the next second.
   --------------------------------------------------------------------- */

import { useEffect } from 'react';
import type { RefObject } from 'react';
import { subscribe, damp } from './ticker';
import { fx } from './fx';

/** px/s that counts as a fast hand */
const FAST = 2800;

/** 200ms — slower than the pointer field, because this is an atmosphere */
const LAMBDA = 5;

/** below this there is nothing left to report */
const REST = 0.004;

export type VelocityBiasOptions = {
  rootRef: RefObject<HTMLElement | null>;
  active?: boolean;
  reduced: boolean;
};

export function useVelocityBias({ rootRef, active = true, reduced }: VelocityBiasOptions) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !active || reduced) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    let px = 0;
    let py = 0;
    let seen = false;
    let stamp = 0;
    let target = 0;
    let current = 0;
    let release: (() => void) | null = null;

    const wake = () => {
      if (!release) release = subscribe(frame);
    };

    function frame(dt: number) {
      current = damp(current, target, LAMBDA, dt);

      /* The target is consumed, not held: without this a hand that stops
         dead leaves the last measured speed standing, and the separation
         never closes. Every frame the target falls back toward nothing and
         only a fresh event pushes it up again. */
      target = damp(target, 0, LAMBDA * 1.6, dt);

      fx.setBias('pointer', current);

      if (current < REST && target < REST) {
        current = 0;
        target = 0;
        fx.setBias('pointer', 0);
        release?.();
        release = null;
      }
    }

    const onMove = (e: PointerEvent) => {
      const now = e.timeStamp;
      if (!seen) {
        seen = true;
        px = e.clientX;
        py = e.clientY;
        stamp = now;
        return;
      }

      const dt = (now - stamp) / 1000;
      stamp = now;
      if (dt <= 0) return;

      const speed = Math.hypot(e.clientX - px, e.clientY - py) / dt;
      px = e.clientX;
      py = e.clientY;

      // clamped before it is damped, so one bad sample cannot poison the average
      const norm = Math.min(1, speed / FAST);
      if (norm > target) target = norm;
      wake();
    };

    const onLeave = () => {
      seen = false;
      target = 0;
      wake();
    };

    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);

    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      release?.();
      release = null;
      fx.setBias('pointer', 0);
    };
  }, [rootRef, active, reduced]);
}
