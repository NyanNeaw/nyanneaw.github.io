/* ---------------------------------------------------------------------
   Phase 5 — the door.

   The border does not fade in, it is drawn: a clip-path wipe opens the
   rectangle out from its own centre line, which keeps every edge a true
   hairline the whole way. Scaling a 1px border to build it would have
   taken that border to a third of a pixel and it would have disappeared
   in the middle of its own assembly.

   Hover is one scale step, one border colour, one red pip — and the whole
   scene rumbling behind it. The magnetic pull is 28% of the pointer offset,
   capped, and only on real pointers.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import { useEffect, useRef, type Ref, type RefObject } from 'react';
import {
  BUTTON_ASSEMBLE,
  NAME_SHIFT_UP,
  buttonDrop,
  nameLift,
} from '../motion/timings';
import { sfx } from '../motion/audio';
import type { StageCtx } from './types';

const MAGNET_STRENGTH = 0.28;
const MAGNET_MAX = 18;
/** How much the door grows under the cursor. Big enough to read as the
    button coming to meet you rather than as a hover state. */
const HOVER_SCALE = 1.26;
/** How hard the scene shakes while the door is hovered, in px. */
const RUMBLE = 3.6;
const RUMBLE_TILT = 0.14;

type Props = {
  wrapRef: Ref<HTMLDivElement>;
  /** the whole painted scene, which rumbles while the door is under the cursor */
  shakeRef: RefObject<HTMLDivElement | null>;
  /** the cursor light, which stands down while the door has the pointer */
  glowRef: RefObject<HTMLDivElement | null>;
  frameRef: Ref<HTMLSpanElement>;
  textRef: Ref<HTMLSpanElement>;
  /** false until the intro has settled - the door is not open yet */
  ready: boolean;
  reduced: boolean;
  onEnter: () => void;
};

export function EnterButton({
  wrapRef,
  shakeRef,
  glowRef,
  frameRef,
  textRef,
  ready,
  reduced,
  onEnter,
}: Props) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = buttonRef.current;
    if (!el || !ready) return;
    if (reduced || !window.matchMedia('(pointer: fine)').matches) return;

    const xTo = gsap.quickTo(el, 'x', { duration: 0.42, ease: 'power3' });
    const yTo = gsap.quickTo(el, 'y', { duration: 0.42, ease: 'power3' });
    const clamp = gsap.utils.clamp(-MAGNET_MAX, MAGNET_MAX);

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      xTo(clamp((e.clientX - (r.left + r.width / 2)) * MAGNET_STRENGTH));
      yTo(clamp((e.clientY - (r.top + r.height / 2)) * MAGNET_STRENGTH));
    };
    /* The whole scene rumbles while the door is under the cursor.

       `repeatRefresh` re-evaluates the function-based values on every loop,
       so this is a fresh random offset roughly eighteen times a second
       rather than the same three-frame pattern cycling — which is the
       difference between something under load and something oscillating. */
    const scene = shakeRef.current;
    const glow = glowRef.current;
    const root = el.closest('.intro');
    const rumble = scene
      ? gsap.timeline({ repeat: -1, repeatRefresh: true, paused: true }).to(scene, {
          x: () => gsap.utils.random(-RUMBLE, RUMBLE),
          y: () => gsap.utils.random(-RUMBLE, RUMBLE),
          rotation: () => gsap.utils.random(-RUMBLE_TILT, RUMBLE_TILT),
          duration: 0.055,
          ease: 'none',
        })
      : null;

    /* Ignition, then a hum.

       A blade does not fade up — it strikes, overshoots, and settles, and
       then it never quite holds still. `repeatRefresh` re-rolls the target
       on every loop so the flicker is genuinely unsteady rather than a
       three-frame pattern cycling, and everything here moves one number that
       only feeds opacities on composited layers, so the hum runs for free.

       Every timeline is held and killed by hand. `gsap.killTweensOf` was
       doing this job and doing it wrong twice over: it kills the TWEENS on a
       target but not the TIMELINE that owns them, so dousing mid-ignition
       left that timeline running to fire its `onComplete` and start the
       flicker again — the glow came back with the pointer somewhere else.
       And it killed the hum's own child tween in passing, which removes it
       from its timeline, so the hum only ever ran on the first hover. */
    let igniteTl: gsap.core.Timeline | null = null;
    let flickerTl: gsap.core.Timeline | null = null;
    let douseTw: gsap.core.Tween | null = null;

    const stopBlade = () => {
      igniteTl?.kill();
      igniteTl = null;
      flickerTl?.kill();
      flickerTl = null;
      douseTw?.kill();
      douseTw = null;
    };

    const hum = () => {
      if (!scene) return;
      // built fresh each time rather than paused and reused, so it can never
      // be resumed in a half-killed state
      flickerTl = gsap.timeline({ repeat: -1, repeatRefresh: true }).to(scene, {
        '--blade': () => gsap.utils.random(0.86, 1.03),
        duration: 0.1,
        ease: 'none',
      });
    };

    const ignite = () => {
      if (!scene) return;
      stopBlade();
      igniteTl = gsap
        .timeline({
          onComplete: () => {
            igniteTl = null;
            hum();
          },
        })
        // `to`, not `fromTo`: re-igniting part way through a douse should
        // pick up from wherever the blade actually is rather than snapping
        // back to black first
        .to(scene, { '--blade': 1.4, duration: 0.07, ease: 'power3.out' })
        .to(scene, { '--blade': 1, duration: 0.26, ease: 'power2.out' });
    };

    const douse = () => {
      if (!scene) return;
      stopBlade();
      douseTw = gsap.to(scene, { '--blade': 0, duration: 0.28, ease: 'power2.in' });
    };

    const onOver = () => {
      gsap.to(el, { scale: HOVER_SCALE, duration: 0.34, ease: 'power3.out' });
      rumble?.restart(true);
      ignite();
      /* The cursor light stands down. It is redundant once the door has its
         own hover state and the scene is shaking, and it is the one blend-
         weight left over a moving group — keeping it lit through the rumble
         cost half the frame rate. */
      glow?.style.setProperty('--fdim', '0');
    };
    const onOut = () => {
      xTo(0);
      yTo(0);
      gsap.to(el, { scale: 1, duration: 0.4, ease: 'power3.out' });
      rumble?.pause();
      douse();
      glow?.style.setProperty('--fdim', '1');
      if (scene) gsap.to(scene, { x: 0, y: 0, rotation: 0, duration: 0.22, ease: 'power2.out' });
    };

    /* Focus lights the blade too.

       The CSS half of the effect answers `:focus-visible` as well as
       `:hover`, so without this a keyboard user — or anyone whose focus
       landed on the door — got the text glowing with none of the bloom
       behind it, which looks like the glow firing at random with no pointer
       anywhere near it. */
    const onFocus = () => {
      if (el.matches(':focus-visible')) ignite();
    };
    const onBlur = () => {
      if (!el.matches(':hover')) douse();
    };

    /* And a way out. The scene rumbles and the button scales while it is
       hovered, so the button can move out from under a stationary pointer
       without the browser ever generating a `pointerleave` — and the blade
       stays lit with the cursor somewhere else entirely. Anything leaving
       the intro at all puts it out. */
    const onRootLeave = () => {
      if (!el.matches(':focus-visible')) onOut();
    };

    el.addEventListener('pointerenter', onOver);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onOut);
    el.addEventListener('focus', onFocus);
    el.addEventListener('blur', onBlur);
    root?.addEventListener('pointerleave', onRootLeave);

    return () => {
      el.removeEventListener('pointerenter', onOver);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onOut);
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('blur', onBlur);
      root?.removeEventListener('pointerleave', onRootLeave);
      rumble?.kill();
      stopBlade();
      if (scene) gsap.set(scene, { '--blade': 0 });
      gsap.killTweensOf(el);
      gsap.set(el, { x: 0, y: 0, scale: 1 });
      // instant, not eased: the exit clones the scene a fifth of a second
      // from here and a rumble frozen into both panels would be visible
      if (scene) gsap.set(scene, { x: 0, y: 0, rotation: 0 });
      glow?.style.removeProperty('--fdim');
    };
  }, [ready, reduced, shakeRef, glowRef]);

  return (
    <div className="enter-wrap" ref={wrapRef}>
      <button
        type="button"
        className="enter label"
        ref={buttonRef}
        onClick={onEnter}
        tabIndex={ready ? 0 : -1}
        aria-hidden={!ready}
      >
        <span className="enter__frame" ref={frameRef} aria-hidden="true" />
        <span className="enter__pip" aria-hidden="true" />
        <span className="enter__text" ref={textRef}>
          Enter Experience
        </span>
      </button>
    </div>
  );
}

/**
 * The name gives up the centre and the button draws itself in underneath.
 * The viewport height is passed in rather than read here, so the whole
 * master timeline is built against a single measurement.
 */
export function buildButtonAssembly(
  ctx: StageCtx,
  viewportH: number,
): gsap.core.Timeline {
  const { name, enterWrap, enterFrame, enterText } = ctx;
  const tl = gsap.timeline();
  const drop = buttonDrop(viewportH);
  const at = NAME_SHIFT_UP * 0.5;

  tl.to(
    name,
    { y: nameLift(viewportH), duration: NAME_SHIFT_UP, ease: 'power3.inOut' },
    0,
  );

  tl.fromTo(
    enterWrap,
    { xPercent: -50, y: drop + 16, opacity: 0, scale: 0.95 },
    { y: drop, opacity: 1, duration: 0.32, ease: 'power2.out' },
    at,
  );

  // the border wipes open from its own centre line
  tl.fromTo(
    enterFrame,
    { clipPath: 'inset(0% 50% 0% 50%)' },
    {
      clipPath: 'inset(0% 0% 0% 0%)',
      duration: BUTTON_ASSEMBLE * 0.62,
      ease: 'power3.out',
    },
    at,
  );

  // the label arrives once there is a frame for it to arrive into
  tl.fromTo(
    enterText,
    { opacity: 0, y: 9 },
    { opacity: 1, y: 0, duration: BUTTON_ASSEMBLE * 0.45, ease: 'power2.out' },
    at + BUTTON_ASSEMBLE * 0.34,
  );

  // slight overshoot, then settle
  tl.to(
    enterWrap,
    { scale: 1.028, duration: BUTTON_ASSEMBLE * 0.55, ease: 'power3.out' },
    at,
  );
  tl.to(
    enterWrap,
    { scale: 1, duration: BUTTON_ASSEMBLE * 0.38, ease: 'power2.inOut' },
    at + BUTTON_ASSEMBLE * 0.55,
  );

  tl.call(() => sfx.play('button-assemble'), undefined, at);

  return tl;
}

export const BUTTON_TOTAL = NAME_SHIFT_UP * 0.5 + BUTTON_ASSEMBLE;
