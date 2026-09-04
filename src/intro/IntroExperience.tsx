/* ---------------------------------------------------------------------
   IntroExperience — the conductor.

   It owns the DOM, the refs, and one master timeline. The phases are built
   by their own modules and added at explicit computed positions rather
   than chained with relative labels, so the whole choreography reads as a
   list of times in one place and can be scrubbed to any of them.

   Nothing here puts a stacking context between the wordmark and the
   swoosh. Read the note at the top of intro.css before rearranging.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';

import { ASSEMBLING, NAME, flightScale } from '../motion/flightPaths';
import { useReducedMotion } from '../motion/useReducedMotion';
import { useCursorField } from '../motion/useCursorField';
import {
  DESTRUCTION_DELAY,
  DESTRUCTION_SCATTER,
  INTRO_LEAD_IN,
  REDUCED,
  buttonDrop,
  nameLift,
} from '../motion/timings';

import { ASSEMBLY_DURATION, LetterAssembly, buildLetterAssembly } from './LetterAssembly';
import {
  DestructionFragments,
  IMPACT_AT,
  buildDestruction,
  fragmentCount,
} from './DestructionSequence';
import { REASSEMBLY_TOTAL, buildReassembly } from './ReassemblySequence';
import { EnterButton, buildButtonAssembly } from './EnterButton';
import { SwooshEffect } from './SwooshEffect';
import { ExitTransition, type ExitHandle } from './ExitTransition';
import { SoundToggle } from '../site/SoundToggle';
import type { StageCtx } from './types';

type Props = {
  /** the page underneath, which the exit zooms up into view */
  homeRef: RefObject<HTMLDivElement | null>;
  /** called once the doors are open and the intro can unmount */
  onEnter: () => void;
};

export function IntroExperience({ homeRef, onEnter }: Props) {
  const reduced = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [exiting, setExiting] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLDivElement>(null);
  const ticksRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLDivElement>(null);
  const fragmentsRootRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const enterWrapRef = useRef<HTMLDivElement>(null);
  const enterFrameRef = useRef<HTMLSpanElement>(null);
  const enterTextRef = useRef<HTMLSpanElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);

  const glowRef = useRef<HTMLDivElement>(null);
  const lettersRef = useRef<HTMLSpanElement[]>([]);
  const leansRef = useRef<HTMLSpanElement[]>([]);
  const fragmentsRef = useRef<HTMLSpanElement[]>([]);
  const exitRef = useRef<ExitHandle>(null);
  const masterRef = useRef<gsap.core.Timeline | null>(null);

  // Debris count is fixed for the life of the component: a resize mid-intro
  // must not remount particles the timeline is already holding.
  const [fragTotal] = useState(() => fragmentCount(window.innerWidth));

  // Stable ref callbacks, so a re-render does not detach every letter.
  const letterRefs = useMemo(
    () =>
      Array.from({ length: NAME.length }, (_, i) => (el: HTMLSpanElement | null) => {
        if (el) lettersRef.current[i] = el;
      }),
    [],
  );
  const leanRefs = useMemo(
    () =>
      Array.from({ length: NAME.length }, (_, i) => (el: HTMLSpanElement | null) => {
        if (el) leansRef.current[i] = el;
      }),
    [],
  );
  const fragmentRefs = useMemo(
    () =>
      Array.from({ length: fragTotal }, (_, i) => (el: HTMLSpanElement | null) => {
        if (el) fragmentsRef.current[i] = el;
      }),
    [fragTotal],
  );

  /* --- the master timeline ---------------------------------------------- */

  useLayoutEffect(() => {
    const shake = shakeRef.current;
    const name = nameRef.current;
    const flash = flashRef.current;
    const enterWrap = enterWrapRef.current;
    const enterFrame = enterFrameRef.current;
    const enterText = enterTextRef.current;
    const ticks = ticksRef.current;
    const skip = skipRef.current;
    const letters = lettersRef.current.filter(Boolean);
    const fragments = fragmentsRef.current.filter(Boolean);

    if (
      !shake || !name || !flash || !enterWrap || !enterFrame ||
      !enterText || !ticks || letters.length !== NAME.length
    ) {
      return;
    }

    const viewportH = window.innerHeight;

    // Measured here and nowhere else. The assembly tween renders its own
    // start state as soon as it is built, so a rect read from inside a
    // builder would report a letter that is already off-stage.
    const rects = letters.map((el) => el.getBoundingClientRect());

    /* The row reserves a slot for the T from the first frame, so the eight
       letters that actually assemble sit left of centre with a hole on the
       end. This is the nudge that puts them back in the middle of the frame
       until the T turns up to claim its slot. */
    const nameBox = name.getBoundingClientRect();
    const eightCx = (rects[0].left + rects[ASSEMBLING - 1].right) / 2;
    const preOffset = Math.round(nameBox.left + nameBox.width / 2 - eightCx);

    const slots = rects.map((r) => ({
      cx: r.left + r.width / 2 + preOffset,
      cy: r.top + r.height / 2,
    }));

    const ctx: StageCtx = {
      shake,
      name,
      letters,
      fragments,
      flash,
      enterWrap,
      enterFrame,
      enterText,
      ticks,
      skip: skip as HTMLButtonElement,
      k: flightScale(window.innerWidth),
      slots,
      stage: { w: window.innerWidth, h: viewportH },
      preOffset,
    };

    const gctx = gsap.context(() => {
      const tl = gsap.timeline({ onComplete: () => setReady(true) });

      if (reduced) {
        /* the same destination, none of the journey — including the T, so
           the word that appears is the whole word and needs no nudge */
        tl.set(name, { x: 0, y: nameLift(viewportH) }, 0);
        tl.set(enterWrap, { xPercent: -50, y: buttonDrop(viewportH) }, 0);
        tl.fromTo(
          ticks.children,
          { opacity: 0 },
          { opacity: 1, duration: REDUCED.REVEAL },
          0,
        );
        tl.fromTo(
          letters,
          { opacity: 0 },
          {
            opacity: 1,
            duration: REDUCED.REVEAL,
            stagger: REDUCED.STAGGER,
            ease: 'none',
          },
          0,
        );
        tl.fromTo(
          enterWrap,
          { opacity: 0 },
          { opacity: 1, duration: REDUCED.REVEAL, ease: 'none' },
          REDUCED.REVEAL * 0.5,
        );
      } else {
        // eight letters wide until the ninth arrives
        tl.set(name, { x: preOffset }, 0);

        /* --- the field wakes up ------------------------------------------ */
        tl.fromTo(
          ticks.children,
          { opacity: 0, scale: 0.55 },
          { opacity: 1, scale: 1, duration: 0.55, stagger: 0.07, ease: 'power3.out' },
          0.08,
        );
        if (skip) {
          tl.fromTo(skip, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'none' }, 1.3);
        }

        /* --- the four beats, at explicit times ---------------------------- */
        const tAssemble = INTRO_LEAD_IN;
        const tDestroy = tAssemble + ASSEMBLY_DURATION + DESTRUCTION_DELAY;
        const tReassemble = tDestroy + IMPACT_AT + DESTRUCTION_SCATTER;
        const tButton = tReassemble + REASSEMBLY_TOTAL - 0.08;

        tl.add(buildLetterAssembly(ctx), tAssemble);
        tl.add(buildDestruction(ctx), tDestroy);
        tl.add(buildReassembly(ctx), tReassemble);
        tl.add(buildButtonAssembly(ctx, viewportH), tButton);
      }

      masterRef.current = tl;

      if (import.meta.env.DEV) {
        // A scrub handle, so the choreography can be inspected frame by
        // frame instead of by watching it go past. Dev only.
        (window as unknown as Record<string, unknown>).__intro = {
          tl,
          duration: () => tl.duration(),
          seek: (t: number) => {
            tl.pause();
            tl.seek(t, false);
          },
          play: () => tl.play(),
        };
      }
    }, rootRef);

    return () => {
      gctx.revert();
      masterRef.current = null;
    };
  }, [reduced]);

  /* --- the skip affordance ----------------------------------------------- */

  const skipIntro = useCallback(() => {
    const tl = masterRef.current;
    if (tl) {
      // render the settled state without firing eight phases of callbacks
      tl.progress(1, true);
      tl.pause();
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || !skipRef.current) return;
    gsap.to(skipRef.current, { autoAlpha: 0, duration: 0.3, ease: 'none' });
  }, [ready]);

  /* --- keep the settled composition true through a resize ----------------- */

  useEffect(() => {
    if (!ready || exiting) return;
    const onResize = () => {
      const h = window.innerHeight;
      if (nameRef.current) gsap.set(nameRef.current, { y: nameLift(h) });
      if (enterWrapRef.current) {
        gsap.set(enterWrapRef.current, { xPercent: -50, y: buttonDrop(h) });
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [ready, exiting]);

  /* --- the cursor field ---------------------------------------------------- */

  // Only once the sequence has settled. While the letters are still flying,
  // their measured centres are meaningless and the field would be pulling on
  // positions the timeline is about to overwrite anyway.
  useCursorField({
    rootRef,
    items: () => leansRef.current,
    glowRef,
    active: ready && !exiting,
    reduced,
  });

  /* --- the door ----------------------------------------------------------- */

  const handleEnter = useCallback(() => {
    if (exiting || !ready) return;
    setExiting(true);
    exitRef.current?.run(onEnter);
  }, [exiting, ready, onEnter]);

  return (
    <div className="intro" ref={rootRef}>
      <div className="intro__shake" ref={shakeRef}>

        {/* Behind the type, not over it.

            This used to sit outside the shaken group entirely and paint on
            top of everything, and a screened red wash over white letters
            turns them pink at exactly the moment they are supposed to look
            hardest. Down here it reads as light thrown by the hit, which is
            what it is, and it shakes with the camera because it belongs to
            the world rather than to the frame. */}
        <div className="flash" ref={flashRef} aria-hidden="true" />

        <div className="ticks" ref={ticksRef} aria-hidden="true">
          <span className="tick tick--tl" />
          <span className="tick tick--tr" />
          <span className="tick tick--bl" />
          <span className="tick tick--br" />
        </div>

        <div className="stage">
          <LetterAssembly
            nameRef={nameRef}
            registerLetter={(i) => letterRefs[i]}
            registerLean={(i) => leanRefs[i]}
          />
          <EnterButton
            wrapRef={enterWrapRef}
            shakeRef={shakeRef}
            glowRef={glowRef}
            frameRef={enterFrameRef}
            textRef={enterTextRef}
            ready={ready && !exiting}
            reduced={reduced}
            onEnter={handleEnter}
          />
        </div>

        <DestructionFragments
          fragmentsRef={fragmentsRootRef}
          registerFragment={(i) => fragmentRefs[i]}
          count={fragTotal}
        />

        {!reduced && <SwooshEffect active={ready && !exiting} />}
        {/* a light, not a thing in the scene: it stays out of the shaken
            group so the camera can move without dragging a blend layer
            around with it */}
      </div>

      <div className="glow" ref={glowRef} aria-hidden="true" />

      {/* Here rather than only in the nav, because pressing it is the
          gesture that opens the audio context — and by the time the nav
          exists the sequence this would have been the soundtrack to is
          already over. */}
      <SoundToggle where="intro" />

      {!reduced && (
        <button type="button" className="skip label" ref={skipRef} onClick={skipIntro}>
          Skip
        </button>
      )}

      <ExitTransition
        handleRef={exitRef}
        shakeRef={shakeRef}
        flashRef={flashRef}
        buttonRef={enterWrapRef}
        homeRef={homeRef}
        reduced={reduced}
      />
    </div>
  );
}
