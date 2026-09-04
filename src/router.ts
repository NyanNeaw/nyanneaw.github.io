/* ---------------------------------------------------------------------
   The router.

   Four client routes and one real page. No dependency: five static
   sections need history.pushState, a popstate listener and a subscription,
   which is forty lines, and react-router would be the only thing in this
   project heavier than the thing it routes.

   `/projects/` is deliberately NOT one of these. The gallery is a separate
   Vite entry with its own WebGL context and its own bundle; it is reached
   by a real navigation, which is also what keeps it out of this bundle.
   --------------------------------------------------------------------- */

import { useEffect, useState } from 'react';

export const ROUTES = ['/', '/about', '/certificates', '/contact'] as const;
export type Route = (typeof ROUTES)[number];

const isRoute = (p: string): p is Route => (ROUTES as readonly string[]).includes(p);

/* WHICH PAGE THE PRERENDER IS DRAWING.

   The build writes a real `index.html` per route by rendering this app to a
   string, and a string has no address bar. In the browser this value is
   never consulted — `window.location` is the only truth there — but under
   Node it is the whole answer, so `prerender.mjs` sets it before each
   render. Default `/` so a stray SSR render is a home page rather than a
   crash. */
let assumed: Route = '/';

/** build-time only: tell `readRoute` which page it is being asked for */
export function assumeRoute(route: Route): void {
  assumed = route;
}

/** Normalise anything the address bar can hold down to a known route. */
export function readRoute(): Route {
  if (typeof window === 'undefined') return assumed;
  const p = window.location.pathname.replace(/\/+$/, '') || '/';
  return isRoute(p) ? p : '/';
}

/**
 * Is this a RETURN, rather than an arrival?
 *
 * The gallery at /projects/ is a separate bundle, so leaving for it and
 * coming back are real page loads — which made the title sequence play
 * again every time, as if the visitor had never seen it. They had.
 *
 * The referrer alone cannot decide this, and testing it proved so twice:
 *
 *   pressing Back from the gallery carries the referrer of the ORIGINAL
 *   navigation, which is usually nothing, so a return read as an arrival
 *   and the sequence replayed
 *
 *   and refreshing a page that had been reached from the gallery KEEPS
 *   that referrer, so an explicit refresh read as a return and the
 *   sequence refused to play
 *
 * Both backwards. The navigation type settles it, because it distinguishes
 * the three ways of getting here that mean different things:
 *
 *   reload         somebody asked for this page again — play it
 *   back_forward   somebody stepped back to it — do not
 *   navigate       an arrival; only a same-origin referrer makes it a return
 */
export function isReturnVisit(): boolean {
  /* A STRING RENDER IS ALWAYS A RETURN.

     Not because it is one, but because of what the answer is used for: it
     decides whether the title sequence plays. The prerendered files are what
     a reader sees before the bundle runs — or instead of it, with scripts
     off — and a sequence that cannot run should not be the thing standing in
     front of the page in that markup. Saying "return" here renders the site
     itself, ready to read. The browser asks again on mount and gets the real
     answer. */
  if (typeof window === 'undefined') return true;

  const nav = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;

  // a refresh is a request, whatever the referrer happens to still say
  if (nav?.type === 'reload') return false;
  if (nav?.type === 'back_forward') return true;

  try {
    const from = document.referrer;
    return Boolean(from) && new URL(from).origin === window.location.origin;
  } catch {
    // an opaque or malformed referrer simply means "not from here"
    return false;
  }
}

const listeners = new Set<(r: Route) => void>();

/* ---------------------------------------------------------------------
   SCROLL MEMORY

   The browser's own restoration is turned off, because it is wrong here.
   It restores the scroll position at the moment `popstate` fires, which on
   this site is several hundred milliseconds before the incoming section has
   been rendered — so it restores against the outgoing page's height and
   then the page changes under it.

   So we hold the positions ourselves and hand them over at the exact frame
   the content swaps, which is inside the transition timeline. Clicking a
   nav item goes to the top, because that is what pressing a link means.
   Pressing Back returns you to where you were, because that is what Back
   means. Those are different intentions and they get different answers.
   --------------------------------------------------------------------- */

if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual';
}

const positions = new Map<Route, number>();
let here: Route = typeof window === 'undefined' ? '/' : readRoute();
let pending = 0;

/** where the section that is about to appear should start, in px */
export function takePendingScroll(): number {
  const y = pending;
  pending = 0;
  return y;
}

/** remember where we were before leaving, whatever the reason */
function leave() {
  positions.set(here, window.scrollY);
}

export function navigate(to: Route) {
  if (readRoute() === to) return;
  leave();
  here = to;
  // a link press means the top of the destination, not wherever you last were
  pending = 0;
  window.history.pushState(null, '', to);
  for (const fn of listeners) fn(to);
}

/* ---------------------------------------------------------------------
   ONE listener, at module scope, and the reason is a bug that was here.

   `useRoute` is called by more than one component — the shell and the
   navigation bar both need to know the route. When the popstate handler
   lived inside the hook, every one of those components registered its own,
   and a single press of Back ran the bookkeeping twice:

     first handler   save /contact at 0, hand over /certificates at 900
     second handler  save /certificates at 0  ← overwriting the 900
                     hand over /certificates at 0

   so the position was always restored as zero, and it looked like the
   restore had simply never been implemented. Bookkeeping is not something
   every subscriber does; it is something that happens once and is then
   announced. Subscription and side effect are different jobs and this is
   what it costs to conflate them.
   --------------------------------------------------------------------- */

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    const to = readRoute();
    leave();
    here = to;
    // Back means where you were; a link press means the top
    pending = positions.get(to) ?? 0;
    for (const fn of listeners) fn(to);
  });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(readRoute);

  /* Subscription only. Back and forward are handled once, above, and every
     subscriber is told the answer rather than working it out again. */
  useEffect(() => {
    listeners.add(setRoute);
    return () => {
      listeners.delete(setRoute);
    };
  }, []);

  return route;
}
