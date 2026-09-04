/**
 * profile.js - the portal.
 *
 * PHASE 3. The reference opens its profile as a chrome torus with the
 * practice's details held inside the hole. It is the one moment in the site
 * that is purely an image rather than a piece of work, so it is also the one
 * place a bit of spectacle is the point.
 *
 * It is **not** WebGL. A torus that only ever faces the viewer is a ring,
 * and a ring of smeared metal is a conic-gradient masked to a band: one
 * element, no scene, no geometry, no render loop. Three layers stacked -
 * a blurred halo, the chrome band, and a chromatic fringe blended over it -
 * get close enough that reaching for a 3D renderer would buy nothing but
 * download size and a fallback to write.
 *
 * The ring answers the cursor rather than spinning on its own: turning with
 * the pointer and tilting slightly toward it. Nothing here animates unless
 * somebody is moving the mouse, which is the rule the rest of the site is
 * built on.
 *
 * PHASE 4 added the only part of it that is not paint: two backdrop layers
 * that sample the gallery behind the ring and bend it, so the band refracts
 * a real scene instead of illustrating one. Where backdrop-filter is not
 * supported they simply do not paint, and what is left is the phase 3 ring.
 */

import { h } from '../../core/dom.js';
import { subscribe, damp } from '../../core/ticker.js';
import { studio } from '../../data/projects.js';
import { loadModel } from '../../../../src/motion/gltf';
import { createPlushie } from '../../../../src/motion/plushie';
import { sfx } from '../../../../src/motion/audio';

/* how far the ring turns across the full width of the window, in degrees */
const SPIN = 26;

/* how far the whole portal tilts toward the cursor, in degrees */
const TILT = 7;

const LAMBDA = 6;
const REST = 0.01;

export function Profile({ onClose }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const bio = h('p.portal__bio', { text: studio.bio });

  const standing = h('p.portal__standing.label', { text: studio.standing || '' });
  standing.hidden = !studio.standing;

  const links = h(
    'ul.portal__links',
    null,
    ...studio.links.map((link) =>
      h(
        'li',
        null,
        h('a.portal__link.label.u', {
          href: link.href,
          target: '_blank',
          rel: 'noopener',
          text: link.label,
        })
      )
    ),
    h(
      'li',
      null,
      h('a.portal__link.label.u', {
        href: `mailto:${studio.email}`,
        text: 'Email',
      })
    )
  );

  /* WHAT IS IN THE HOLE.

     The ring used to hold the record: a name, a paragraph, a line of
     standing, some links — the same words the rest of the site already
     says, set inside a circle. This is the one place in the whole thing
     that exists purely to be looked at, and a bio is not that.

     So it holds the plushie instead. The same model the portfolio's About
     section runs, the same renderer, imported rather than reimplemented for
     exactly the reason `audio.ts` is: `plushie.ts` and `gltf.ts` are plain
     modules with no framework in them, and Vite compiles TypeScript for
     this bundle regardless of what is importing it. One hand-written glTF
     reader, one WebGL2 renderer, two entries.

     She spins and bounces on her own here rather than answering the cursor
     the way she does over there — nobody comes to a thing called Surprise
     to drag something. The alarm underneath is on a loop for as long as the
     portal is open and stops when it closes.

     The name stays because the dialog is labelled by it and a dialog with
     no accessible name is a dialog a screen reader announces as nothing. It
     is `.visually-hidden`, not deleted. */
  const name = h('h2.portal__name.visually-hidden', { id: 'portal-name', text: 'Surprise' });

  const toy = h('canvas.portal__toy', { 'aria-hidden': 'true' });

  const core = h('div.portal__core.portal__core--toy', null, name, toy);

  /* the record is not shown any more, but the data is still real and the
     next person to want it should not have to go and re-derive it */
  void bio;
  void standing;
  void links;

  /* Three passes at the same ring: glow, metal, and the colour that leaks
     off the edge of polished metal. They are wrapped rather than laid
     straight into the stage so that on a phone the ring can become a block
     with the record beneath it, instead of the record being trapped inside
     the ring's own box at a four-word measure. */
  const ring = h(
    'div.portal__ringwrap',
    { 'aria-hidden': 'true' },
    h('span.portal__halo'),
    /* PHASE 4: the band actually bends what is behind it. This is the one
       layer that is not paint - it samples the gallery through the ring. */
    h('span.portal__glass'),
    h('span.portal__caustic'),
    h('span.portal__ring'),
    h('span.portal__fringe')
  );

  const stage = h('div.portal__stage', null, ring, core);

  const el = h(
    'div.portal',
    {
      role: 'dialog',
      'aria-labelledby': 'portal-name',
      hidden: true,
    },
    h('div.portal__scrim', { onClick: () => onClose() }),
    stage
  );

  /* --- the ring answers the cursor ----------------------------------- */

  let tSpin = 0;
  let tTiltX = 0;
  let tTiltY = 0;
  let spin = 0;
  let tiltX = 0;
  let tiltY = 0;
  let release = null;
  let open = false;

  function wake() {
    if (!release && !still.matches) release = subscribe(frame);
  }

  function frame(dt) {
    spin = damp(spin, tSpin, LAMBDA, dt);
    tiltX = damp(tiltX, tTiltX, LAMBDA, dt);
    tiltY = damp(tiltY, tTiltY, LAMBDA, dt);

    stage.style.setProperty('--spin', spin.toFixed(2) + 'deg');
    stage.style.setProperty('--tilt-x', tiltX.toFixed(2) + 'deg');
    stage.style.setProperty('--tilt-y', tiltY.toFixed(2) + 'deg');

    if (
      Math.abs(spin - tSpin) < REST &&
      Math.abs(tiltX - tTiltX) < REST &&
      Math.abs(tiltY - tTiltY) < REST
    ) {
      release();
      release = null;
    }
  }

  function onPointer(e) {
    if (!open || still.matches) return;
    const nx = (e.clientX / innerWidth) * 2 - 1;
    const ny = (e.clientY / innerHeight) * 2 - 1;
    tSpin = nx * SPIN;
    tTiltY = nx * TILT;
    tTiltX = -ny * TILT;
    wake();
  }

  addEventListener('pointermove', onPointer, { passive: true });

  const exit = () =>
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--dur')
    ) || 620;

  let timer = 0;

  /* --- the toy, and the noise it makes -------------------------------- */

  /* BUILT ON FIRST OPEN, NOT ON LOAD.

     A WebGL2 context, a glTF parse and a decode of the model is not work to
     do for every visitor on the chance that one of them presses a corner.
     It is built the first time the portal opens and then kept, because the
     second open should be instant and the model is already in memory. */
  let toyStage = null;
  let toyBuilding = false;
  let stopAlarm = null;

  function buildToy() {
    if (toyStage || toyBuilding) return;
    toyBuilding = true;
    loadModel('/models/miku-plushie.glb')
      .then((model) => {
        toyStage = createPlushie(toy, model);
        toyStage.setReduced(still.matches);
        toyStage.setActive(open);
      })
      .catch((error) => {
        /* a missing toy is not a broken portal: the ring is still the ring,
           and the alarm still plays. Say it once and stand down. */
        console.warn('[surprise]', error);
      })
      .finally(() => {
        toyBuilding = false;
      });
  }

  return {
    el,

    open() {
      clearTimeout(timer);
      open = true;
      el.hidden = false;
      requestAnimationFrame(() => el.classList.add('is-open'));

      buildToy();
      toyStage?.setActive(true);

      /* The file is not part of the opening load — see `want`. Asking for it
         here means the first open may be silent for as long as one fetch
         takes, and every open after it is not. Guarded on `open` because by
         the time this resolves the reader may have closed it again, and an
         alarm starting in a shut portal is the worst possible outcome. */
      void sfx.want('miku-alarm').then(() => {
        if (!open || stopAlarm) return;
        stopAlarm = sfx.loop('miku-alarm');
      });

      /* focus the panel itself: there are no links in here any more */
      el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    },

    close() {
      clearTimeout(timer);
      open = false;
      el.classList.remove('is-open');

      stopAlarm?.();
      stopAlarm = null;

      timer = setTimeout(() => {
        el.hidden = true;
        /* the renderer keeps its context and its buffers, but there is no
           reason for it to be drawing frames behind a hidden panel */
        toyStage?.setActive(false);
      }, exit());
    },

    get isOpen() {
      return open;
    },
  };
}
