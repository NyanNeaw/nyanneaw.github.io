/* ---------------------------------------------------------------------
   The figure — the art in the empty half of the menu.

   Persona fills that side with the protagonist, upside down and drifting.
   This is the same thing: a rendered cutout of the site's owner, rotated
   180 degrees, looping.

   THIS USED TO BE A CANVAS PLAYER AND IS NOT ANY MORE.

   It decoded a numbered PNG sequence up front with `Image.decode()`, held
   every frame in memory, and stepped them on the shared ticker at the
   sequence's own rate — all of which was the right answer to "swapping an
   `<img>` src sixty times a second asks the browser to decode on the frame
   it has no time to decode in".

   The frames arrived and they are 51 of them at 496x752 with alpha. As
   PNGs, cropped to the figure and nothing else, that is THIRTEEN MEGABYTES.
   As one animated WebP it is 697 KB — nineteen times smaller — and the
   browser does the decoding, the timing and the looping itself, on its own
   thread, with none of this file's help.

   So the player is one `<img>`. What was lost with the canvas is the
   ability to pause on a frame, and nothing here needed that: the menu only
   exists in the DOM while it is open, and a browser does not animate an
   image inside a `display: none` subtree.

   REDUCED MOTION GETS A STILL, and it has to be a different file rather
   than a paused animation, because an animated WebP in an `<img>` cannot
   be stopped from script. `figure-still.png` is one frame of the same
   sequence, cropped and rotated the same way.

   THE HAIR IS A HOLE IN THE PANEL, AND IT IS PAINTED RATHER THAN CUT.

   The render marks the hair as flat #FF0000 so it can be keyed. It is
   repainted to rgb(112, 3, 3) — which is what the menu's red half measures
   once it has composited, sampled off the rendered page — so on the light
   panel the hair reads as a hole drilled through to the other side, and the
   shape animating in that hole is the hair.

   It could not be done with the translucent red the CSS uses. That is 84%
   accent over a near-black page; the same value over the white panel
   composites against #f2f2f0 and comes out a dusty pink. Getting the right
   side's colour onto the left side means the white has to be gone, and the
   only way to remove it under an ANIMATED shape would be an animated
   mask-image, which Chrome does not animate. So the hole is drawn.

   WHICH MAKES IT A BAKED CONSTANT: change the red half and this has to be
   regenerated, and nothing in the build will notice. `pause.css` carries the
   same warning next to the gradient.
   --------------------------------------------------------------------- */

import { useReducedMotion } from '../motion/useReducedMotion';

/** the loop, and the one frame that stands in for it when motion is off */
const LOOP = '/media/figure.webp';
const STILL = '/media/figure-still.png';

/** the source's own pixel dimensions, so the box is reserved before it loads */
const W = 496;
const H = 816;

type Props = { active: boolean };

export function FallingFigure({ active }: Props) {
  const reduced = useReducedMotion();

  /* `active` is still the prop it always was, and it still means what it
     says: nothing renders until the menu is open. The difference is that
     this is now the whole of the machinery rather than the first line of
     it. */
  if (!active) return null;

  return (
    <img
      className="figure"
      src={reduced ? STILL : LOOP}
      width={W}
      height={H}
      alt=""
      aria-hidden="true"
      decoding="async"
      draggable={false}
    />
  );
}
