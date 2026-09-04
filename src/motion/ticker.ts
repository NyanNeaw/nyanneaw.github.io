/* ---------------------------------------------------------------------
   The frame loop.

   GSAP already owns a requestAnimationFrame for the timelines, so the
   cursor work rides on that one rather than opening a second. Two loops
   would mean two clocks that disagree about dt and two chances to leave one
   running after the thing it was driving has gone.

   Subscribers are expected to unsubscribe the moment their motion has
   arrived, rather than idling at zero for the life of the page.
   --------------------------------------------------------------------- */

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
