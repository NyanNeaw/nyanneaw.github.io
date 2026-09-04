/* ---------------------------------------------------------------------
   The pause menu — the chrome, replacing the bar.

   A full-screen overlay in the Persona 3 Reload idiom: a slanted stack of
   very large uppercase destinations, the selected one thrown out to the
   left with a wedge behind it, a description strip and corner hints. Read
   in this site's palette rather than the game's — near-black, off-white,
   and the one red doing exactly the job the game's pink slash does.

   TAB, AND THE THREE THINGS IT BREAKS

   Tab is the key that moves focus. Taking it over globally is not a small
   liberty, and it was asked for, so it is taken — with the three guards
   that stop it costing more than it buys:

     it does not fire while the reader is typing. A contact form where Tab
     summons a menu instead of moving to the next field is a form nobody
     can fill in.

     Escape closes as well, because a reader who has opened something they
     did not mean to open reaches for Escape.

     and there is a visible trigger. Phones have no Tab key at all — a
     Tab-only menu would leave every touch device with no navigation
     whatsoever, which is not a style decision, it is a missing site.

   While it is open it is a real dialog: focus moves in, the page behind is
   inert, Escape leaves, and focus returns to whatever opened it.
   --------------------------------------------------------------------- */

import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import gsap from 'gsap';
import { CERTIFICATE_SITE_URL } from '../config';
import { browserOwnsClick, depart } from '../motion/depart';
import { useReducedMotion } from '../motion/useReducedMotion';
import { navigate, type Route, useRoute } from '../router';
import { sfx } from '../motion/audio';
import { FallingFigure } from './FallingFigure';
import { SideRail } from './SideRail';
import { SoundToggle } from './SoundToggle';

/** how far apart the items arrive, in seconds */
const STAGGER = 0.045;

/* The punch on every selection change.

   The reference springs the word to 1.5 and straight back over 100ms —
   `direction: alternate`, so it is a hit rather than a state. Half a scale
   is a lot for a nav item that is already the size of a headline, so this is
   the same gesture at a size that does not throw the stack around. */
const PUNCH = 1.085;
const PUNCH_TIME = 0.26;

type Item = {
  label: string;
  /** the strip under the stack, the way the game names what a command does */
  note: string;
  /** a client route, or null for the gallery, which is a real navigation */
  to: Route | null;
};

const ITEMS: Item[] = [
  { label: 'Home', note: 'Back to the front', to: '/' },
  { label: 'About', note: 'Who is doing this', to: '/about' },
  { label: 'Certificates', note: 'The record so far', to: '/certificates' },
  { label: 'Projects', note: 'Enter the gallery', to: null },
  { label: 'Contact', note: 'Start a conversation', to: '/contact' },
];

/* THE REFERENCE'S OWN NUMBERS.

   Its nine entries carry these, in its 950-wide frame:

     SKILL       rot -25   x -60   y 55
     ITEM        rot -15   x   0   y 30
     EQUIP       rot -20   x -50   y 35
     PERSONA     rot -15   x -80   y 40
     STATS       rot   0   x   0   y 15
     QUEST       rot -14   x -40   y 20
     SOCIAL LINK rot  -8   x -20   y 20
     CALENDAR    rot  -5   x -60   y 10
     SYSTEM      rot   8   x   0   y  0

   Two things fall out of that list and neither was in the earlier version.

   The rotations are HUGE — twenty-five degrees, not two. Everything here
   was previously in the -2..+2 range, which is why it kept reading as a
   tidy list that had been nudged rather than as a stack thrown down.

   And they FAN: steep at the top, flattening down the list, past level and
   into positive by the last entry, with a vertical offset that shrinks the
   same way. The stack is not slanted, it is splayed.

   Five entries interpolated across the same span, in em so they scale with
   the type rather than with a 950px frame.

   `k` IS A SHEAR, AND IT IS NOT THE SAME THING AS `r`.

   The rotation turns the whole row; the shear leans the letterforms inside
   it. Rotation alone gives a straight word set at an angle — correct type,
   wrong attitude. The pair together is what makes the entries look drawn
   rather than placed, and the two run in step: the row that tilts hardest
   also leans hardest.

   The order they compose in matters and is not the order they are written.
   `rotate` is its own property and CSS applies translate → rotate → scale →
   transform, so the `skewX` in `transform` happens FIRST, inside the row's
   own frame, and the rotation then turns the sheared result. Shearing after
   the turn would shear along the screen's axes instead of the word's, and
   the lean would change character row by row for no reason anyone chose.

   The `y` offsets are half what they were. They are what splays the stack
   open, and the stack is meant to be dense now — the fan comes from `r`. */
/* `r` and `k` are degrees. `x` and `y` are FRACTIONS OF THE TYPE SIZE, not
   em — see `--item`. They were em on the row until it turned out the row's
   em was the body's 13px, so they have been divided down to the fractions
   that reproduce the offsets those numbers were actually producing. */
const PLACEMENT = [
  { r: -16, k: -15, x: -0.12, y: 0.050, z: 1 },
  { r: -1, k: -12, x: 0.00, y: 0.032, z: 0 },
  { r: -5, k: -8, x: -0.15, y: 0.019, z: 3 },
  { r: 10, k: 10, x: -0.04, y: 0.008, z: 2 },
  { r: 16, k: 15, x: 0.00, y: 0.000, z: 0 },
];

type Props = {
  /** the hairline meter reads `--progress` and `--speed` off this */
  meterRef?: Ref<HTMLElement>;
};

export function PauseMenu({ meterRef }: Props) {
  const route = useRoute();
  const reduced = useReducedMotion();

  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const close = useCallback(() => setOpen(false), []);

  /* --- the key ---------------------------------------------------------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const typing =
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        el?.isContentEditable === true;

      if (e.key === 'Tab' && !typing) {
        /* Only the bare key. Ctrl-Tab and its friends belong to the browser
           and taking those would be taking someone's tab switcher. */
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();

        /* NOT INSIDE THE STATE UPDATER.

           This lived in the `setOpen` callback and fired twice per press.
           React is allowed to invoke an updater more than once — it does so
           in development on purpose — so an updater has to be pure. A sound
           is a side effect and belongs out here, where it happens once
           because the event happened once. */
        sfx.play('nav');

        if (!open) {
          returnTo.current = el ?? null;
          // open on whatever route the reader is actually looking at
          const at = ITEMS.findIndex((i) => i.to === route);
          setIndex(at < 0 ? 0 : at);
        }
        setOpen(!open);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    /* `open` is a dependency rather than something read out of a ref during
       render. Re-registering one listener when the menu opens costs nothing
       and keeps the handler honest about what it is looking at. */
  }, [route, open]);

  /* --- going somewhere ---------------------------------------------------- */

  const choose = useCallback(
    (item: Item) => {
      sfx.play('nav');
      close();
      if (item.to === null) {
        depart(CERTIFICATE_SITE_URL, reduced);
        return;
      }
      navigate(item.to);
    },
    [close, reduced],
  );

  /* --- moving and choosing, while it is open ---------------------------- */

  /* THE SELECTION LIVES IN A REF AS WELL AS IN STATE.

     The key handler below needs the current entry, but only when Enter is
     pressed. Reading `index` out of the closure meant listing it as a
     dependency, which meant this whole effect tore down and rebuilt on every
     arrow press — and this effect does far more than add a listener. Its
     cleanup restores body overflow, un-inerts the page behind, and returns
     focus to the trigger; the body then re-inerts and re-focuses the panel.
     Every keystroke ran that whole round trip.

     TO BE ACCURATE ABOUT WHAT THIS FIXED: not the visible glitch. That was
     the blade, and it is dealt with in `pause.css`. Removal and re-add
     happen inside one synchronous commit, so a keypress cannot land between
     them — hammered 40 presses with no delay against both versions and both
     kept every one, with focus on the panel and the page still inert. This
     is DOM work on a keystroke path that did not need doing, and that is the
     whole of the claim. */
  const indexRef = useRef(index);
  indexRef.current = index;

  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Escape':
        /* C is what the hints advertise. Escape stays bound because it is
           what a dialog is required to answer to, advertised or not. */
        case 'c':
        case 'C':
          e.preventDefault();
          sfx.play('nav');
          close();
          break;
        case 'ArrowDown':
        case 'ArrowRight':
          e.preventDefault();
          sfx.play('nav');
          setIndex((i) => (i + 1) % ITEMS.length);
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
          e.preventDefault();
          sfx.play('nav');
          setIndex((i) => (i - 1 + ITEMS.length) % ITEMS.length);
          break;
        case 'Home':
          e.preventDefault();
          setIndex(0);
          break;
        case 'End':
          e.preventDefault();
          setIndex(ITEMS.length - 1);
          break;
        case 'Enter':
        case ' ':
          /* Focus lives on the panel rather than on the entries — the stack
             is driven with the arrows, the way the game's is — so nothing
             else would ever act on a press. */
          e.preventDefault();
          choose(ITEMS[indexRef.current]);
          break;
        default:
          break;
      }
    };

    document.addEventListener('keydown', onKey);
    panelRef.current?.focus();

    // the page behind a modal must not scroll under it
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    /* ...nor be reachable. `inert` takes the content out of the tab order
       and hides it from assistive technology in one attribute — and it goes
       on the regions rather than on the shell, because the menu itself
       lives inside that shell. */
    const behind = [
      document.getElementById('main'),
      document.querySelector<HTMLElement>('.site__foot'),
    ].filter((el): el is HTMLElement => el !== null);
    for (const el of behind) el.inert = true;

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      for (const el of behind) el.inert = false;
      const back = returnTo.current;
      if (back && back.isConnected) back.focus({ preventScroll: true });
    };
  }, [open, close, choose]);

  /* --- the punch --------------------------------------------------------- */

  useEffect(() => {
    const list = listRef.current;
    if (!open || !list || reduced) return;

    const label = list.querySelectorAll<HTMLElement>('.pause__item')[index]
      ?.querySelector<HTMLElement>('.pause__label');
    if (!label) return;

    const tw = gsap.fromTo(
      label,
      { scale: PUNCH },
      { scale: 1, duration: PUNCH_TIME, ease: 'back.out(3)', overwrite: true },
    );
    return () => {
      tw.kill();
      gsap.set(label, { clearProps: 'transform' });
    };
  }, [index, open, reduced]);

  /* --- the entrance ------------------------------------------------------ */

  useEffect(() => {
    const list = listRef.current;
    if (!open || !list || reduced) return;

    const rows = list.querySelectorAll<HTMLElement>('.pause__row');
    const tl = gsap.timeline();
    tl.fromTo(
      rows,
      { xPercent: 26, opacity: 0 },
      { xPercent: 0, opacity: 1, duration: 0.42, ease: 'power3.out', stagger: STAGGER },
    );
    tl.set(rows, { clearProps: 'transform,opacity' });

    return () => {
      tl.kill();
      gsap.set(rows, { clearProps: 'transform,opacity' });
    };
  }, [open, reduced]);

  const current = ITEMS[index];

  return (
    <>
      {/* The meter survives the bar it used to live under: a hairline across
          the very top of the viewport, which is where it was anyway. */}
      <div className="meter" ref={meterRef as Ref<HTMLDivElement>} aria-hidden="true">
        <span className="meter__fill" />
      </div>

      {/* THE SITE'S HEADER IS ONE BUTTON, AND IT IS STILL A HEADER.

          There is no bar of links on this site — the navigation is this
          trigger and the overlay it opens. `<header>` around it and `<nav>`
          around the list below are not decoration bolted on for a checklist:
          they name what these elements already are, which is the entire
          navigation of the site. Neither tag paints anything — the button is
          `position: fixed` and the list is `position: absolute` — so this is
          a change of meaning and not of layout. */}
      <header className="pause__bar-top">
        {/* THE SITE'S NAVIGATION, IN THE DOM AT ALL TIMES.

            This is not the visible navigation — the Menu button beside it
            and the overlay it opens are. This is the navigation for the
            three readers that one does not serve:

              a screen reader, which otherwise gets no navigation landmark
              at all until somebody presses a key nobody told them about

              a page with the bundle blocked or still loading, where the
              overlay does not exist and neither does any way off this page

              anything reading the markup rather than running it, which now
              finds four real `<a href>`s to four real URLs

            `.visually-hidden` and not `display: none` — the difference is
            the whole point, because the second would hide it from exactly
            the readers it is here for. It costs nothing on screen and the
            pixel diff says so. */}
        <nav className="pause__quicknav visually-hidden" aria-label="Pages">
          <ul>
            {ITEMS.map((item) => (
              <li key={item.label}>
                <a href={item.to ?? CERTIFICATE_SITE_URL}>{item.label}</a>
              </li>
            ))}
          </ul>
        </nav>

      <button
        type="button"
        className="pause__open label"
        aria-expanded={open}
        onClick={(e) => {
          returnTo.current = e.currentTarget;
          const at = ITEMS.findIndex((i) => i.to === route);
          setIndex(at < 0 ? 0 : at);
          sfx.play('nav');
          setOpen(true);
        }}
      >
        <span className="pause__openBars" aria-hidden="true">
          <i /><i /><i />
        </span>
        <span className="pause__openWord">Menu</span>
        <kbd className="pause__key">Tab</kbd>
      </button>
      </header>

      {open && (
        <div className="pause" onClick={close}>
          <div
            className="pause__panel"
            role="dialog"
            aria-modal="true"
            aria-label="Site menu"
            /* The list is driven with the arrows rather than with Tab, so
               the focused element stays the panel and the active entry is
               announced through `aria-activedescendant`. That is the pattern
               for a menu you steer, and without it a screen reader would be
               told a dialog had opened and nothing about what was in it. */
            aria-activedescendant={`pause-item-${index}`}
            tabIndex={-1}
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Counter and name as ONE rotated line, so they cannot drift
                apart in size, face or angle — the number is simply the
                first word of it. It sizes itself to the viewport height;
                see the file. */}
            <SideRail index={index} />

            <div className="pause__shards" aria-hidden="true">
              <i /><i /><i />
            </div>

            {/* and the figure over it, once there are frames to play */}
            <FallingFigure active={open} />

            <nav className="pause__nav" aria-label="Site">
            <ul className="pause__list" role="menu" ref={listRef}>
              {ITEMS.map((item, i) => {
                const here = item.to !== null && item.to === route;
                return (
                  <li
                    className="pause__row"
                    role="none"
                    key={item.label}
                    style={
                      {
                        /* unitless: the row multiplies both by `--item`, so
                           these are fractions of the type and not of the
                           13px the row happens to inherit */
                        '--px': `${PLACEMENT[i]?.x ?? 0}`,
                        '--py': `${PLACEMENT[i]?.y ?? 0}`,
                        '--pr': `${PLACEMENT[i]?.r ?? 0}deg`,
                        '--pk': `${PLACEMENT[i]?.k ?? 0}deg`,
                        '--pz': PLACEMENT[i]?.z ?? 1,
                      } as React.CSSProperties
                    }
                  >
                    <a
                      className="pause__item"
                      id={`pause-item-${i}`}
                      role="menuitem"
                      tabIndex={-1}
                      href={item.to ?? CERTIFICATE_SITE_URL}
                      aria-current={here ? 'page' : undefined}
                      data-on={i === index || undefined}
                      onMouseEnter={() => {
                        // only when it actually changes, and outside the updater
                        if (index !== i) sfx.play('nav');
                        setIndex(i);
                      }}
                      onFocus={() => setIndex(i)}
                      onClick={(e) => {
                        if (browserOwnsClick(e)) return;
                        e.preventDefault();
                        choose(item);
                      }}
                    >
                      <span className="pause__wedge" aria-hidden="true" />
                      <span className="pause__label" data-word={item.label}>
                        {item.label}
                      </span>
                      {/* The same word again, dark, clipped to the blade.

                          This is the reference's trick: it draws the text
                          twice and masks the second copy to the selector, so
                          a word is light where the blade misses it and dark
                          where it crosses. A real triangle does not cover a
                          whole word — that is the point of it — so without
                          this the uncovered half would be dark on dark. */}
                      <span className="pause__cut" aria-hidden="true">{item.label}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
            </nav>

            <div className="pause__strip">
              <p className="pause__note">{current.note}</p>
              <p className="pause__kind">
                <span>{current.to === null ? 'Separate page' : 'Section'}</span>
                <i className="pause__rule" aria-hidden="true" />
              </p>
            </div>

            {/* One row, not two islands. The toggle is a command like the
                others and reads as one; parked on its own it just hovered
                in the middle of the frame with nothing to belong to. */}
            <div className="pause__bar">
              <div className="pause__extras">
                <SoundToggle where="nav" />
              </div>

              {/* `⎵` is the space bar as the reference draws it — the key,
                  not the word for it. Enter and Escape still work; they are
                  simply not the two this advertises. */}
              <div className="pause__hints">
                <span><kbd className="pause__space"><i>Space</i></kbd> Confirm</span>
                <span><kbd>C</kbd> Close</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
