/* ---------------------------------------------------------------------
   Where each letter comes from.

   Art-directed rather than random: the same nine arrivals every time is
   what makes it read as choreography instead of confetti. Values are in
   px at a 1920-wide stage and get scaled down on narrower screens.
   --------------------------------------------------------------------- */

export const NAME = 'AKKARAWAT';

/**
 * The index of the letter that breaks the word.
 *
 * The T does not take part in the assembly at all. Phase 1 builds AKKARAWA
 * and stops, and the missing letter is the tension the hold is made of —
 * the word is visibly one short of itself for a second and a quarter before
 * the thing that completes it arrives at speed and destroys it instead.
 */
export const STRIKER_INDEX = NAME.length - 1;

/** The eight letters that assemble in phase 1. */
export const ASSEMBLING = NAME.length - 1;

export type FlightOrigin = {
  x: number;
  y: number;
  z: number;
  rotate: number;
  rotateX: number;
  rotateY: number;
  scale: number;
};

/** Phase 1 — eight different approaches, across all four edges and depth. */
export const ORIGINS: readonly FlightOrigin[] = [
  { x: -880, y:  -40, z:  -620, rotate: -38, rotateX:   0, rotateY:  58, scale: 0.55 }, // A  left, deep
  { x:   70, y: -760, z:  -260, rotate:  26, rotateX: -62, rotateY:   0, scale: 0.72 }, // K  top
  { x:  960, y:   90, z:  -430, rotate:  44, rotateX:   0, rotateY: -50, scale: 0.62 }, // K  right
  { x: -130, y:  790, z:  -180, rotate: -30, rotateX:  58, rotateY:   0, scale: 0.78 }, // A  bottom
  { x:    0, y:    0, z: -1500, rotate:  92, rotateX:   0, rotateY:   0, scale: 0.3  }, // R  straight out of the back
  { x:  740, y: -580, z:  -320, rotate:  58, rotateX: -24, rotateY: -32, scale: 0.66 }, // A  top-right
  { x: -840, y:  440, z:  -520, rotate: -54, rotateX:  20, rotateY:  42, scale: 0.58 }, // W  bottom-left
  { x:  580, y:  720, z:  -240, rotate:  34, rotateX:  46, rotateY: -18, scale: 0.74 }, // A  bottom-right
];

/**
 * Phase 3 — where each letter is thrown when the word comes apart.
 *
 * Tuned so every letter is still INSIDE the frame when it stops. The first
 * pass threw them 900px and they were gone within two frames of the hit,
 * which left the hang with nothing suspended in it and made the break read
 * as a disappearance. Violence here comes from rotation, depth and blur,
 * not from distance.
 */
export const SCATTER: readonly FlightOrigin[] = [
  { x: -600, y: -130, z: -250, rotate: -118, rotateX:  34, rotateY:  40, scale: 0.66 },
  { x: -400, y:  268, z:  205, rotate:   96, rotateX: -38, rotateY: -24, scale: 1.18 },
  { x: -205, y: -348, z: -410, rotate: -142, rotateX:  42, rotateY:  30, scale: 0.5  },
  { x:  -70, y:  424, z:  110, rotate:   74, rotateX:  30, rotateY: -40, scale: 1.08 },
  { x:  112, y: -398, z:  252, rotate:  128, rotateX: -36, rotateY:  22, scale: 1.24 },
  { x:  298, y:  324, z: -312, rotate:  -88, rotateX:  26, rotateY: -42, scale: 0.56 },
  { x:  472, y: -205, z: -156, rotate:  152, rotateX:  38, rotateY:  28, scale: 0.72 },
  { x:  610, y:  162, z:  156, rotate:  -70, rotateX: -34, rotateY: -38, scale: 1.12 },
  { x:  386, y: -448, z:  336, rotate:  184, rotateX:  20, rotateY:  40, scale: 1.3  },
];

/**
 * Flight distances are authored for a wide desktop stage. Narrow screens get
 * the same choreography with the travel pulled in, so nothing has to fly a
 * viewport and a half to arrive.
 */
export function flightScale(width: number): number {
  if (width >= 1600) return 1;
  if (width <= 480) return 0.4;
  // 480 → 1600 maps to 0.4 → 1
  return 0.4 + ((width - 480) / (1600 - 480)) * 0.6;
}

/** Scale one origin's travel without touching its rotation or scale. */
export function scaleOrigin(o: FlightOrigin, k: number): FlightOrigin {
  return { ...o, x: o.x * k, y: o.y * k, z: o.z * k };
}

export type Slot = { cx: number; cy: number };
export type Stage = { w: number; h: number };

/**
 * Resolve a scatter target that is guaranteed to land inside the frame.
 *
 * The table above is a set of offsets applied to each letter's own slot, and
 * the slots are a viewport wide apart. Throwing the leading A six hundred
 * pixels left from a slot that already sits near the left margin put it off
 * stage entirely, so the hang had holes in it — the letters were "still
 * there" only in the sense that the DOM had them.
 *
 * Clamping against the measured slot keeps the authored direction and gives
 * up only the distance that could not have been seen anyway, and it does the
 * same job on a phone as on a 1920 stage without a second table.
 */
export function clampScatter(
  o: FlightOrigin,
  k: number,
  slot: Slot,
  stage: Stage,
): FlightOrigin {
  const s = scaleOrigin(o, k);
  const padX = stage.w * 0.05;
  const padY = stage.h * 0.06;
  const lo = (a: number, b: number, v: number) => Math.min(Math.max(v, a), b);
  return {
    ...s,
    x: lo(padX - slot.cx, stage.w - padX - slot.cx, s.x),
    y: lo(padY - slot.cy, stage.h - padY - slot.cy, s.y),
  };
}

/**
 * Phase 1 — the bend in each letter's approach.
 *
 * A straight line from off-stage to a slot is a letter being placed. These
 * are the control points that make it a letter FLYING there: each one sits
 * well off the direct line, so the letter swoops past its slot and comes
 * back around to it. Read as { from -> control -> slot }, and the arcs are
 * deliberately not all the same handedness.
 */
export const CONTROLS: readonly { x: number; y: number }[] = [
  { x: -520, y:  420 }, // A  drops in from the left, low
  { x:  520, y: -300 }, // K  swings out right, then falls
  { x:  500, y: -480 }, // K  over the top from the right
  { x: -620, y:  300 }, // A  around the left from below
  { x:  300, y: -260 }, // R  a curl on the way out of the back
  { x:  250, y: -720 }, // A  over the top
  { x: -300, y:  640 }, // W  a long low sweep
  { x:  600, y:  200 }, // A  up the right side
];

/**
 * Where each letter actually comes to rest in phase 1 — which is not quite
 * where it belongs.
 *
 * AKKARAWA is assembled, not aligned. Every letter sits a few pixels and a
 * degree or so off true, so the word reads as eight things that have been
 * thrown together and stopped. Phase 4 pulls all nine to exactly zero, and
 * that correction is the whole meaning of the lock at the end: the word is
 * only square once the letter that broke it has joined it.
 */
export const RESIDUALS: readonly { y: number; rotate: number }[] = [
  { y:  6.5, rotate: -2.6 },
  { y: -8.2, rotate:  2.1 },
  { y:  3.6, rotate: -1.3 },
  { y: -5.1, rotate:  3.4 },
  { y:  7.8, rotate: -2.2 },
  { y: -6.0, rotate:  1.5 },
  { y:  5.2, rotate: -3.6 },
  { y: -8.8, rotate:  2.4 },
];

/**
 * Phase 1 — how fast each letter travels, and on what ease.
 *
 * Without this the eight arrivals are the same length on the same ease, and
 * eight identical flights read as a mechanism rather than as eight objects.
 *
 * `dur` is a multiplier on LETTER_FLIGHT_DURATION, so that constant still
 * tunes the whole phase. The durations climb with the index and the eases do
 * not, which is the point: the word still fills in left to right, one letter
 * at a time, but no two letters get there the same way. The gaps between
 * landings vary between a quarter and a third of a second, so the rhythm is
 * uneven without the reading order ever being.
 */
export const FLIGHT_TUNING: readonly { dur: number; ease: string }[] = [
  { dur: 0.84, ease: 'power4.inOut' },
  { dur: 0.87, ease: 'power2.inOut' },
  { dur: 0.93, ease: 'power3.inOut' },
  { dur: 0.95, ease: 'power4.inOut' },
  { dur: 1.02, ease: 'power2.inOut' },
  { dur: 1.03, ease: 'power4.inOut' },
  { dur: 1.09, ease: 'power3.inOut' },
  { dur: 1.15, ease: 'power2.inOut' },
];

/**
 * Phase 3 — the striker's approach, expressed against the viewport rather
 * than in authored pixels.
 *
 * Its three stations are "off stage", "seen", and "through the word", and
 * only the middle one has a hard requirement: the T has to be *visible*
 * there or the sighting beat buys nothing. A fixed pixel offset that sits
 * inside the frame at 1920 sits well outside it at 390, so the offsets are
 * derived from the stage width and the letter's own slot instead.
 */
export const STRIKER_STATIONS = {
  /** fully clear of the right edge */
  entry: (stage: Stage, slot: Slot) => stage.w * 1.22 - slot.cx,
  /** parked at 86% across, where it can be seen coming */
  sighted: (stage: Stage, slot: Slot) => stage.w * 0.82 - slot.cx,
  /** driven into the body of the word */
  through: (stage: Stage) => -stage.w * 0.15,
} as const;

/** Depth, turn and size at each station. */
/* The only remaining `filter: blur` in the piece, and only on the two
   stations where the T is barely moving — the trail cannot smear something
   that is not travelling, and a little softness at the frame edge is what
   sells "still a long way off". By the strike it is zero and the trail has
   it. */
export const STRIKER_POSE = {
  entry: { y: -0.26, z: 400, rotate: 27, scale: 1.62, blur: 10 },
  sighted: { y: -0.15, z: 350, rotate: 15, scale: 1.54, blur: 3 },
  through: { y: 0.04, z: 0, rotate: -9, scale: 1.06, blur: 0 },
} as const;
