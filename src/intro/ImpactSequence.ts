/* ---------------------------------------------------------------------
   ImpactSequence — the vocabulary of hitting things.

   The vocabulary of hitting things: a letter arriving on something solid,
   the shock that travels through what is already standing, the frame's own
   reaction, and the red flash behind it. All of it is deliberately metallic — hard attack,
   axial deformation, one move back to true. A spring ease anywhere in here
   would turn eight landings into rubber.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import {
  CLUSTER_KNOCK,
  IMPACT_FLASH,
  METAL_STRIKE,
  SCREEN_SHAKE,
} from '../motion/timings';

/**
 * A letter arriving on something solid.
 *
 * The first version of this was four decaying position steps, and four
 * decaying position steps is a shake — a letter wobbling in place, which is
 * what rubber does. Metal does something else: it stops dead, it deforms
 * for a frame or two along the axis it was travelling, and it rings.
 *
 * So the position component is one hard bounce and out, and the weight is
 * carried by an axial squash that releases on a very steep ease. `ax` and
 * `ay` are the unit approach vector; the letter compresses along it and
 * bulges across it, which is the whole reason this reads as impact rather
 * than as arrival.
 *
 * `restY` and `restRot` are where the letter is allowed to settle, which in
 * phase 1 is deliberately not zero.
 */
export function metalStrike(
  el: Element,
  ax: number,
  ay: number,
  restY = 0,
  restRot = 0,
): gsap.core.Timeline {
  const tl = gsap.timeline();
  const hit = METAL_STRIKE * 0.16;

  // deform: hard across two frames, along the line of travel
  tl.to(
    el,
    {
      scaleX: 1 - Math.abs(ax) * 0.17 + Math.abs(ay) * 0.07,
      scaleY: 1 - Math.abs(ay) * 0.17 + Math.abs(ax) * 0.07,
      x: -ax * 5.5,
      y: restY - ay * 5.5,
      rotation: restRot - (ax || 1) * 1.6,
      duration: hit,
      ease: 'power4.out',
    },
    0,
  );

  // and back to true in one move. No second bounce: the ring is in the
  // steepness of this ease, not in a sequence of smaller wobbles.
  tl.to(
    el,
    {
      scaleX: 1,
      scaleY: 1,
      x: 0,
      y: restY,
      rotation: restRot,
      duration: METAL_STRIKE - hit,
      ease: 'power4.out',
    },
    hit,
  );

  return tl;
}

/**
 * The camera reacting. `amp` of 1 is a letter landing; the strike uses ~14.
 * Rotation is included but kept under a third of a degree per unit — enough
 * to feel like a body, not enough to read as a tilt.
 */
export function cameraKick(
  el: Element,
  amp = 1,
  duration = SCREEN_SHAKE,
): gsap.core.Timeline {
  // more amplitude buys more oscillations, so a big hit rings longer
  const beats = Math.max(4, Math.min(9, Math.round(3 + amp * 0.55)));
  const step = duration / beats;
  const tl = gsap.timeline();

  for (let i = 0; i < beats; i += 1) {
    // linear decay, not exponential: exponential reads as a soft landing
    const falloff = 1 - i / beats;
    const dir = i % 2 === 0 ? 1 : -1;
    tl.to(el, {
      x: dir * amp * 1.35 * falloff,
      y: dir * amp * -0.85 * falloff,
      rotation: dir * amp * 0.055 * falloff,
      duration: step,
      ease: i === 0 ? 'power3.out' : 'power1.inOut',
    });
  }

  return tl.to(el, { x: 0, y: 0, rotation: 0, duration: step * 0.9, ease: 'power2.in' });
}

/**
 * The one moment red is allowed to own the frame. Two frames up, a long
 * way down — a flash you feel rather than read.
 */
export function impactFlash(el: Element, peak = 0.5): gsap.core.Timeline {
  return gsap
    .timeline()
    /* In and out of the paint tree, not just up and down in opacity.

       An element carrying `mix-blend-mode` costs the group it lives in a
       full re-rasterisation whenever anything in that group moves — and it
       costs it at `opacity: 0` too, because the compositor cannot know it
       has nothing to contribute until it has painted it. This one sits over
       the whole middle of the frame and is idle for all but a second of the
       piece, and leaving it there halved the frame rate of every camera
       move: the hover rumble ran at thirty. */
    .to(el, { display: 'block', duration: 0, immediateRender: false })
    .fromTo(
      el,
      { opacity: 0 },
      { opacity: peak, duration: 0.05, ease: 'power2.out', immediateRender: false },
    )
    .to(el, { opacity: 0, duration: IMPACT_FLASH, ease: 'power3.out' })
    .to(el, { display: 'none', duration: 0 });
}

/**
 * What a landing does to the frame.
 *
 * This carries the whole impact now. There was a light flare at the point of
 * contact as well and it was the wrong idea: a bright circle blooming behind
 * the type read as an effect sitting on top of the piece rather than as two
 * pieces of metal meeting. A hit you feel through the camera needs no
 * illustration.
 *
 * Three moves and out, inside a sixth of a second — comfortably shorter than
 * the gap between landings, so eight of these queue up instead of fighting
 * each other for the same transform.
 */
export function cameraNudge(el: Element, amp = 1): gsap.core.Timeline {
  return gsap
    .timeline()
    .to(
      el,
      { x: 4.6 * amp, y: -3 * amp, rotation: 0.09 * amp, duration: 0.035, ease: 'power4.out' },
    )
    .to(
      el,
      { x: -2.2 * amp, y: 1.4 * amp, rotation: -0.04 * amp, duration: 0.05, ease: 'power2.inOut' },
    )
    .to(el, { x: 0, y: 0, rotation: 0, duration: 0.075, ease: 'power3.out' });
}

/**
 * The shock a landing sends through the letters already standing there.
 *
 * This is what turns eight arrivals into one assembly. Each letter that
 * lands shoves its neighbours away from the point of contact, hardest next
 * door and weaker further off, and the shove reaches the far letters a few
 * frames after the near ones — so the word visibly takes the hit and passes
 * it along instead of every letter twitching at once.
 */
export function clusterKnock(
  letters: Element[],
  slots: { cx: number }[],
  hit: number,
  standing: number[],
  rest: readonly { y: number; rotate: number }[],
  scale = 1,
): gsap.core.Timeline {
  const tl = gsap.timeline();
  const PUSH = 13 * scale;

  for (const j of standing) {
    const gap = Math.abs(j - hit);
    const amp = PUSH / (1 + gap * 0.8);
    if (amp < 0.4) continue;

    // away from the impact, along the line of the word
    const dir = slots[j].cx < slots[hit].cx ? -1 : 1;
    const delay = gap * 0.011;
    const r = rest[j] ?? { y: 0, rotate: 0 };

    /* Two frames out and five back.

       The first version spent a fifth of a second easing home on
       `power3.out`, and a fifth of a second is long enough to watch — the
       shove read as the word being pushed rather than struck, and the whole
       thing arrived late. Steel does not ease. */
    tl.to(
      letters[j],
      {
        x: dir * amp,
        y: r.y - amp * 0.22,
        rotation: r.rotate + dir * 0.8,
        scaleX: 1 - 0.045 * (amp / PUSH),
        duration: 0.03,
        ease: 'power4.out',
      },
      delay,
    );
    tl.to(
      letters[j],
      {
        x: 0,
        y: r.y,
        rotation: r.rotate,
        scaleX: 1,
        duration: CLUSTER_KNOCK - 0.03,
        ease: 'power4.out',
      },
      delay + 0.03,
    );
  }

  return tl;
}
