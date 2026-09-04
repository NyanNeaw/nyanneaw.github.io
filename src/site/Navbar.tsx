/* ---------------------------------------------------------------------
   The persistent chrome.

   One line, 64px, hairline under it. Four client routes plus one real
   navigation: Projects leaves for `/projects/`, which is a separate Vite
   entry with its own WebGL context, so it gets an anchor rather than a
   pushState. That difference is deliberate and visible in the markup.
   --------------------------------------------------------------------- */

import type { Ref } from 'react';
import { CERTIFICATE_SITE_URL } from '../config';
import { browserOwnsClick, depart } from '../motion/depart';
import { useReducedMotion } from '../motion/useReducedMotion';
import { SoundToggle } from './SoundToggle';
import { navigate, type Route, useRoute } from '../router';

const LINKS: { label: string; to: Route }[] = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Certificates', to: '/certificates' },
  { label: 'Contact', to: '/contact' },
];

type Props = {
  /** the meter under the bar reads `--progress` and `--speed` off this */
  ref?: Ref<HTMLElement>;
};

export function Navbar({ ref }: Props) {
  const route = useRoute();
  const reduced = useReducedMotion();

  return (
    <header className="nav" ref={ref}>
      <a
        className="nav__mark label"
        data-magnetic
        href="/"
        onClick={(e) => {
          e.preventDefault();
          navigate('/');
        }}
      >
        Akkarawat
      </a>

      <nav className="nav__links" aria-label="Sections">
        {LINKS.map(({ label, to }) => (
          <a
            key={to}
            className="nav__link label"
            data-magnetic
            href={to}
            aria-current={route === to ? 'page' : undefined}
            onClick={(e) => {
              // let modified clicks open a new tab the way the user expects
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              navigate(to);
            }}
          >
            {label}
          </a>
        ))}

        {/* A real page, not a route: the gallery ships its own bundle. It
            is still an ordinary anchor — the handler only covers the seam,
            and a middle click or ctrl-click goes straight past it. */}
        <a
          className="nav__link label"
          data-magnetic
          href={CERTIFICATE_SITE_URL}
          onClick={(e) => {
            if (browserOwnsClick(e)) return;
            e.preventDefault();
            depart(CERTIFICATE_SITE_URL, reduced);
          }}
        >
          Projects
        </a>

        <SoundToggle where="nav" />
      </nav>

      {/* how far down the page, and how fast — written by the viewport field */}
      <span className="nav__meter" aria-hidden="true" />
    </header>
  );
}
