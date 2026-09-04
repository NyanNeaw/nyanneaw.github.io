import { h } from '../../core/dom.js';
import { sfx } from '../../../../src/motion/audio';
import { soundToggle } from './soundToggle.js';

/* ---------------------------------------------------------------------
   The pause menu, on the gallery side.

   WHY THIS EXISTS TWICE

   The portfolio's copy is a React component. This entry is four and a half
   thousand lines of deliberately zero-dependency ES modules with its own
   shader pipeline, and pulling React in to render one overlay would cost
   more than the whole gallery bundle weighs.

   WHAT IS NOT WRITTEN TWICE IS THE LOOK. This builds the same class names in
   the same nesting and the page loads the portfolio's own `pause.css`, so
   there is exactly one stylesheet saying what the menu looks like and no way
   for the two copies to drift apart visually. Change the blade geometry over
   there and it changes here on the same commit. What is duplicated is only
   the behaviour — about a page of it.

   ONE THING THE PORTFOLIO'S COPY HAS AND THIS ONE DOES NOT

     the punch on the selected word. That is a GSAP tween and GSAP is not on
     this page. The selection still reads: the blade is what carries it.

   The figure and the sound both arrived since: the figure is one animated
   WebP in one `<img>`, and the audio is the portfolio's own module imported
   rather than reimplemented — see the note at the top of `main.js`. So the
   bottom row carries a real toggle, and it reports the same preference the
   portfolio's does because there is only one.

   Every destination is a REAL ANCHOR to a real URL, and that is not
   shorthand. The gallery is a separate document; going to `/about` from here
   is a navigation, not a route change. So middle-click, ctrl-click and
   copy-link all behave the way the reader expects, and the menu still lists
   the site correctly if this module never runs.
   --------------------------------------------------------------------- */

const ITEMS = [
  { label: 'Home', note: 'Back to the front', href: '/' },
  { label: 'About', note: 'Who is doing this', href: '/about' },
  { label: 'Certificates', note: 'The record so far', href: '/certificates' },
  { label: 'Projects', note: 'You are here', href: '/projects/' },
  { label: 'Contact', note: 'Start a conversation', href: '/contact' },
];

/* Straight from the portfolio's `PLACEMENT`, and it has to stay that way.
   `r` and `k` are degrees; `x` and `y` are FRACTIONS OF THE TYPE SIZE, not
   em — the row multiplies them by `--item`. */
const PLACEMENT = [
  { r: -16, k: -15, x: -0.12, y: 0.05, z: 1 },
  { r: -1, k: -12, x: 0.0, y: 0.032, z: 0 },
  { r: -5, k: -8, x: -0.15, y: 0.019, z: 3 },
  { r: 10, k: 10, x: -0.04, y: 0.008, z: 2 },
  { r: 16, k: 15, x: 0.0, y: 0.0, z: 0 },
];

/** this page is the fourth entry, so that is what the menu opens on */
const HERE = 3;

/* --- the side rail ------------------------------------------------------- */

/* The same measurement the portfolio's `SideRail` does, for the same reason:
   the line is rotated a quarter turn, so its LENGTH runs down the screen and
   a `vh` cannot know how long a given string is at a given size. Lay it out
   once at a probe size to learn px-of-length per px-of-font-size — exact,
   because every length in the rail is in `em` and scales with it in lockstep
   — then one divide gives the size that makes it exactly one viewport tall. */
const PROBE = 100;
const FALLBACK_INSET = 0.127;
const FALLBACK_LEAD = 0.056;
const EDGE_BLEED = 0.025;

function inkOffsets(el, size) {
  const fallback = { inset: FALLBACK_INSET * size, lead: FALLBACK_LEAD * size };
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return fallback;
  const cs = getComputedStyle(el);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
  const m = ctx.measureText('0');
  const box = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
  if (!box || !m.actualBoundingBoxAscent) return fallback;
  return {
    /* half-leading, then the em box top down to the ink top */
    inset: (size - box) / 2 + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent,
    /* positive to the LEFT of the origin, so ink starting after it is negative */
    lead: -m.actualBoundingBoxLeft,
  };
}

function fitRail(el) {
  el.style.fontSize = `${PROBE}px`;
  const per = el.offsetWidth / PROBE;
  /* zero means the narrow-width rule has it `display: none`. Dividing by it
     would set a font-size of Infinity that would still be there on widening. */
  if (!per) {
    el.style.removeProperty('font-size');
    return;
  }
  const size = window.innerHeight / per;
  el.style.fontSize = `${size}px`;
  const { inset, lead } = inkOffsets(el, size);
  el.style.setProperty('--ink-inset', `${inset + EDGE_BLEED * size}px`);
  el.style.setProperty('--ink-lead', `${lead}px`);
}

/* --- the menu ------------------------------------------------------------ */

/**
 * @param {object} [opts]
 * @param {() => void} [opts.onOpen]
 * @param {() => void} [opts.onClose]
 * @returns {{ el: HTMLElement, trigger: HTMLElement, show: () => void,
 *            hide: () => void, readonly open: boolean }}
 *   `trigger` goes in the chrome's top-right corner; `el` must be appended
 *   OUTSIDE `.chrome`, which carries `mix-blend-mode: difference` and would
 *   invert the whole overlay.
 */
export function PauseMenu({ onOpen, onClose } = {}) {
  let index = HERE;
  let open = false;
  let returnTo = null;
  let releaseBehind = null;

  /* --- the way in ------------------------------------------------------- */

  const trigger = h(
    'button.pause__open.label.chrome__tr',
    {
      type: 'button',
      'aria-expanded': 'false',
      onClick: (e) => {
        returnTo = e.currentTarget;
        show();
      },
    },
    h('span.pause__openBars', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('span.pause__openWord', { text: 'Menu' }),
    h('kbd.pause__key', { text: 'Tab' }),
  );

  /* --- the overlay ------------------------------------------------------ */

  const num = h('span.pause__num');
  const rail = h(
    'div.pause__side',
    { 'aria-hidden': 'true' },
    num,
    h('span.pause__name', { text: 'Akkarawat' }),
  );

  /* The figure, on the empty half. Same file, same box, same rules as the
     portfolio's — the browser decodes and loops it, so there is nothing
     here to drive. `prefers-reduced-motion` gets a still of the same frame,
     because an animated WebP in an `<img>` cannot be stopped from script. */
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const figure = h('img.figure', {
    src: still ? '/media/figure-still.png' : '/media/figure.webp',
    width: 496,
    height: 816,
    alt: '',
    'aria-hidden': 'true',
    decoding: 'async',
    draggable: 'false',
  });

  const items = [];
  const list = h('ul.pause__list', { role: 'menu' });
  /* the list IS the site's navigation, so it is a `<nav>` — the same
     wrapper the portfolio's copy carries, and like it, painting nothing */
  const navEl = h('nav.pause__nav', { 'aria-label': 'Site' }, list);

  ITEMS.forEach((item, i) => {
    const p = PLACEMENT[i];
    const a = h(
      'a.pause__item',
      {
        id: `pause-item-${i}`,
        role: 'menuitem',
        tabindex: '-1',
        href: item.href,
        onMouseEnter: () => select(i),
        onFocus: () => select(i),
      },
      h('span.pause__wedge', { 'aria-hidden': 'true' }),
      h('span.pause__label', { 'data-word': item.label, text: item.label }),
      /* the same word again, clipped to the blade — see `pause.css` */
      h('span.pause__cut', { 'aria-hidden': 'true', text: item.label }),
    );
    if (i === HERE) a.setAttribute('aria-current', 'page');

    const row = h('li.pause__row', { role: 'none' }, a);
    row.style.cssText =
      `--px:${p.x};--py:${p.y};--pr:${p.r}deg;--pk:${p.k}deg;--pz:${p.z}`;

    items.push(a);
    list.append(row);
  });

  const note = h('p.pause__note');
  const kindWord = h('span');
  const kind = h('p.pause__kind', null, kindWord,
    h('i.pause__rule', { 'aria-hidden': 'true' }));

  const panel = h(
    'div.pause__panel',
    {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': 'Site menu',
      /* driven with the arrows rather than with Tab, so focus stays on the
         panel and the active entry is announced through activedescendant */
      tabindex: '-1',
      onClick: (e) => e.stopPropagation(),
    },
    rail,
    h('div.pause__shards', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    figure,
    navEl,
    h('div.pause__strip', null, note, kind),
    h(
      'div.pause__bar',
      null,
      /* `⎵` is the space bar as the reference draws it — the key, not the
         word for it. Enter and Escape still work; they are simply not the
         two this advertises. */
      h('div.pause__extras', null, soundToggle()),
      h(
        'div.pause__hints',
        null,
        h('span', null, h('kbd.pause__space', null, h('i', { text: 'Space' })), ' Confirm'),
        h('span', null, h('kbd', { text: 'C' }), ' Close'),
      ),
    ),
  );

  const el = h('div.pause', { onClick: () => hide() }, panel);
  el.hidden = true;

  /* --- state ------------------------------------------------------------ */

  function select(i) {
    if (i !== index) sfx.play('nav');
    index = i;
    for (let n = 0; n < items.length; n += 1) {
      if (n === i) items[n].setAttribute('data-on', '');
      else items[n].removeAttribute('data-on');
    }
    panel.setAttribute('aria-activedescendant', `pause-item-${i}`);
    num.textContent = String(i + 1).padStart(2, '0');
    note.textContent = ITEMS[i].note;
    kindWord.textContent = i === HERE ? 'This page' : 'Section';
  }

  function show() {
    if (open) return;
    open = true;
    el.hidden = false;
    select(HERE);
    /* after it is displayed: `offsetWidth` on a hidden element is zero, and
       the fit divides by it */
    fitRail(rail);
    trigger.setAttribute('aria-expanded', 'true');

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const behind = document.getElementById('app');
    if (behind) behind.inert = true;
    releaseBehind = () => {
      document.body.style.overflow = prevOverflow;
      if (behind) behind.inert = false;
    };

    panel.focus({ preventScroll: true });
    if (onOpen) onOpen();
  }

  function hide() {
    if (!open) return;
    open = false;
    el.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (releaseBehind) releaseBehind();
    releaseBehind = null;
    if (returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true });
    if (onClose) onClose();
  }

  /* --- keys ------------------------------------------------------------- */

  /* Tab opens it, with the same three guards the portfolio uses: not while
     the reader is typing, Escape always closes, and there is a visible
     trigger for the devices that have no Tab key at all. */
  const typing = (t) =>
    t instanceof HTMLElement &&
    (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName));

  document.addEventListener('keydown', (e) => {
    if (!open) {
      if (e.key === 'Tab' && !typing(e.target)) {
        e.preventDefault();
        returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        show();
      }
      return;
    }
    switch (e.key) {
      case 'Escape':
      /* C is what the hints advertise. Escape stays bound because it is what
         a dialog is required to answer to, advertised or not. */
      case 'c':
      case 'C':
      case 'Tab':
        e.preventDefault();
        hide();
        break;
      case 'ArrowDown':
      case 'ArrowRight':
        e.preventDefault();
        select((index + 1) % ITEMS.length);
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        e.preventDefault();
        select((index - 1 + ITEMS.length) % ITEMS.length);
        break;
      case 'Home':
        e.preventDefault();
        select(0);
        break;
      case 'End':
        e.preventDefault();
        select(ITEMS.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        items[index].click();
        break;
      default:
        break;
    }
  });

  window.addEventListener('resize', () => {
    if (open) fitRail(rail);
  });

  return {
    el,
    trigger,
    show,
    hide,
    get open() {
      return open;
    },
  };
}
