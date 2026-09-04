/**
 * detail.js - the project detail panel.
 *
 * PHASE 3. Opening a piece inverts the site: the gallery is paper on ink,
 * the detail is ink on paper. That is the whole art direction of this view,
 * and it costs nothing but the two colours already in `tokens.css`. The
 * gallery stays behind the scrim rather than being replaced, so a project
 * reads as something lifted out of the composition rather than a page you
 * navigated away to.
 *
 * The shell is built once and refilled. Only the media stack is rebuilt per
 * project, because the number of plates varies between two and four.
 *
 * Each project has exactly one artwork, so the stack is that artwork
 * re-cropped by the `plates` record in `data/projects.js` - the piece whole,
 * then details pulled out of it. Nothing is invented that does not exist.
 *
 * While it is open the gallery behind it is `inert`, which takes it out of
 * the tab order and hides it from assistive technology in one attribute, so
 * focus cannot wander behind the panel.
 */

import { h } from '../../core/dom.js';

export function Detail({ onClose }) {
  const title = h('h2.detail__title', { id: 'detail-title' });
  const description = h('p.detail__desc');
  const category = h('span.pill');
  const client = h('span.pill');
  const year = h('span.pill');
  const award = h('span.pill.pill--award');

  const open = h('a.detail__open', {
    target: '_blank',
    rel: 'noopener',
    'aria-label': 'Open the artwork in a new tab',
  });

  const meta = h('div.detail__meta', null, open, client, category, year, award);
  const plates = h('div.detail__plates');

  const close = h('button.detail__close', {
    type: 'button',
    'aria-label': 'Close project',
    onClick: () => onClose(),
  });

  const ring = h('span.detail__ring', { 'aria-hidden': 'true' });

  const panel = h(
    'div.detail__panel',
    null,
    h(
      'div.detail__side',
      null,
      title,
      description,
      meta,
      h('div.detail__foot', null, ring)
    ),
    plates
  );

  const scrim = h('div.detail__scrim', { onClick: () => onClose() });

  const el = h(
    'div.detail',
    {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'detail-title',
      hidden: true,
    },
    scrim,
    panel,
    close
  );

  /* how far through the media stack the reader is */
  panel.addEventListener(
    'scroll',
    () => {
      const travel = panel.scrollHeight - panel.clientHeight;
      ring.style.setProperty(
        '--read',
        travel > 0 ? (panel.scrollTop / travel).toFixed(3) : '0'
      );
    },
    { passive: true }
  );

  function fill(project) {
    title.textContent = project.title;
    description.textContent = project.description;

    client.textContent = project.client;
    category.textContent = project.category;
    year.textContent = project.year;

    award.textContent = project.award || '';
    award.hidden = !project.award;

    /* the arrow leaves for where the work actually lives when there is
       somewhere to go, and opens the artwork when there is not */
    open.href = project.link || project.image;
    open.setAttribute(
      'aria-label',
      project.link ? `Open ${project.title}` : 'Open the artwork in a new tab'
    );

    /* THREE WAYS TO FILL THE STACK, IN ORDER OF HOW REAL THEY ARE.

       `shots` is a list of separate files and wins: these are different
       photographs of different things, so each is shown whole, at its own
       shape, and `--ar: auto` lets the image say what that shape is rather
       than a crop deciding for it.

       `plates` is the older arrangement — one artwork re-cropped — and is
       still honoured for anything that has it.

       Neither, and the stack is the hero image alone, which is a page
       rather than an empty column. */
    const stack = project.shots
      ? project.shots.map((src, i) => ({ src, ar: 'auto', focus: '50% 50%', zoom: 1, i }))
      : (project.plates || [{ ar: project.ar, focus: '50% 50%', zoom: 1 }]).map((plate, i) => ({
          src: project.image,
          ar: plate.ar,
          focus: plate.focus,
          zoom: plate.zoom,
          i,
        }));

    plates.replaceChildren(
      ...stack.map(({ src, ar, focus, zoom, i }) =>
        h(
          'figure.shot',
          {
            class: ar === 'auto' ? 'shot--own' : '',
            '--ar': ar,
            '--focus': focus,
            '--zoom': zoom,
          },
          h('img.shot__img', {
            src,
            /* the first shot is the piece; the rest are more of the same
               piece, so naming them again only repeats noise */
            alt: i === 0 ? `${project.title} - ${project.category}, ${project.year}` : '',
            decoding: 'async',
            loading: i < 2 ? 'eager' : 'lazy',
            draggable: 'false',
          })
        )
      )
    );

    panel.scrollTop = 0;
    ring.style.setProperty('--read', '0');
  }

  /* `hidden` cannot be restored the instant the class comes off or the
     panel disappears mid-transition, so it waits out the duration the
     stylesheet actually declares - which is 1ms under reduced motion. */
  const exit = () =>
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--dur')
    ) || 620;

  let timer = 0;

  return {
    el,

    open(project) {
      clearTimeout(timer);
      fill(project);
      el.hidden = false;
      /* let the hidden attribute land before the transition starts */
      requestAnimationFrame(() => el.classList.add('is-open'));
      close.focus({ preventScroll: true });
    },

    close() {
      clearTimeout(timer);
      el.classList.remove('is-open');
      timer = setTimeout(() => {
        el.hidden = true;
      }, exit());
    },

    get isOpen() {
      return !el.hidden;
    },
  };
}
