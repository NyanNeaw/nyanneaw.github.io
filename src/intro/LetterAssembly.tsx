/* ---------------------------------------------------------------------
   Phase 1 — Letter Assembly.

   Eight letters. Not nine: the T is not part of this and does not exist on
   screen yet. What assembles is AKKARAWA, one letter short of itself — and
   not quite square, either. Each letter comes to rest a few pixels and a
   degree off true, and stays that way until phase 4.

   The arrivals overlap heavily — five or six letters are in the air at once,
   each on its own arc at its own speed on its own ease — and they land in
   reading order, so the word fills in left to right. The variation is in how
   each letter gets there and how long the gap to the next one is, never in
   which letter arrives next.

   Each letter is two elements, because it has two owners:

     .letter          GSAP owns this transform — the flight
       .letter__lean  the cursor field owns this one

   GSAP rewrites the whole `transform` property every frame, so nothing else
   can share an element with it.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import type { Ref } from 'react';
import {
  ASSEMBLING,
  CONTROLS,
  FLIGHT_TUNING,
  NAME,
  ORIGINS,
  RESIDUALS,
  STRIKER_INDEX,
  scaleOrigin,
} from '../motion/flightPaths';
import { LETTER_FLIGHT_DURATION, LETTER_FLIGHT_STAGGER } from '../motion/timings';
import { sfx } from '../motion/audio';
import { cameraNudge, clusterKnock, metalStrike } from './ImpactSequence';

/** how far ahead of a landing its approach sound starts, in seconds */
const FLIGHT_LEAD = 0.42;
import type { StageCtx } from './types';

gsap.registerPlugin(MotionPathPlugin);

type Props = {
  nameRef: Ref<HTMLDivElement>;
  registerLetter: (index: number) => (el: HTMLSpanElement | null) => void;
  registerLean: (index: number) => (el: HTMLSpanElement | null) => void;
};

export function LetterAssembly({ nameRef, registerLetter, registerLean }: Props) {
  return (
    <div className="name" ref={nameRef} role="img" aria-label={NAME}>
      <span className="name__bloom" aria-hidden="true" />
      <span className="name__streak" aria-hidden="true" />

      {/* The halo lives inside the core so it scales with the letters when
          the blade lights — outside it, the glow would stay put while the
          word grew out of it. */}
      <span className="name__core">
      <span className="name__halo" aria-hidden="true">
        {NAME}
      </span>
      {NAME.split('').map((ch, i) => (
        <span
          key={`${ch}-${i}`}
          ref={registerLetter(i)}
          className={i === STRIKER_INDEX ? 'letter letter--striker' : 'letter'}
        >
          <span className="letter__lean" ref={registerLean(i)}>
            {ch}
          </span>
        </span>
      ))}
      </span>
    </div>
  );
}

export function buildLetterAssembly(ctx: StageCtx): gsap.core.Timeline {
  const { letters, shake, slots, k } = ctx;
  const tl = gsap.timeline();

  // the striker is not on stage during any of this
  tl.set(letters[STRIKER_INDEX], { opacity: 0 }, 0);

  for (let i = 0; i < ASSEMBLING; i += 1) {
    const el = letters[i];
    const o = scaleOrigin(ORIGINS[i], k);
    const c = CONTROLS[i];
    const rest = RESIDUALS[i];
    const tune = FLIGHT_TUNING[i];
    const at = i * LETTER_FLIGHT_STAGGER;
    const travel = LETTER_FLIGHT_DURATION * tune.dur;

    // a hard pop rather than a fade: the letter is already moving when seen
    tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: travel * 0.1, ease: 'power1.out' }, at);

    /* The arc. Three points and a curviness above 1 give a path that swings
       wide of the straight line and comes back to the slot, which is the
       difference between a letter flying in and a letter being placed. */
    tl.fromTo(
      el,
      { x: o.x, y: o.y },
      {
        motionPath: {
          path: [
            { x: o.x, y: o.y },
            { x: c.x * k, y: c.y * k },
            { x: 0, y: rest.y },
          ],
          curviness: 1.7,
        },
        duration: travel,
        ease: tune.ease,
      },
      at,
    );

    // depth and attitude run on their own clock, so the letter is still
    // turning as it arrives rather than being square early
    tl.fromTo(
      el,
      {
        z: o.z,
        rotation: o.rotate,
        rotationX: o.rotateX,
        rotationY: o.rotateY,
        scale: o.scale,
      },
      {
        z: 0,
        rotation: rest.rotate,
        rotationX: 0,
        rotationY: 0,
        scale: 1,
        duration: travel * 0.94,
        ease: tune.ease,
      },
      at,
    );

    /* --- contact ------------------------------------------------------- */

    const landed = at + travel;

    /* The squash axis is the direction of travel at the END of the arc —
       control point to slot — not the direction it originally set off in.
       On a curved approach those are nowhere near each other, and squashing
       a letter along a vector it stopped travelling half a second ago is
       what makes an impact read as a wobble. */
    const vx = 0 - c.x * k;
    const vy = rest.y - c.y * k;
    const m = Math.hypot(vx, vy) || 1;
    const ax = vx / m;
    const ay = vy / m;

    tl.add(metalStrike(el, ax, ay, rest.y, rest.rotate), landed);
    tl.add(cameraNudge(shake, Math.max(0.5, k) * 2.2), landed);

    const standing = Array.from({ length: i }, (_, j) => j);
    if (standing.length) {
      tl.add(
        clusterKnock(letters, slots, i, standing, RESIDUALS, Math.max(0.55, k)),
        landed,
      );
    }

    /* The approach leads the landing rather than sharing its frame. The
       flight sample is all whoosh and no hit — 0.65s of it — so it is fired
       far enough ahead that the impact arrives as its resolution instead of
       on top of it. */
    tl.call(() => sfx.play('letter-flight'), undefined, Math.max(0, landed - FLIGHT_LEAD));
    tl.call(() => sfx.play('letter-impact'), undefined, landed);
  }

  return tl;
}

/**
 * Total wall time of phase 1.
 *
 * Not simply the last launch plus one flight: the letters travel at
 * different speeds, so the phase ends whenever the slowest of them arrives.
 */
export const ASSEMBLY_DURATION = FLIGHT_TUNING.reduce(
  (latest, tune, i) =>
    Math.max(latest, i * LETTER_FLIGHT_STAGGER + LETTER_FLIGHT_DURATION * tune.dur),
  0,
);
