/* ---------------------------------------------------------------------
   The side rail — the counter and the name, running the full height of
   the left edge.

   WHY THIS IS MEASURED AND NOT A `vh`

   The line is rotated a quarter turn, so its LENGTH runs down the screen
   and its font-size is what controls how far down it gets. Asking for
   `font-size: 11vh` and hoping is what it used to do, and it stopped
   short by a different amount at every window size — 857px of 1080,
   715px of 900 — because how long a string is at a given size depends on
   the string, the face, the tracking and the gap, none of which a `vh`
   knows anything about.

   So it is measured. The line is laid out once at a probe size, which
   gives px-of-length per px-of-font-size; that ratio is exact and fixed,
   because every length in the rail (`gap`, `letter-spacing`) is in `em`
   and therefore scales with the size in lockstep. One divide gives the
   size that makes the line exactly as long as the viewport is tall.

   It re-fits on resize and once more when fonts settle. It does NOT
   re-fit when the selection changes: the digits are tabular, so `01` and
   `05` are the same width and the answer cannot have moved. Re-measuring
   on every arrow key would spend two forced reflows a keypress to arrive
   back at the number it already had.
   --------------------------------------------------------------------- */

import { useLayoutEffect, useRef } from 'react';

/** the size the line is laid out at to learn its ratio. Any size works. */
const PROBE = 100;

/* How far the cap tops sit below the top of the line box, as a fraction of
   the font-size. Rotated, that distance is the gap between the letters and
   the left edge of the screen, and it is the difference between a rail that
   sits ON the edge and one that floats a finger-width off it.

   It is asked of the font engine rather than guessed, because it is a
   property of whichever face actually resolved out of the stack: the
   half-leading plus the space between the em box top and the cap top. The
   0.127 fallback is what this stack's first choice answers; a different
   face answers differently, and that is the whole reason to ask. */
const FALLBACK_INSET = 0.127;

/* And the same again along the line: `0` does not start its ink at the
   origin either, it starts a side bearing in. Rotated, that is the gap at
   the TOP of the screen, and leaving it is what makes a rail that touches
   the bottom look like it is sagging. */
const FALLBACK_LEAD = 0.056;

/* A hair further than flush, as a fraction of the font-size.

   With the cap inset taken off, the ink lands on x=0 and the only thing
   between the letters and the edge is their own antialiasing — measured at
   1–3px, which still reads as a margin because the eye is comparing the
   flat sides of `K` and `W` against a hard edge. This takes it those few
   px further so the stems sit ON the edge. It is deliberately smaller than
   a stem width: past that it stops being tight and starts being cropped. */
const EDGE_BLEED = 0.025;

/** the two empty margins inside the line box, in px, for the size given */
function inkOffsets(el: HTMLElement, size: number) {
  const fallback = { inset: FALLBACK_INSET * size, lead: FALLBACK_LEAD * size };
  const cs = getComputedStyle(el);
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return fallback;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
  const m = ctx.measureText('0');
  const box = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
  if (!box || !m.actualBoundingBoxAscent) return fallback;
  return {
    /* half-leading, then the em box top down to the ink top */
    inset: (size - box) / 2 + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent,
    /* `actualBoundingBoxLeft` is positive to the LEFT of the origin, so a
       glyph whose ink starts after it reports a negative */
    lead: -m.actualBoundingBoxLeft,
  };
}

type Props = { index: number };

export function SideRail({ index }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let dead = false;

    const fit = () => {
      if (dead) return;
      el.style.fontSize = `${PROBE}px`;
      const per = el.offsetWidth / PROBE;
      /* zero means the narrow-width rule has it `display: none`. There is
         nothing to fit, and dividing by it would set a font-size of
         Infinity that would still be there when the window widened. */
      if (!per) {
        el.style.removeProperty('font-size');
        return;
      }
      /* Fitted to the height exactly. The front bearing is then taken off
         by the transform rather than added back here: the last glyph is an
         italic `T` whose ink already runs past the end of its advance, so
         the line reaches the bottom edge with room to spare and does not
         need padding to get there. Growing it would only clip more. */
      const size = window.innerHeight / per;
      el.style.fontSize = `${size}px`;
      const { inset, lead } = inkOffsets(el, size);
      el.style.setProperty('--ink-inset', `${inset + EDGE_BLEED * size}px`);
      el.style.setProperty('--ink-lead', `${lead}px`);
    };

    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => {
      dead = true;
      window.removeEventListener('resize', fit);
    };
  }, []);

  return (
    <div className="pause__side" ref={ref} aria-hidden="true">
      <span className="pause__num">{String(index + 1).padStart(2, '0')}</span>
      <span className="pause__name">Akkarawat</span>
    </div>
  );
}
