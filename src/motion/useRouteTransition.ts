/* ---------------------------------------------------------------------
   The route transition.

   A section does not appear when the route changes. It appears when the
   transition says so, and the transition is cut like an action beat:

     0.00  SILENCE        nothing yet
     0.00  ANTICIPATION   the outgoing page leans back, tracking tightens
     0.14  ACCELERATION   it accelerates away and separation climbs
     0.30  IMPACT         flash, shake, separation, tear — and the CUT
     0.38  HOLD           nothing moves. This is the part people leave out.
     0.46  REVEAL         the incoming page settles from a slight over-scale

   THE CUT IS HIDDEN INSIDE THE IMPACT. React swaps the section on the same
   frame the flash peaks, which is the oldest trick in editing: you cannot
   see a cut you were blinded through. It is also why the swap is a `call`
   at a fixed time rather than a state change that happens whenever React
   feels like it.

   INTERRUPTION IS THE HARD PART, and it is handled by cleanup rather than
   by guarding. Press four nav items in a second and you get four
   transitions, each of which kills the last and clears the properties it
   owned. There is no queue, no lock, and no state where the page is left
   invisible because a timeline died halfway through its own fade.
   --------------------------------------------------------------------- */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import gsap from 'gsap';
import { fx } from './fx';
import { takePendingScroll, type Route } from '../router';

/** how far the outgoing page falls back before it goes */
const LEAVE_SCALE = 0.94;

/** and how far past true the incoming one arrives from */
const ARRIVE_SCALE = 1.05;

const ANTICIPATION = 0.14;
const ACCELERATION = 0.16;
const HOLD = 0.085;
const REVEAL = 0.52;

export type RouteTransitionOptions = {
  /** the route the router says we are on */
  route: Route;
  /** the element whose contents are being replaced */
  mainRef: RefObject<HTMLElement | null>;
  /** false while the intro still owns the screen */
  active: boolean;
  reduced: boolean;
};

/**
 * Returns the route that should actually be RENDERED, which lags the route
 * in the address bar by the length of the outgoing half of the transition.
 */
export function useRouteTransition({
  route,
  mainRef,
  active,
  reduced,
}: RouteTransitionOptions): Route {
  const [shown, setShown] = useState<Route>(route);

  /* The route this effect last ACTED on, which is not the same as the route
     on screen and not the same as the route in the bar.

     It is updated inside the effect rather than during render for the
     obvious reason, but also for a subtler one: comparing against `shown`
     would mean the swap — which sets `shown` — looks like a change, and the
     effect would tear down its own timeline halfway through the reveal. */
  const acted = useRef<Route>(route);

  useEffect(() => {
    if (route === acted.current) return;
    acted.current = route;
    const main = mainRef.current;

    /* No animation available, or none wanted: the navigation still has to
       happen, immediately and completely. This is the branch a reader with
       reduced motion gets, and it is a navigation with nothing missing. */
    if (!main || reduced || !active) {
      setShown(route);
      return;
    }

    const tl = gsap.timeline();

    // ANTICIPATION — the page leans back before it leaves
    tl.to(main, {
      scale: 0.995,
      opacity: 0.86,
      duration: ANTICIPATION,
      ease: 'power2.in',
    });

    // ACCELERATION — and then it goes
    tl.to(main, {
      scale: LEAVE_SCALE,
      opacity: 0,
      duration: ACCELERATION,
      ease: 'power3.in',
    });
    tl.add(() => fx.chroma(0.7, 0.24), `-=${ACCELERATION}`);

    // IMPACT — the cut, hidden inside it
    tl.call(() => {
      fx.impact(0.85);
      setShown(route);
    });

    // HOLD — nothing moves, on purpose
    tl.to({}, { duration: HOLD });

    // REVEAL — settling from past true, never overshooting on the way out
    tl.fromTo(
      main,
      { scale: ARRIVE_SCALE, opacity: 0 },
      { scale: 1, opacity: 1, duration: REVEAL, ease: 'power3.out' },
    );
    tl.set(main, { clearProps: 'transform,opacity' });

    return () => {
      tl.kill();
      /* Whatever half of the transition was running owned `main`'s
         transform and opacity. Hand them back, or an interrupted transition
         leaves the page at 6% scale and zero alpha for good. */
      gsap.set(main, { clearProps: 'transform,opacity' });
    };
  }, [route, mainRef, active, reduced]);

  /* THE SCROLL HAS TO WAIT FOR THE SECTION IT IS SCROLLING.

     Scrolling at the moment the swap is requested does not work, and the
     way it fails is quiet: `setShown` is a state change, so the DOM still
     holds the OUTGOING section when the next line runs. Scrolling to 900px
     inside a short Contact page clamps to that page's height, and by the
     time the tall Certificates page has rendered the position has already
     been thrown away.

     A layout effect runs after React has committed the new section and
     before the browser paints, which is the only moment where the
     destination exists and nobody has seen the wrong position yet. This is
     also exactly the bug the browser's own `scrollRestoration` has on a
     client-rendered route change, which is why it is turned off. */
  useLayoutEffect(() => {
    window.scrollTo(0, takePendingScroll());
  }, [shown]);

  return shown;
}
