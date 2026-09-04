/* ---------------------------------------------------------------------
   Idle — the light sweep.

   Two sibling layers, never wrapped in a shared transformed div. That is
   not a style preference: anything that creates a stacking context also
   closes off a blend group, so a wrapper would isolate these two from the
   type they are supposed to be inverting and the effect would silently
   degrade into a grey smear. They are siblings of the wordmark inside
   `.intro__shake`, and one tween drives both.

   The band is white through `difference` — over the near-black ground it
   comes back light, over the off-white letters it comes back near-black.
   That is the local inversion, done by the compositor rather than by a
   second copy of the text under a mask.

   The core is the same box with the colour pushed into its leading edge,
   screened so it reads as a light source. It is the only red on screen
   until something gets hit. A third, wider and much fainter, screens a
   bloom under both so the page lifts as the light travels over it rather
   than only the strip under the blade. One x tween drives all three — the
   offsets are geometry, not extra tweens.

   Three, not four. A fourth layer supplying a trailing smear was another
   full-height blend pass, and blend passes are what this effect is made of
   and also what it costs: four of them dropped the sweep to twenty frames
   a second. The bloom's trailing shoulder does the same job for free.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { SWOOSH_DURATION, SWOOSH_INTERVAL } from '../motion/timings';
import { sfx } from '../motion/audio';

/** Degrees off vertical. Enough to read as a sweep, not as a wipe. */
const TILT = -8;

type Props = {
  /** the surface has settled and the light may run */
  active: boolean;
  /** 'loop' keeps sweeping; 'once' is a single pass and then silence */
  mode?: 'loop' | 'once';
  /** seconds before the first sweep in 'once' mode */
  delay?: number;
};

export function SwooshEffect({ active, mode = 'loop', delay = 0.35 }: Props) {
  const bloomRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const coreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bloom = bloomRef.current;
    const band = bandRef.current;
    const core = coreRef.current;
    if (!bloom || !band || !core || !active) return;

    // paint order matters: the bloom goes down FIRST so the band inverts a
    // slightly lit ground rather than the bloom lifting the inverted letters
    // back out of the inversion
    const layers = [bloom, band, core];
    let sweep: gsap.core.Timeline | null = null;
    let pending: gsap.core.Tween | null = null;

    const cross = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const bw = band.offsetWidth;
      // a tilted tall box reaches further sideways than its own width
      const lean = h * Math.abs(Math.sin((TILT * Math.PI) / 180)) * 1.35;
      const from = -(bw + lean + 24);
      const to = w + lean + 24;

      sfx.play('swoosh');

      sweep = gsap
        .timeline({
          onComplete: () => {
            // back out of the paint tree between sweeps. A `mix-blend-mode`
            // layer costs its group a full re-rasterisation whenever
            // anything in that group moves, and it costs it at opacity zero
            // too — these are idle for most of the cycle and were charging
            // the camera for the privilege.
            gsap.set(layers, { display: 'none' });
            if (mode === 'loop') schedule();
          },
        })
        .set(layers, { display: 'block' })
        .fromTo(
          layers,
          { x: from, rotation: TILT, opacity: 0 },
          { x: to, duration: SWOOSH_DURATION, ease: 'power1.inOut' },
          0,
        )
        .to(layers, { opacity: 1, duration: SWOOSH_DURATION * 0.16 }, 0)
        .to(
          layers,
          { opacity: 0, duration: SWOOSH_DURATION * 0.2 },
          SWOOSH_DURATION * 0.8,
        );
    };

    const schedule = () => {
      const [lo, hi] = SWOOSH_INTERVAL;
      pending = gsap.delayedCall(lo + Math.random() * (hi - lo), cross);
    };

    if (mode === 'once') {
      // one pass, to say the page has arrived
      pending = gsap.delayedCall(delay, cross);
    } else {
      schedule();
    }

    return () => {
      pending?.kill();
      sweep?.kill();
      gsap.killTweensOf(layers);
      gsap.set(layers, { opacity: 0, display: 'none' });
    };
  }, [active, mode, delay]);

  return (
    <>
      <div className="swoosh swoosh--bloom" ref={bloomRef} aria-hidden="true" />
      <div className="swoosh swoosh--band" ref={bandRef} aria-hidden="true" />
      <div className="swoosh swoosh--core" ref={coreRef} aria-hidden="true" />
    </>
  );
}
