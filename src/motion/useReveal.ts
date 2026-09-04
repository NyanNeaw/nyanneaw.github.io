/* ---------------------------------------------------------------------
   Arrival.

   Blocks come up as they cross into view: a fade and eighteen pixels, on
   transform and opacity only, staggered by position among their siblings.

   The stagger index is computed here rather than written into the markup,
   because an index in JSX is a number that has to be kept correct by hand
   forever, and the answer is already in the DOM — an element's place among
   the other revealing children of its own parent.

   THE HIDDEN STATE BELONGS TO CSS, NOT TO THIS FILE

   If JavaScript hid these on mount, the first paint would show them, the
   effect would hide them, and the reader would watch the page flinch. So
   the rest state lives in a stylesheet, scoped to `.is-live` — a class
   React puts on the shell as it renders — and it is switched off entirely
   under prefers-reduced-motion. Nothing is ever hidden by a rule that has
   no counterpart coming to undo it.

   Once a block has arrived it is unobserved and never watched again. This
   is an entrance, not a scroll effect: things do not leave again on the way
   back up, because content that flickers out from under the reader is a
   page that has mistaken motion for life.

   AND IT WATCHES FOR NEW BLOCKS, which is not a nicety.

   This used to arm once per route and trust an `epoch` to tell it when the
   content had changed. Pressing a filter on the certificates page does not
   change the route — so the tiles React mounted for the new selection were
   never observed, sat at the opacity the stylesheet gives them, and the
   grid went blank. React reuses cells whose key survives the filter, so
   whether you saw anything at all depended on which tiles you had already
   scrolled past. It looked intermittent. It was not.

   An epoch is a promise that every future caller will remember to bump it.
   A MutationObserver is the same job with nobody to remember: anything that
   appears under the root carrying `data-reveal` gets picked up, whatever
   put it there.
   --------------------------------------------------------------------- */

import { useEffect } from 'react';
import type { RefObject } from 'react';

/** how much of a block has to be in view before it arrives */
const THRESHOLD = 0.14;

/* A block still this far below the fold has not arrived yet — and the top
   edge is opened all the way out, which is not decoration.

   With a symmetric margin, a reader who jumps rather than scrolls — End,
   a restored scroll position, a fragment link — lands with blocks that are
   now ABOVE the viewport. Those never fired: they went from not-intersecting
   below to not-intersecting above in a single frame, with no state change to
   report, and stayed invisible for the rest of the session. Opening the top
   edge means "has reached the line" is a one-way door: once a block is at or
   above the reveal line it is intersecting, however it got there. */
const MARGIN = '100000px 0px -7% 0px';

export type RevealOptions = {
  rootRef: RefObject<HTMLElement | null>;
  /** false while the intro still owns the screen */
  active?: boolean;
  reduced: boolean;
  /** rebuild from scratch. Not needed for content changes — those are
      noticed — only for a wholesale swap where the root itself changes. */
  epoch?: unknown;
};

export function useReveal({ rootRef, active = true, reduced, epoch }: RevealOptions) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    /* Blocks this pass has already dealt with, so a mutation that only
       moves things about does not re-stagger what is already on screen. */
    const known = new WeakSet<Element>();

    const collect = () =>
      Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]')).filter(
        (el) => !known.has(el),
      );

    if (reduced) {
      const show = () => {
        for (const el of collect()) {
          known.add(el);
          el.classList.add('is-in');
        }
      };
      show();
      const mo = new MutationObserver(show);
      mo.observe(root, { childList: true, subtree: true });
      return () => mo.disconnect();
    }

    /* Nothing arrives while the intro is still on top. The blocks stay in
       the rest state the stylesheet already gave them, and the observer is
       not opened until there is a page to arrive onto. */
    if (!active) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      },
      { threshold: THRESHOLD, rootMargin: MARGIN },
    );

    const arm = () => {
      const blocks = collect();
      if (!blocks.length) return;

      /* index among the revealing children of the same parent, counted from
         what is already there — so a filter that mounts two new tiles
         staggers them as the first two of their row rather than continuing
         a count from a list that no longer exists */
      const seen = new Map<Element, number>();
      for (const el of blocks) {
        const parent = el.parentElement ?? root;
        const i = seen.get(parent) ?? 0;
        seen.set(parent, i + 1);
        el.style.setProperty('--reveal-i', String(i));
        known.add(el);
        io.observe(el);
      }
    };

    arm();
    const mo = new MutationObserver(arm);
    mo.observe(root, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, [rootRef, active, reduced, epoch]);
}
