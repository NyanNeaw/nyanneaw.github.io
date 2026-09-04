/* ---------------------------------------------------------------------
   Every number the choreography spends, in one file.
   Seconds throughout, because that is what GSAP takes.

   The whole piece runs a little under nine seconds. That is deliberate and
   it is the reason the SKIP control exists: the sequence is paced to be
   watched once, not to be got past.
   --------------------------------------------------------------------- */

/** Black frame before anything moves. Long enough to register as black. */
export const INTRO_LEAD_IN = 0.45;

/* --- Phase 1: eight letters, arriving on curves ----------------------- */

/** A single letter's flight. Long, because it is travelling an arc. */
export const LETTER_FLIGHT_DURATION = 1.85;
/** Gap between launches. Short enough that five or six letters are in the
    air together and long enough that each landing is its own hit. */
export const LETTER_FLIGHT_STAGGER = 0.24;
/** The contact itself. Two frames of compression, then release. */
export const METAL_STRIKE = 0.24;
/** How long the shock takes to travel through the letters already standing. */
export const CLUSTER_KNOCK = 0.17;

/* --- Phase 2: the word waits for its last letter ---------------------- */

/** The hold on an incomplete word. Long, because the gap is the point. */
export const DESTRUCTION_DELAY = 1.25;

/* --- Phase 3: the T arrives ------------------------------------------- */

/** The T drifts in from off-stage and is seen. */
export const STRIKER_SIGHT = 0.34;
/** And hangs there, which is the beat that makes the hit land. */
export const STRIKER_HOLD = 0.16;
/** Then crosses the frame. */
export const STRIKER_STRIKE = 0.24;
/** The red frame on contact. */
export const IMPACT_FLASH = 0.3;
/** How long the camera keeps ringing after the hit. */
export const SCREEN_SHAKE = 0.62;
/** Letters travelling outward. */
export const DESTRUCTION_SCATTER = 1.1;
/** Fragment particles, longer so the debris trails the letters. */
export const FRAGMENT_LIFE = 1.5;

/* --- Phase 4: nine letters, in unison --------------------------------- */

/** The letters decelerate and hang before being pulled back. */
export const REASSEMBLY_HANG = 0.55;
/** The pull home. */
export const REASSEMBLY_DURATION = 0.8;
/** The hard settle once the word is whole. */
export const REASSEMBLY_SETTLE = 0.3;

/* --- Phase 5: the door ------------------------------------------------ */

export const NAME_SHIFT_UP = 0.75;
export const BUTTON_ASSEMBLE = 0.85;

/* --- Idle ------------------------------------------------------------- */

/** Seconds between light sweeps, picked fresh each time in range. */
export const SWOOSH_INTERVAL: readonly [number, number] = [2.4, 3.6];
/** How long one sweep takes to cross. Slow: it is light moving over the
    page, not a wipe. */
export const SWOOSH_DURATION = 2.4;

/* --- Phase 6: the doors, the tunnel, the boom -------------------------- */

/** The beat where the button acknowledges the click. */
export const EXIT_REACT = 0.2;
/** The cut. Everything about the split happens inside this. */
export const EXIT_SLICE = 0.16;
/** The doors parting. Slow on purpose — this is the held breath. */
export const EXIT_DURATION = 1.25;
/** And the blowout that ends it. */
export const EXIT_BOOM = 0.38;

/* --- Cursor ------------------------------------------------------------ */

/** How far a letter leans toward the cursor, in px, at full nearness. */
export const CURSOR_LEAN = 15;
/** How far it turns toward the cursor, in degrees, at full nearness. */
export const CURSOR_TURN = 13;
/** How far it comes toward the viewer, in px, at full nearness. */
export const CURSOR_RISE = 34;
/** Damping rate for the lean, 1/s. ~110ms time constant: connected to the
    hand without snapping hard enough to read as a hover state. */
export const CURSOR_LAMBDA = 9;
/** Damping rate for the light that trails the cursor. Slower, so it lags. */
export const FOLLOWER_LAMBDA = 5.5;
/** How far from a letter the cursor stops affecting it, in px. */
export const CURSOR_REACH = 420;

/* --- Reduced motion ---------------------------------------------------- */

/** The whole intro, minus the motion: assemble, offer the door, wait. */
export const REDUCED = {
  REVEAL: 0.36,
  STAGGER: 0.035,
  EXIT: 0.24,
} as const;

/* --- Layout offsets, resolved against the viewport --------------------- */

/** How far the name rises to make room for the button. */
export const nameLift = (h: number) => -Math.round(h * 0.062);
/** Where the button settles, measured from the centre line. */
export const buttonDrop = (h: number) => Math.round(h * 0.135);
