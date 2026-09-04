/* ---------------------------------------------------------------------
   FX — the one place effects come from.

   Everything cinematic on this site is triggered through this module and
   nowhere else. Not because centralising is tidy, but because these effects
   fight each other if they are not: two things writing `transform` on the
   camera, three things writing `--rgb`, a flash that outlives the shake it
   belonged to. So the controller is built around CHANNELS.

   A channel is one property owner. Starting anything on a channel kills
   whatever was there and resets that channel's properties first, which is
   what makes rapid, interrupting interaction safe — mash a nav item six
   times during a transition and you get six clean transitions, not one
   smeared composite with a stuck flash on top.

     cam     transform on the camera element     shake, zoom bursts
     flash   one full-bleed opacity              impact frames
     chroma  --rgb, a single number in px        RGB separation
     tear    five slices' transforms             frame tearing
     scan    scanline opacity                    digital distortion

   THE TIMING MODEL

   Everything here is built to one shape, borrowed from how anime action is
   actually cut:

     silence → anticipation → acceleration → IMPACT → hold → clean reveal

   The hold after the impact is the part people leave out, and it is the
   part that makes the rest read as violence rather than as animation. A
   frame that keeps moving through its own impact has no impact in it.

   WHAT THIS DELIBERATELY DOES NOT DO

   No effect runs continuously. The resting state of this site is a still,
   readable page: grain and vignette at ambient level and nothing else. Every
   other channel is a burst with a decay, and `reset()` returns all of them.

   LAYERS VERSUS DEFORMATION, which is the distinction this module got
   wrong the first time.

   A flash is light added to a frame, and scanlines are something the frame
   is being viewed through. Those are honestly layers, and they stay layers.

   Separation and tearing are not. They are things that happen TO the
   composition, and the first version faked both — a coloured text-shadow
   behind a glyph, and five opaque bands laid over the page — which is why
   the code had to admit "text only" and "slicing, not buffer tearing" in
   its own comments. Both now run through real filter graphs in
   `filters.ts` and act on every pixel of the actual content: type,
   photographs, hairlines and all.

   No WebGL, and that is not a compromise. The expensive thing about a
   filter is re-running it, not having it; a small set of fixed graphs that
   an effect steps between costs ten rasterisations across a burst instead
   of sixty, and a transform on the same element happens after the filter
   and never re-runs it. That is how the gallery's lens works, and it is the
   same technique here.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import {
  TEAR_VARIANTS,
  chromaLevel,
  chromaPx,
  setFilter,
  tearLevel,
} from './filters';

/* --- the vocabulary, in one place ------------------------------------ */

/* VELOCITY ALMOST NEVER FIRES A FILTER, and it took a regression to learn
   why it must not.

   The first version let the velocity bias feed the level directly. A single
   ordinary sweep of the cursor across the certificate wall reached level 1
   — a page-wide rasterisation — and put TEN frames over 50ms into what had
   been a clean 16.7ms hover. Continuous input driving a whole-page filter
   is exactly the thing this design exists to avoid, and it walked straight
   back in through the one door left open.

   So only the top of the velocity range contributes anything at all, and
   what it contributes is capped below the second level. A deliberate whip
   of the hand fringes the page slightly; moving the mouse does not. */

/** below this fraction of full speed, velocity contributes nothing */
const BIAS_FLOOR = 0.82;

/** and the most it can ever contribute — held under level 2 */
const BIAS_CEIL = 0.3;

/** how fast a burst falls back to a clean image */
const CHROMA_DECAY = 0.42;

/** px the camera travels at full shake */
const SHAKE_MAX = 15;

/** how many discrete throws a shake is made of. Odd, so it ends off-centre
    before the settle rather than arriving home twice. */
const SHAKE_STEPS = 7;

const SHAKE_DURATION = 0.34;

/** an impact frame never goes fully white: that reads as a bug, not a hit */
const FLASH_PEAK = 0.82;
const FLASH_IN = 0.045;
const FLASH_OUT = 0.24;

/** the hold after an impact — short, and the whole point */
const HOLD = 0.075;

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

export type FxStage = {
  /** what shakes, and what the channel split is applied to */
  cam: HTMLElement;
  /** what tears. Nested inside the camera, so the two filters compose by
      nesting rather than by fighting over one `filter` property. */
  content: HTMLElement;
  flash: HTMLElement;
  scan: HTMLElement;
};

type Channel = 'cam' | 'flash' | 'chroma' | 'tear' | 'scan';

/** what is allowed to raise the continuous separation baseline */
export type BiasSource = 'pointer' | 'scroll';

class Fx {
  private stage: FxStage | null = null;
  private live = new Map<Channel, gsap.core.Timeline>();
  /* two sources of continuous separation, kept apart so neither can stamp
     on the other's value: the loudest one wins, rather than the last one */
  private biases: Record<BiasSource, number> = { pointer: 0, scroll: 0 };
  private burst = 0;
  private hidden = false;

  /* which filter each target currently carries. The whole technique rests
     on not writing a filter that is already there. */
  private filters = new Map<HTMLElement, string>();
  private appliedChroma = -1;

  /** true when the reader has asked for less, or the tab is not visible */
  reduced = false;

  /* --- lifecycle ---------------------------------------------------- */

  mount(stage: FxStage): () => void {
    this.stage = stage;

    /* A tab nobody is looking at does not get to run effects. This is not
       only politeness: gsap keeps its ticker alive in a hidden tab, and a
       decaying burst that finishes while the page is backgrounded would be
       invisible work that still costs a wake-up. */
    const onVisibility = () => {
      this.hidden = document.visibilityState === 'hidden';
      if (this.hidden) this.reset();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      this.reset();
      this.stage = null;
    };
  }

  /** true when an effect is allowed to run at all */
  private get on(): boolean {
    return Boolean(this.stage) && !this.reduced && !this.hidden;
  }

  /**
   * ...and true when the EXPENSIVE ones are, which is a narrower question.
   *
   * A flash is an opacity and a shake is a translate; both are free
   * anywhere. A filter graph over a whole page is neither, and a phone
   * rasterises it on the CPU. The gallery draws exactly this line at 901px
   * for exactly this reason, so the site draws it in the same place — and
   * because the filters are the only thing behind this gate, a phone still
   * gets the flash, the shake and the hold. It gets the edit;
   * it does not get the lens.
   */
  private get heavy(): boolean {
    return this.on && window.matchMedia('(min-width: 901px)').matches;
  }

  /**
   * Take a channel. Kills whatever owned it and hands back a fresh timeline
   * that will release the channel when it finishes.
   *
   * This is the single mechanism that keeps two effects from writing the
   * same property. Everything public below goes through it.
   */
  private claim(channel: Channel): gsap.core.Timeline {
    this.live.get(channel)?.kill();
    const tl = gsap.timeline({
      onComplete: () => {
        if (this.live.get(channel) === tl) this.live.delete(channel);
      },
    });
    this.live.set(channel, tl);
    return tl;
  }

  /* --- chromatic aberration ----------------------------------------- */

  /**
   * Separation, as a LEVEL rather than a number.
   *
   * Two sources add into one amount: short bursts, and a continuous bias
   * from how fast the reader is moving. That amount picks one of four fixed
   * filter graphs, and the graph is only written when the level actually
   * changes — which across a whole burst is about ten writes rather than
   * sixty, and at rest is none at all.
   *
   * `--rgb` is still published, in px, but nothing renders from it any
   * more: it is the controller saying what it just did, which is what the
   * checks read to prove the level curve is right.
   */
  private publishChroma() {
    if (!this.heavy) return;
    const bias = Math.max(this.biases.pointer, this.biases.scroll);
    const fromSpeed = (Math.max(0, bias - BIAS_FLOOR) / (1 - BIAS_FLOOR)) * BIAS_CEIL;
    const amount = Math.min(1, this.burst + fromSpeed);
    const level = chromaLevel(amount);
    if (level === this.appliedChroma) return;
    this.appliedChroma = level;

    document.documentElement.style.setProperty('--rgb', chromaPx(level).toFixed(2));

    const stage = this.stage;
    if (stage) setFilter(stage.cam, level ? `fx-chroma-${level}` : null, this.filters);
  }

  /**
   * Velocity bias, 0..1, from one source. Slow movement produces almost
   * nothing; this is a baseline the bursts sit on top of, not an effect in
   * its own right.
   */
  setBias(source: BiasSource, v: number) {
    if (!this.on) {
      if (this.biases.pointer || this.biases.scroll) {
        this.biases.pointer = 0;
        this.biases.scroll = 0;
        this.publishChroma();
      }
      return;
    }
    this.biases[source] = clamp01(v);
    this.publishChroma();
  }

  /** a burst of separation that returns quickly to a clean image */
  chroma(intensity = 1, decay = CHROMA_DECAY): gsap.core.Timeline {
    const tl = this.claim('chroma');
    if (!this.heavy) return tl;

    const box = { v: this.burst };
    const push = () => {
      this.burst = box.v;
      this.publishChroma();
    };

    tl.to(box, { v: clamp01(intensity), duration: 0.05, ease: 'power3.out', onUpdate: push });
    tl.to(box, { v: 0, duration: decay, ease: 'power2.out', onUpdate: push });
    return tl;
  }

  /* --- camera --------------------------------------------------------- */

  /**
   * Camera shake, as discrete throws rather than a smooth wobble.
   *
   * A shake built from an eased path is a wobble, and a wobble reads as
   * rubber. Real camera shake in an edit is a small number of hard cuts to
   * new positions, decaying in amplitude — so this steps to each new
   * position with `steps(1)` and never interpolates between them.
   *
   * TRANSLATION ONLY, AND THAT IS A PERFORMANCE DECISION.
   *
   * This first had half a degree of roll on each throw. Measured, that one
   * property was the entire cost of the effect: a rotated transform cannot
   * take the integer-translation fast path, so every throw resampled the
   * whole page instead of moving a layer that was already rasterised.
   *
   *   with roll     worst frame 66.7ms, 1-2 frames over 50ms
   *   without       worst frame 16.8ms, none over 50ms
   *
   * Reproduced across repeated passes, and `will-change` made no difference
   * either way — the roll was not a promotion problem, it was arithmetic.
   * Half a degree was not visible under a flash and a tear anyway, so this
   * is a free saving rather than a compromise.
   */
  shake(intensity = 1, duration = SHAKE_DURATION): gsap.core.Timeline {
    const tl = this.claim('cam');
    if (!this.on || !this.stage) return tl;

    const cam = this.stage.cam;
    const amp = SHAKE_MAX * clamp01(intensity);
    const step = duration / SHAKE_STEPS;

    for (let i = 0; i < SHAKE_STEPS; i += 1) {
      // amplitude decays across the throws; the last one is nearly home
      const fall = Math.pow(1 - (i + 1) / SHAKE_STEPS, 1.4);
      tl.to(cam, {
        x: (Math.random() * 2 - 1) * amp * fall,
        y: (Math.random() * 2 - 1) * amp * fall * 0.7,
        duration: step,
        ease: 'steps(1)',
      });
    }

    tl.to(cam, { x: 0, y: 0, duration: 0.16, ease: 'power2.out' });
    tl.set(cam, { clearProps: 'transform' });
    return tl;
  }

  /* --- impact frame ---------------------------------------------------- */

  /** a controlled flash: fast in, slower out, never fully white */
  flash(intensity = 1, tint?: string): gsap.core.Timeline {
    const tl = this.claim('flash');
    if (!this.on || !this.stage) return tl;

    const el = this.stage.flash;
    if (tint) el.style.setProperty('--flash-tint', tint);

    tl.fromTo(
      el,
      { opacity: 0 },
      { opacity: FLASH_PEAK * clamp01(intensity), duration: FLASH_IN, ease: 'power2.out' },
    );
    tl.to(el, { opacity: 0, duration: FLASH_OUT, ease: 'power2.in' });
    tl.set(el, { clearProps: '--flash-tint' });
    return tl;
  }

  /* --- frame tearing ---------------------------------------------------- */

  /**
   * The frame comes apart into horizontal bands and slides.
   *
   * This one displaces the REAL content. `feTurbulence` with a zero X
   * frequency varies only down the frame — which is a stack of horizontal
   * bands — and `feDisplacementMap` reads that as how far to push each row
   * sideways. Type, photographs, borders and hairlines all break along the
   * same lines, because there is nothing laid over them: it is them.
   *
   * The old version of this drew five opaque rectangles on top of the page
   * and its own comment admitted it was "slicing, not buffer tearing". It
   * was a picture of a tear.
   *
   * IRREGULAR BY CONSTRUCTION, in two ways. The level does not fall
   * smoothly — it jumps back up before it lets go, because a tear is a
   * short sequence of broken frames rather than a fade — and each step is
   * held for a different length of time. A tear on an even cadence reads as
   * a strobe, which is both worse and less safe.
   */
  frameTear(intensity = 1): gsap.core.Timeline {
    const tl = this.claim('tear');
    if (!this.heavy || !this.stage) return tl;

    const content = this.stage.content;
    const peak = tearLevel(clamp01(intensity));
    if (!peak) return tl;

    /* a different band pattern every time, so a second tear in the same
       session is never a replay of the first */
    const variant = Math.floor(Math.random() * TEAR_VARIANTS);
    const drop = (n: number) => Math.max(1, peak - n);
    /* four broken frames and out. Each step is one rasterisation of the
       page, so this list is a budget, not a shape to fill in. */
    const steps = [peak, drop(2), peak, drop(1)];

    let at = 0;
    for (const level of steps) {
      const id = level ? `fx-tear-${variant}-${level}` : null;
      tl.call(() => setFilter(content, id, this.filters), undefined, at);
      at += 0.026 + Math.random() * 0.05;
    }

    /* and unconditionally clean, whatever the sequence above ended on */
    tl.call(() => setFilter(content, null, this.filters), undefined, at);
    return tl;
  }

  /* --- digital distortion ----------------------------------------------- */

  /** scanlines blip up and fall away */
  private scanBlip(intensity: number): gsap.core.Timeline {
    const tl = this.claim('scan');
    if (!this.on || !this.stage) return tl;
    const el = this.stage.scan;
    tl.fromTo(el, { opacity: 0 }, { opacity: 0.5 * clamp01(intensity), duration: 0.06 });
    tl.to(el, { opacity: 0, duration: 0.4, ease: 'power2.in' });
    return tl;
  }

  /**
   * A glitch burst: slicing, separation and distortion, with no flash and
   * no camera move. This is the small one — the punctuation, not the hit.
   */
  glitch(intensity = 0.6): gsap.core.Timeline {
    const tl = gsap.timeline();
    if (!this.on) return tl;
    this.frameTear(intensity * 0.7);
    this.chroma(intensity, 0.3);
    this.scanBlip(intensity);
    return tl;
  }

  /**
   * The full hit. Flash, shake, tear, separation, scanlines — all started
   * on the same frame so they read as one event, then a hold.
   *
   * `is-impact` on the document element for the duration lets the stylesheet
   * pull anything that must not be seen mid-hit: the cursor light and the
   * trailing cue both live in `position: fixed`, and the camera transform
   * they sit inside makes them the two things that would visibly jump.
   */
  impact(intensity = 1): gsap.core.Timeline {
    const tl = gsap.timeline();
    if (!this.on) return tl;

    const i = clamp01(intensity);
    document.documentElement.classList.add('is-impact');

    this.flash(i);
    this.shake(i);
    this.frameTear(i);
    this.chroma(i);
    this.scanBlip(i * 0.8);

    tl.to({}, { duration: FLASH_IN + FLASH_OUT + HOLD });
    tl.call(() => document.documentElement.classList.remove('is-impact'));
    return tl;
  }

  /* --- housekeeping ------------------------------------------------------ */

  /**
   * Everything home, now. Called on unmount, on losing visibility, and
   * whenever a reader turns reduced motion on mid-session — the one case
   * where an effect can be running that is no longer allowed to.
   */
  reset() {
    for (const tl of this.live.values()) tl.kill();
    this.live.clear();

    this.burst = 0;
    this.biases.pointer = 0;
    this.biases.scroll = 0;
    this.appliedChroma = -1;
    document.documentElement.style.removeProperty('--rgb');
    document.documentElement.classList.remove('is-impact');

    const s = this.stage;
    if (!s) return;
    /* both filter targets, unconditionally — a killed timeline may have
       been holding either one mid-burst */
    setFilter(s.cam, null, this.filters);
    setFilter(s.content, null, this.filters);
    gsap.set(s.cam, { clearProps: 'transform' });
    gsap.set([s.flash, s.scan], { opacity: 0 });
  }
}

/** one controller for the page. There is only ever one camera. */
export const fx = new Fx();
