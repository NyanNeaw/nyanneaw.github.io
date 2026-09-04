import { h } from '../../core/dom.js';
import { studio } from '../../data/projects.js';

/**
 * Four corner anchors and nothing else. Each one is either a control or a
 * piece of orientation:
 *
 *   top-left      identity, and the way back to Featured
 *   top-right     THE PAUSE MENU'S TRIGGER, which this file does not own
 *   bottom-left   the Featured / Full switch
 *   bottom-right  the surprise, and the way out of it
 *
 * THE WAY OUT USED TO BE HERE AND IS NOT ANY MORE.
 *
 * The gallery is a separate Vite entry with its own bundle, reached from the
 * portfolio by a real navigation, and for a long time that was a one-way
 * door — so a `Portfolio` anchor sat in the bottom-left as the only way back.
 *
 * The pause menu lists the whole site now, this page included, and it is one
 * key away from anywhere. A second, differently-worded link to the same
 * place in a corner is not redundancy that helps, it is two answers to one
 * question. The corner it used to occupy holds the view switch alone.
 *
 * The trigger for that menu is passed IN rather than built here: the menu
 * owns its own button because the button carries its open state, and the
 * chrome only owns where it sits.
 */
export function Navigation({ onView, onProfile, menuTrigger }) {
  const link = (view, label) =>
    h('a.views__item.label.u', {
      href: `#/${view}`,
      'data-view': view,
      text: label,
      onClick: (e) => {
        e.preventDefault();
        onView(view);
      },
    });

  const featured = link('featured', 'Featured');
  const full = link('full', 'Full');

  /* The same corner is the way in and the way out - it never becomes a
     second control, it only changes what it says. It sits bottom-right now,
     where the scroll hint used to be: the top-right corner is the menu's. */
  const profile = h('a.chrome__br.label.u', {
    href: '#/profile',
    text: 'Surprise',
    'aria-expanded': 'false',
    onClick: (e) => {
      e.preventDefault();
      onProfile();
    },
  });

  const el = h(
    'div.chrome',
    null,
    h(
      'a.chrome__tl.wordmark.u',
      {
        href: '#/featured',
        'aria-label': `${studio.name}, back to featured work`,
        onClick: (e) => {
          e.preventDefault();
          onView('featured');
        },
      },
      h('span.wordmark__name.label', { text: studio.name }),
      h('span.wordmark__role.label', { text: studio.role })
    ),
    menuTrigger,
    h(
      'nav.chrome__bl.views',
      { 'aria-label': 'Project views' },
      featured,
      full
    ),
    profile
  );

  /** reflect the current view in the interface */
  function setView(view) {
    for (const item of [featured, full]) {
      item.setAttribute('aria-current', String(item.dataset.view === view));
    }
  }

  /** the corner reports whether the portal is open */
  function setProfile(isOpen) {
    profile.textContent = isOpen ? 'Close' : 'Surprise';
    profile.setAttribute('aria-expanded', String(isOpen));
  }

  return { el, setView, setProfile };
}
