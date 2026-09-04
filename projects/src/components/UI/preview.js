/**
 * preview.js - the cursor preview in the Full index.
 *
 * PHASE 3. In Full the media is withdrawn and the eight pieces are set as
 * type, which is the right composition for an index but leaves the reader
 * with names and no work. The preview gives the artwork back on demand
 * without putting it permanently back on the page: hovering a name raises
 * one card that trails the cursor.
 *
 * There is exactly one card for the whole index, not one per project. It is
 * moved and re-pointed rather than created and destroyed, so hovering across
 * eight names in a second costs eight `src` swaps on an already-decoded
 * image and no layout at all.
 *
 * It is decoration in the strict sense - `aria-hidden`, pointer-transparent,
 * and gated on a device with a real cursor. Every name is a link that works
 * without it, and the title, category and year are all in the index itself.
 */

import { h } from '../../core/dom.js';
import { createFollower, canHover } from '../../hooks/useInteraction.js';

/* keep the card off the very edge of the window */
const MARGIN = 18;

export function Preview() {
  const img = h('img.preview__img', { alt: '', decoding: 'async' });
  const title = h('span.preview__title');

  /* two elements, two jobs: the outer one is moved every frame by the
     follower, the inner one carries the reveal. Keeping them apart means
     the reveal transition is never restarted by a position update. */
  const el = h(
    'div.preview',
    { 'aria-hidden': 'true' },
    h('span.preview__card', null, h('span.preview__frame', null, img), title)
  );

  const follower = createFollower(el, { lambda: 13 });
  let shown = null;

  /** keep the whole card on screen, whatever corner the cursor is in */
  function aim(x, y) {
    const w = el.offsetWidth || 300;
    const hgt = el.offsetHeight || 170;
    follower.aim(
      Math.max(w / 2 + MARGIN, Math.min(innerWidth - w / 2 - MARGIN, x)),
      Math.max(hgt / 2 + MARGIN, Math.min(innerHeight - hgt / 2 - MARGIN, y))
    );
  }

  return {
    el,

    show(project, x, y) {
      if (!canHover() || shown === project.id) {
        if (canHover()) aim(x, y);
        return;
      }
      shown = project.id;
      img.src = project.image;
      title.textContent = project.title;
      el.style.setProperty('--ar', project.ar);
      follower.active = true;
      aim(x, y);
      el.classList.add('is-shown');
    },

    move(x, y) {
      if (shown) aim(x, y);
    },

    hide() {
      shown = null;
      follower.active = false;
      el.classList.remove('is-shown');
    },
  };
}
