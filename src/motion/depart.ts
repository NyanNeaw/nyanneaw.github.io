/* ---------------------------------------------------------------------
   Leaving.

   The gallery at /projects/ is a separate Vite entry with its own bundle
   and its own WebGL context, so getting there is a real navigation, not a
   route change. That is deliberate — it is what keeps a whole renderer out
   of this bundle — but it meant the one link on the site that goes
   somewhere genuinely different was also the only one that went there with
   no transition at all: a click, a white pause, a different page.

   So this covers the seam. The page pulls back, rushes past the camera, and
   the navigation is fired at the peak of the flash — the same hidden cut
   the route transitions use, except here the thing being hidden is the
   browser tearing down one document and building another.

   THREE THINGS THAT MATTER MORE THAN THE ANIMATION

   A modified click is never touched. Ctrl, meta, shift, or anything that is
   not the primary button belongs to the browser: open in a new tab and this
   file never runs.

   It is on a deadline. If GSAP is wedged, or a timeline is killed, or the
   tab is throttled mid-flight, `setTimeout` fires the navigation anyway.
   The worst case is an ugly transition, never a link that does nothing.

   And it cannot fire twice. A second click during the departure is ignored
   rather than starting a second animation over the first.
   --------------------------------------------------------------------- */

import gsap from 'gsap';
import { fx } from './fx';

/** the page draws back before it goes */
const ANTICIPATION = 0.15;

/** and then rushes past the camera */
const RUSH = 0.24;

/** how far past the frame it goes on the way out */
const RUSH_SCALE = 1.2;

/** the navigation happens no later than this, whatever else has happened */
const DEADLINE = 700;

let leaving = false;

/**
 * True when this click belongs to the browser rather than to us: a new tab,
 * a download, a middle click, a right click.
 */
export function browserOwnsClick(e: React.MouseEvent): boolean {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
}

/**
 * Play the departure, then go. Returns immediately; the navigation happens
 * on a timer this function owns.
 */
export function depart(url: string, reduced: boolean) {
  if (leaving) return;
  leaving = true;

  const go = () => {
    // whichever of the two paths gets here first wins; the other is a no-op
    if (!leaving) return;
    leaving = false;
    window.location.assign(url);
  };

  /* Nothing to cover a seam with, and nothing wanted. Go now — a reader who
     asked for reduced motion should not be made to wait out an animation
     they are not being shown. */
  if (reduced) {
    go();
    return;
  }

  const site = document.querySelector<HTMLElement>('.site');
  if (!site) {
    go();
    return;
  }

  /* The deadline is armed BEFORE the timeline, so a timeline that never
     runs cannot strand the reader on a page that looks broken. */
  const deadline = window.setTimeout(go, DEADLINE);

  const tl = gsap.timeline({
    onComplete: () => {
      window.clearTimeout(deadline);
      go();
    },
  });

  // ANTICIPATION — the page draws back
  tl.to(site, { scale: 0.985, duration: ANTICIPATION, ease: 'power2.in' });
  tl.add(() => fx.chroma(0.6, 0.3), 0);

  // ACCELERATION — and then it is pulled through
  tl.to(site, { scale: RUSH_SCALE, opacity: 0, duration: RUSH, ease: 'power3.in' });

  /* IMPACT, timed so the flash is at its brightest as the document is
     replaced. The last frame this page ever paints is a white one, which is
     also the cheapest possible thing for the next page to arrive behind. */
  tl.add(() => fx.impact(1), `-=${RUSH * 0.45}`);
}
