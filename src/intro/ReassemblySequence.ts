/* ---------------------------------------------------------------------
   Phase 4 — Reassembly.

   Phase 1 was eight separate arrivals. This is nine at once — the T that
   broke the word comes home with the pieces it scattered. The letters
   gather,
   then come home together on an accelerating ease and stop dead — the
   opposite shape of the outward flight, which is exactly why it reads as
   deliberate rather than as the word falling back together.

   The only give in it is a 3.8% compression on arrival that releases over
   a quarter of a second. That is the "locked in", and it is the whole
   difference between a hard settle and a hard stop.

   This is also where the word finally squares up. Phase 1 left every letter
   a few pixels and a degree off true; the unison pull here goes to exactly
   zero on y and rotation, so AKKARAWA was assembled and AKKARAWAT is
   aligned. The correction is the point of the lock.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import { SCATTER, clampScatter } from '../motion/flightPaths';
import {
  REASSEMBLY_DURATION,
  REASSEMBLY_HANG,
  REASSEMBLY_SETTLE,
} from '../motion/timings';
import { sfx } from '../motion/audio';
import { cameraKick, impactFlash, metalStrike } from './ImpactSequence';
import type { StageCtx } from './types';

/** How far short of the slot the letters arrive before releasing. */
const COMPRESSION = 0.962;

export function buildReassembly(ctx: StageCtx): gsap.core.Timeline {
  const { letters, name, shake, flash, k, slots, stage } = ctx;
  const tl = gsap.timeline();

  /* --- hang: the outward travel is spent, and the word gathers ---------- */

  letters.forEach((el, i) => {
    const s = clampScatter(SCATTER[i], k, slots[i], stage);
    tl.to(
      el,
      {
        x: s.x * 0.9,
        y: s.y * 0.9,
        z: s.z * 0.9,
        // the trail draws the smear now, and a hanging letter is not
        // travelling, so there is nothing here to smear
        opacity: 0.78,
        duration: REASSEMBLY_HANG,
        ease: 'sine.inOut',
      },
      0,
    );
  });

  tl.call(() => sfx.play('reassemble'), undefined, REASSEMBLY_HANG * 0.75);

  /* --- the pull home, in unison ----------------------------------------- */

  const pull = REASSEMBLY_DURATION * 0.86;
  const landing = REASSEMBLY_HANG + pull;

  /* The row gives back the nudge it was carrying while the T's slot stood
     empty. It happens under cover of the pull, so what is seen is a word
     settling into the middle of the frame rather than a row sliding. */
  tl.to(
    name,
    { x: 0, duration: pull, ease: 'power2.inOut' },
    REASSEMBLY_HANG,
  );

  tl.to(
    letters,
    {
      x: 0,
      y: 0,
      z: 0,
      rotation: 0,
      rotationX: 0,
      rotationY: 0,
      scale: COMPRESSION,
      opacity: 1,
      // belt and braces: whatever any earlier phase left on a letter,
      // the word that locks is sharp
      filter: 'blur(0px)',
      duration: pull,
      ease: 'power3.in',
    },
    REASSEMBLY_HANG,
  );

  /* --- locked in --------------------------------------------------------- */

  tl.to(letters, { scale: 1, duration: REASSEMBLY_SETTLE, ease: 'power4.out' }, landing);
  tl.add(cameraKick(shake, 9 * Math.max(0.5, k), REASSEMBLY_SETTLE * 1.7), landing);
  tl.add(impactFlash(flash, 0.34), landing);
  /* The peak of the whole sequence, and now the only place the sub boom
     plays. `lock` is the metallic snap and `boom` is the weight underneath
     it — same frame, because they are one event: the attack and the body of
     the name arriving. */
  tl.call(() => sfx.play('lock'), undefined, landing);
  tl.call(() => sfx.play('boom'), undefined, landing);

  /* The two ends take the hit hardest, and they take it along the line they
     came in on — the leading A converging rightward, the T leftward. Giving
     the outer letters their own contact is what stops nine simultaneous
     arrivals reading as one soft landing. */
  tl.add(metalStrike(letters[0], 1, 0), landing + 0.03);
  tl.add(metalStrike(letters[letters.length - 1], -1, 0), landing + 0.03);


  return tl;
}

export const REASSEMBLY_TOTAL =
  REASSEMBLY_HANG + REASSEMBLY_DURATION * 0.86 + REASSEMBLY_SETTLE;
