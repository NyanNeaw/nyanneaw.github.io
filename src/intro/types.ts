import type { Slot, Stage } from '../motion/flightPaths';

/* Everything the sequence builders are allowed to touch. */
export type StageRefs = {
  /** the shaken group: ground + type + swoosh, painted as one */
  shake: HTMLDivElement;
  /** the wordmark row */
  name: HTMLDivElement;
  /** nine letter spans, in reading order */
  letters: HTMLSpanElement[];
  /** debris spawned by the strike */
  fragments: HTMLSpanElement[];
  /** full-frame red flash, outside the shaken group so it never moves */
  flash: HTMLDivElement;
  /** the button's positioner, its border, and its label */
  enterWrap: HTMLDivElement;
  enterFrame: HTMLSpanElement;
  enterText: HTMLSpanElement;
  /** corner ticks and the field they sit in */
  ticks: HTMLDivElement;
  skip: HTMLButtonElement;
};

export type StageCtx = StageRefs & {
  /** scale factor applied to every authored flight distance on this viewport */
  k: number;
  /**
   * Each letter's resting centre, measured once before anything is animated.
   * It cannot be read later: the assembly tween renders its own start state
   * the moment it is built, so by then every letter is already off-stage.
   */
  slots: Slot[];
  stage: Stage;
  /**
   * How far the wordmark row is nudged right so that AKKARAWA — eight of
   * nine letters, with the T's slot standing empty on the end — still reads
   * as centred. Phase 4 takes it back to zero as the T joins, so the word
   * re-centres in the act of becoming whole.
   */
  preOffset: number;
};
