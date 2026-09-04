/**
 * ticker.js - the only requestAnimationFrame in the project.
 *
 * Phase 2 had one loop for the rail. Phase 3 needs damped motion for the
 * cursor too, and two independent loops would mean two frame callbacks, two
 * clocks that disagree about dt, and two chances to leave one running. So
 * both subscribe here instead.
 *
 * The loop exists only while something is subscribed. It is not started at
 * boot, it is not kept warm, and when the last subscriber leaves it stops
 * rescheduling itself - so a page that nobody is touching runs no frames at
 * all. It never calls cancelAnimationFrame: letting the pending frame find
 * an empty set is one wasted frame, where cancelling risks two loops running
 * if something resubscribes in between.
 */

const subscribers = new Set();
let running = false;
let last = 0;

function frame(now) {
  /* clamp dt so a backgrounded tab returning does not teleport everything
     across the screen on its first frame back */
  const dt = Math.min(0.064, (now - last) / 1000) || 0.016;
  last = now;

  for (const fn of subscribers) fn(dt, now);

  running = subscribers.size > 0;
  if (running) requestAnimationFrame(frame);
}

/**
 * Run `fn(dt, now)` every frame. Returns the unsubscribe function - call it
 * the moment the work is finished rather than idling at zero.
 */
export function subscribe(fn) {
  subscribers.add(fn);
  if (!running) {
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  return () => subscribers.delete(fn);
}

/**
 * Frame-rate independent damping. A fixed fraction per frame settles in
 * half the time on a 120Hz screen as on a 60Hz one; this settles in the
 * same wall-clock time on both. `lambda` is the rate in 1/s - the time
 * constant is 1/lambda.
 */
export const damp = (current, target, lambda, dt) =>
  current + (target - current) * (1 - Math.exp(-lambda * dt));

/** for the checks: how many things are currently asking for frames */
export const load = () => subscribers.size;
