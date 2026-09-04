/* ---------------------------------------------------------------------
   Phase 3 — Destruction.

   The T that finished the word pulls back out of it, holds for two frames,
   and comes back through at speed. Everything else in this file hangs off
   that single contact frame: the flash, the camera, the nine letters
   leaving, the debris. They are scheduled from one `IMPACT` position so
   the hit reads as one event rather than four things that happen to
   coincide.

   The letters do not fade out — they decelerate outward under `power2.out`
   and are still faintly there at the edges of frame, which is what phase 4
   needs in order to pull something back.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import type { Ref } from 'react';
import {
  SCATTER,
  STRIKER_INDEX,
  STRIKER_POSE,
  STRIKER_STATIONS,
  clampScatter,
} from '../motion/flightPaths';
import {
  DESTRUCTION_SCATTER,
  FRAGMENT_LIFE,
  SCREEN_SHAKE,
  STRIKER_HOLD,
  STRIKER_SIGHT,
  STRIKER_STRIKE,
} from '../motion/timings';
import { sfx } from '../motion/audio';
import { cameraKick, impactFlash } from './ImpactSequence';
import type { StageCtx } from './types';

/** Debris count. Enough to read as material, well short of a particle field. */
export function fragmentCount(width: number): number {
  return width <= 760 ? 16 : 38;
}

type Props = {
  fragmentsRef: Ref<HTMLDivElement>;
  registerFragment: (index: number) => (el: HTMLSpanElement | null) => void;
  count: number;
};

export function DestructionFragments({ fragmentsRef, registerFragment, count }: Props) {
  return (
    <div className="fragments" ref={fragmentsRef} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        // three kinds of debris: dust, a red chip, a hairline shard
        const kind = i % 5 === 0 ? ' fragment--accent' : i % 7 === 0 ? ' fragment--deep' : '';
        const bar = i % 4 === 3 ? ' fragment--bar' : '';
        return (
          <span key={i} ref={registerFragment(i)} className={`fragment${kind}${bar}`} />
        );
      })}
    </div>
  );
}

/** Deterministic noise. The debris should land the same way on every replay. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** When, inside the returned timeline, the strike actually lands. */
export const IMPACT_AT = STRIKER_SIGHT + STRIKER_HOLD + STRIKER_STRIKE;

export function buildDestruction(ctx: StageCtx): gsap.core.Timeline {
  const { letters, fragments, flash, shake, ticks, name, k, slots, stage } = ctx;
  const tl = gsap.timeline();
  const striker = letters[STRIKER_INDEX];
  const slot = slots[STRIKER_INDEX];

  /* --- the T arrives ----------------------------------------------------- */

  const entry = STRIKER_POSE.entry;
  const sighted = STRIKER_POSE.sighted;
  const through = STRIKER_POSE.through;

  tl.set(
    striker,
    {
      opacity: 1,
      x: STRIKER_STATIONS.entry(stage, slot),
      y: entry.y * stage.h,
      z: entry.z,
      rotation: entry.rotate,
      rotationX: 0,
      rotationY: 0,
      scale: entry.scale,
      filter: `blur(${entry.blur}px)`,
    },
    0,
  );
  tl.call(() => sfx.play('striker-recoil'), undefined, 0);

  // drifts into frame, and is seen
  tl.to(
    striker,
    {
      x: STRIKER_STATIONS.sighted(stage, slot),
      y: sighted.y * stage.h,
      z: sighted.z,
      rotation: sighted.rotate,
      scale: sighted.scale,
      filter: `blur(${sighted.blur}px)`,
      duration: STRIKER_SIGHT,
      ease: 'power2.out',
    },
    0,
  );

  // STRIKER_HOLD passes here with nothing scheduled. That gap is the beat
  // that makes the hit land: the word is one letter short, the letter is on
  // screen, and for four tenths of a second nothing happens.

  tl.to(
    striker,
    {
      x: STRIKER_STATIONS.through(stage),
      y: through.y * stage.h,
      z: through.z,
      rotation: through.rotate,
      scale: through.scale,
      // and it gives back the softness it came in with. Nothing else
      // clears this: the trail took over the smearing, so if the strike
      // does not zero the filter the T stays blurred for the rest of the
      // piece — through the reassembly, the lock and the idle.
      filter: 'blur(0px)',
      duration: STRIKER_STRIKE,
      ease: 'power4.in',
    },
    STRIKER_SIGHT + STRIKER_HOLD,
  );

  /* --- contact ---------------------------------------------------------- */

  /* The travel between the hold and the landing. Fired on the launch rather
     than on the impact, so the blade is heard crossing the frame and the hit
     arrives as its conclusion — the sample's own tail is faded out under the
     strike so the two do not fight over the same 240ms. */
  tl.call(() => sfx.play('slice'), undefined, STRIKER_SIGHT + STRIKER_HOLD);
  tl.call(() => sfx.play('striker-hit'), undefined, IMPACT_AT);
  tl.add(impactFlash(flash, 0.62), IMPACT_AT);
  // the shake is in pixels, so a phone gets the same hit at its own scale:
  // 14px of camera on a 390px stage is four times the event it is on 1920
  tl.add(cameraKick(shake, 14 * Math.max(0.5, k), SCREEN_SHAKE), IMPACT_AT);

  // the instrument panel notices
  tl.to(
    ticks.children,
    { borderColor: 'var(--accent-lit)', duration: 0.05, ease: 'none' },
    IMPACT_AT,
  );
  tl.to(
    ticks.children,
    { borderColor: 'var(--line)', duration: 0.7, ease: 'power2.out' },
    IMPACT_AT + 0.12,
  );

  /* --- the word comes apart --------------------------------------------- */

  letters.forEach((el, i) => {
    const s = clampScatter(SCATTER[i], k, slots[i], stage);
    tl.to(
      el,
      {
        x: s.x,
        y: s.y,
        z: s.z,
        rotation: s.rotate,
        rotationX: s.rotateX,
        rotationY: s.rotateY,
        scale: s.scale,
        opacity: 0.62,
        duration: DESTRUCTION_SCATTER,
        // decelerating outward: this IS the "letters decelerate" of phase 4
        ease: 'power2.out',
      },
      // the letters nearest the entry wound leave a frame or two earlier
      IMPACT_AT + Math.abs(i - STRIKER_INDEX) * 0.012,
    );
  });

  /* --- debris ------------------------------------------------------------ */

  const rand = mulberry32(0x41_4b_4b_41);
  const box = name.getBoundingClientRect();
  const halfW = Math.max(120, box.width / 2);
  const halfH = Math.max(40, box.height / 2);

  fragments.forEach((el) => {
    const x0 = (rand() * 2 - 1) * halfW * 0.92;
    const y0 = (rand() * 2 - 1) * halfH * 0.7;
    const angle = rand() * Math.PI * 2;
    const dist = (90 + rand() * 420) * k;
    const life = FRAGMENT_LIFE * (0.62 + rand() * 0.55);

    tl.fromTo(
      el,
      { x: x0, y: y0, rotation: 0, scale: 1, opacity: 1 },
      {
        // GSAP renders a fromTo's start state the moment it is BUILT unless
        // told otherwise, which put 38 lit particles on screen through the
        // whole assembly and hold. The debris does not exist until it is hit.
        immediateRender: false,
        x: x0 + Math.cos(angle) * dist,
        // a little gravity so the debris does not read as a starburst
        y: y0 + Math.sin(angle) * dist + 110 * k,
        rotation: (rand() * 2 - 1) * 220,
        scale: 0.35 + rand() * 0.4,
        opacity: 0,
        duration: life,
        ease: 'power3.out',
      },
      IMPACT_AT + rand() * 0.05,
    );
  });

  return tl;
}
