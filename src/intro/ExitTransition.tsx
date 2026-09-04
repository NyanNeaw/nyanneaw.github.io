/* ---------------------------------------------------------------------
   Phase 6 — the doors, the tunnel, the boom.

   Three movements on one timeline:

   1. The scene freezes and splits. The halves part SLOWLY — this is the
      held breath, and it is the longest single beat in the piece.
   2. What is behind them is not the homepage sitting still. It is the
      homepage a long way off and rushing forward, and the gap between the
      doors is a window onto that, widening the whole time.
   3. It arrives. Doors gone, page overshooting its size and settling.

   The split is done by cloning the settled scene into two clipped panels
   rather than building it twice. By the time this runs GSAP has written
   every letter's final transform as an inline style, so `cloneNode(true)`
   is a pixel-exact freeze of what is on screen — including a sweep caught
   mid-cross — with none of the ref plumbing or duplicate-timeline risk of a
   second live copy.

   Each panel carries its own `clip-path`, and clip resolves in the
   element's own coordinate space before its transform maps it to the
   screen. Translating a panel therefore takes its half of the picture with
   it, which is what makes this read as two doors rather than as a mask
   sliding over a still image.

   --------------------------------------------------------------------- */

import gsap from 'gsap';
import { useImperativeHandle, useRef, type RefObject } from 'react';
import {
  EXIT_BOOM,
  EXIT_DURATION,
  EXIT_REACT,
  EXIT_SLICE,
  REDUCED,
} from '../motion/timings';
import { sfx } from '../motion/audio';
import { cameraKick, impactFlash } from './ImpactSequence';

export type ExitHandle = {
  /** Play the exit. `onDone` fires once the homepage owns the screen. */
  run: (onDone: () => void) => void;
};

type Props = {
  handleRef: RefObject<ExitHandle | null>;
  shakeRef: RefObject<HTMLDivElement | null>;
  flashRef: RefObject<HTMLDivElement | null>;
  buttonRef: RefObject<HTMLDivElement | null>;
  homeRef: RefObject<HTMLDivElement | null>;
  reduced: boolean;
};

/** How far apart the doors get before the boom finishes the job. */
const DOORS_BEFORE_BOOM = 64;

export function ExitTransition({
  handleRef,
  shakeRef,
  flashRef,
  buttonRef,
  homeRef,
  reduced,
}: Props) {
  const panelsRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const seamRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(handleRef, () => ({
    run(onDone: () => void) {
      const shake = shakeRef.current;
      const panels = panelsRef.current;
      const left = leftRef.current;
      const right = rightRef.current;
      const seam = seamRef.current;
      const home = homeRef.current;
      const flash = flashRef.current;
      const button = buttonRef.current;

      if (!shake || !panels || !left || !right || !seam || !home) {
        onDone();
        return;
      }

      if (reduced) {
        gsap
          .timeline({ onComplete: onDone })
          .to(shake, { opacity: 0, duration: REDUCED.EXIT, ease: 'none' }, 0)
          .fromTo(home, { opacity: 0.6 }, { opacity: 1, duration: REDUCED.EXIT, ease: 'none' }, 0);
        return;
      }

      home.style.willChange = 'transform, opacity';

      const tl = gsap.timeline({
        onComplete: () => {
          home.style.willChange = '';
          gsap.set(home, { clearProps: 'transform,opacity' });
          onDone();
        },
      });

      /* --- 1. the button acknowledges, the scene freezes ----------------- */

      if (button) {
        tl.to(button, { scale: 0.955, duration: EXIT_REACT * 0.42, ease: 'power2.in' }, 0);
        tl.to(button, { scale: 1.015, duration: EXIT_REACT * 0.58, ease: 'power2.out' }, EXIT_REACT * 0.42);
      }
      if (flash) tl.add(impactFlash(flash, 0.26), EXIT_REACT * 0.3);

      tl.call(
        () => {
          left.replaceChildren(shake.cloneNode(true));
          right.replaceChildren(shake.cloneNode(true));
          shake.style.visibility = 'hidden';
          panels.dataset.active = 'true';
        },
        undefined,
        EXIT_REACT,
      );

      /* --- the cut ------------------------------------------------------ */

      /* The blade does not grow, it is simply there — a cut is not a wipe.
         It arrives at full length in one frame, the frame jolts, and the two
         halves are already a dozen pixels apart and vertically sheared by
         the time anyone can see them, because that is what being cut looks
         like. The slow part starts after this, not instead of it. */
      /* The cut, and the one sound the exit gets.

         The blade sample the T swings on the way in comes back here, on the
         frame the seam appears and the two halves are thrown clear of it.
         Same object doing the same thing to the composition: cutting it.

         The exit is otherwise still silent — no boom, nothing on the press
         itself. This lands 200ms after the button, on the cut, not on the
         click. */
      tl.call(() => sfx.play('slice'), undefined, EXIT_REACT);
      tl.set(seam, { scaleY: 1, opacity: 1 }, EXIT_REACT);
      tl.to(seam, { opacity: 0, duration: EXIT_SLICE * 2.4, ease: 'power2.in' }, EXIT_REACT + 0.05);
      tl.add(cameraKick(panels, 9, EXIT_SLICE * 1.6), EXIT_REACT);

      // the jolt: both halves are thrown clear of the cut, and sheared
      tl.to(left, { x: -15, y: -5, duration: EXIT_SLICE, ease: 'power4.out' }, EXIT_REACT);
      tl.to(right, { x: 15, y: 5, duration: EXIT_SLICE, ease: 'power4.out' }, EXIT_REACT);

      /* --- 2. the doors part, and the tunnel opens behind them ----------- */

      const open = EXIT_REACT + EXIT_SLICE;

      // slow and building, not a snap: `power2.in` spends the first half of
      // the travel barely moving, which is what makes the second half read
      // as something being pulled apart
      tl.to(left, { xPercent: -DOORS_BEFORE_BOOM, duration: EXIT_DURATION, ease: 'power2.in' }, open);
      tl.to(right, { xPercent: DOORS_BEFORE_BOOM, duration: EXIT_DURATION, ease: 'power2.in' }, open);

      // and the page itself, a long way off and coming
      tl.fromTo(
        home,
        { scale: 0.42, opacity: 0.35 },
        { scale: 0.9, opacity: 0.92, duration: EXIT_DURATION, ease: 'power2.in' },
        open,
      );

      /* --- 3. arrival ---------------------------------------------------- */

      const boom = open + EXIT_DURATION;

      /* There is no bloom of light here any more.

         The arrival used to open a white-cored, red-rimmed circle across
         the whole frame on this beat. Removed on request — and the timing
         it was filling is left exactly as it was, because the beat was
         never the light: it is the doors finishing their travel and the
         page overshooting and settling behind them. */

      // the doors finish the trip they were already on, fast, giving back
      // the sideways jolt the cut gave them
      tl.to(left, { x: 0, y: 0, xPercent: -100, duration: EXIT_BOOM * 0.8, ease: 'power3.in' }, boom);
      tl.to(right, { x: 0, y: 0, xPercent: 100, duration: EXIT_BOOM * 0.8, ease: 'power3.in' }, boom);

      /* And the page lands — past where it is going, then back.

         Arriving exactly on 1 reads as a zoom that ran out of runway. The
         overshoot is what makes it read as something that has been THROWN
         here and has to settle. */
      tl.to(home, { scale: 1.055, opacity: 1, duration: EXIT_BOOM * 0.78, ease: 'power3.out' }, boom);
      tl.to(home, { scale: 1, duration: EXIT_BOOM * 1.5, ease: 'power2.inOut' }, boom + EXIT_BOOM * 0.78);
    },
  }));

  return (
    <>
      <div className="panels" ref={panelsRef} data-active="false" aria-hidden="true">
        <div className="panel panel--l" ref={leftRef} />
        <div className="panel panel--r" ref={rightRef} />
      </div>

      <div className="seam" ref={seamRef} aria-hidden="true" />
    </>
  );
}
