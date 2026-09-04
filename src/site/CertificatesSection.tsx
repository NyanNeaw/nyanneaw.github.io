/* ---------------------------------------------------------------------
   Certificates.

   An uneven gallery and a detail viewer. The grid is
   deliberately not three equal cards: cells take their span from the
   record's own aspect, so a portrait scan sits tall next to a landscape
   one and the wall reads as a wall rather than as a table.

   The viewer is a real dialog: Escape closes it, the backdrop closes it,
   focus goes into it on open and back to the tile that opened it on close.

   The wall is the most interactive surface on the site, and deliberately:
   tiles lean toward the cursor and slide their scan the other way, a cue
   trails the pointer saying what will open, and the whole grid sits under
   a perspective so a tile at the edge turns away from the middle. All of
   it is decoration — every tile is a button that reads correctly with the
   cursor field, the cue and the parallax all switched off.
   --------------------------------------------------------------------- */

import { useEffect, useRef, useState } from 'react';
import { fx } from '../motion/fx';
import { Cut } from './Cut';
import { useHoverField } from '../motion/useHoverField';
import { useReducedMotion } from '../motion/useReducedMotion';
import { CursorCue } from './CursorCue';
import { CERTIFICATES, type Certificate } from './certificates';

export function CertificatesSection() {
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();

  /* Delegated, so pressing a filter and replacing every tile under it
     costs nothing: there is one listener on the section, not one per card. */
  useHoverField({
    rootRef,
    selector: '.card',
    mediaSelector: '.card__img',
    reduced,
  });

  /* --- opening and closing, the way the gallery's `Detail` does it -------

     Over there the panel is built once and hidden with an attribute, and
     closing removes an `is-open` class, waits out whatever `--dur` actually
     says, and only then hides it — so the exit transition has somewhere to
     happen. A React component that renders `{open && <panel/>}` has no exit
     at all: the node is gone on the same frame the state changes.

     So the state is split. `shownCert` is what the panel is DRAWING and
     survives the close; `lifted` is the `is-open` class and flips a frame
     after mount (in) and immediately on close (out). The unmount waits for
     the duration the stylesheet declares — read off the element rather than
     hardcoded, because `prefers-reduced-motion` sets it to 1ms and the wait
     has to collapse with it. */
  const [shownCert, setShownCert] = useState<Certificate | null>(null);
  const [lifted, setLifted] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const openCert = (c: Certificate) => {
    window.clearTimeout(timer.current);
    setShownCert(c);
    setLifted(false);
  };

  const close = () => {
    if (!shownCert) return;
    window.clearTimeout(timer.current);
    setLifted(false);
    /* closing is a smaller event than opening: one short glitch, and no
       second impact — a modal that hits as hard on the way out as it did on
       the way in makes closing feel like a mistake you are paying for */
    fx.glitch(0.45);

    const wait = panelRef.current
      ? parseFloat(getComputedStyle(panelRef.current).getPropertyValue('--v-dur')) || 620
      : 0;
    timer.current = window.setTimeout(() => {
      setShownCert(null);
      returnTo.current?.focus();
    }, wait);
  };

  /* the class goes on a frame after the node lands, so the browser has a
     first paint to transition away from */
  useEffect(() => {
    if (!shownCert) return;
    const id = requestAnimationFrame(() => setLifted(true));
    return () => cancelAnimationFrame(id);
  }, [shownCert]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  /* Escape, the scroll lock and the focus move last for as long as the
     panel EXISTS, not for as long as it is lifted — otherwise the page
     behind starts scrolling again halfway through the fade out. */
  useEffect(() => {
    if (!shownCert) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownCert]);

  /* how far through the stack the reader is — the same conic-gradient ring
     the gallery draws, fed by the same sum */
  useEffect(() => {
    const panel = panelRef.current;
    const ring = ringRef.current;
    if (!shownCert || !panel || !ring) return;
    const onScroll = () => {
      const travel = panel.scrollHeight - panel.clientHeight;
      ring.style.setProperty(
        '--read',
        travel > 0 ? (panel.scrollTop / travel).toFixed(3) : '0',
      );
    };
    onScroll();
    panel.addEventListener('scroll', onScroll, { passive: true });
    return () => panel.removeEventListener('scroll', onScroll);
  }, [shownCert]);

  return (
    <section className="certs" aria-labelledby="certs-title" ref={rootRef}>
      <Cut className="sec__title" id="certs-title" text="Certificates" />

      <ul className="certs__grid">
        {CERTIFICATES.map((c) => (
          <li className="certs__cell" key={c.id} data-reveal>
            <button
              type="button"
              className="card"
              data-parallax
              data-cue="View"
              data-cue-meta={c.category}
              onClick={(e) => {
                returnTo.current = e.currentTarget;
                /* Selecting a piece is the loudest thing on this page, so
                   it gets the loudest treatment the vocabulary has — but
                   at 0.7, not 1: a full camera shake every time a reader
                   opens a certificate stops being an event by the third
                   one. */
                fx.impact(0.7);
                openCert(c);
              }}
            >
              <span className="card__frame">
                <img className="card__img" src={c.image} alt="" loading="lazy" />
              </span>
              <span className="card__meta">
                <span className="card__title">{c.title}</span>
                <span className="card__sub label label--dim">
                  {c.issuer} / {c.year}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {/* one card for the whole wall, carried behind the pointer */}
      <CursorCue rootRef={rootRef} selector=".card" reduced={reduced} />

      {shownCert && (
        <div className={`viewer${lifted ? ' is-open' : ''}`}>
          <div className="viewer__scrim" onClick={close} />

          <div
            className="viewer__panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="viewer-title"
            tabIndex={-1}
            ref={panelRef}
          >
            {/* THE RECORD, and it stays put while the stack scrolls past it
                — `position: sticky` inside the panel that is doing the
                scrolling, exactly as `.detail__side` does. */}
            <div className="viewer__side">
              <h2 className="viewer__title" id="viewer-title">
                {shownCert.title}
              </h2>

              <p className="viewer__note">{shownCert.note}</p>

              <div className="viewer__meta">
                {/* Absent rather than disabled when there is nothing to link
                    to: three of three have no verification page, and a dead
                    control is worse than no control. */}
                {shownCert.verify && (
                  <a
                    className="viewer__open"
                    href={shownCert.verify}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Verify ${shownCert.title} with the issuer`}
                  />
                )}
                <span className="viewer__pill">{shownCert.issuer}</span>
                <span className="viewer__pill">{shownCert.category}</span>
                <span className="viewer__pill viewer__pill--year">{shownCert.year}</span>
              </div>

              <div className="viewer__foot">
                <span className="viewer__ring" ref={ringRef} aria-hidden="true" />
              </div>
            </div>

            <div className="viewer__plates">
              <figure className="viewer__shot">
                <img src={shownCert.image} alt={shownCert.title} decoding="async" />
              </figure>
              {shownCert.gallery?.map((src) => (
                /* the certificate is named by the title above; these are
                   further views of the same record, not separate subjects,
                   so an empty alt is honest rather than invented caption */
                <figure className="viewer__shot" key={src}>
                  <img src={src} alt="" loading="lazy" decoding="async" />
                </figure>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="viewer__close"
            onClick={close}
            aria-label="Close"
          />
        </div>
      )}
    </section>
  );
}
