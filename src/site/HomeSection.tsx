/* ---------------------------------------------------------------------
   Home.

   Asymmetric split: type on the left, the photograph on the right, at
   1.15fr to 0.85fr so neither column is the obvious one. Three text
   elements and two buttons, and the buttons carry the same labels as the
   nav items they lead to, because two words for one destination is two
   things for a reader to reconcile.
   --------------------------------------------------------------------- */

import { useEffect, useRef, type RefObject } from 'react';
import gsap from 'gsap';
import { CERTIFICATE_SITE_URL } from '../config';
import { browserOwnsClick, depart } from '../motion/depart';
import { navigate } from '../router';
import { useCursorField } from '../motion/useCursorField';
import { useReducedMotion } from '../motion/useReducedMotion';

type Props = { markRef: RefObject<HTMLHeadingElement | null> };

export function HomeSection({ markRef }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  /* The photograph answers the pointer on its own field, scoped to its own
     frame — a portrait that tilts to face you is the whole idea of a live
     photo, and it is the same damped machinery the wordmark uses. */
  useCursorField({
    rootRef: frameRef,
    items: () => [photoRef.current],
    strength: 1,
    active: true,
    reduced,
  });

  /* And it is never quite still. Motivation, since motion needs one: a live
     photo that stops moving is a photograph. Slow enough to read as breath
     rather than as an animation. */
  useEffect(() => {
    // captured, not read through the ref in the cleanup: by the time cleanup
    // runs the ref may already point at something else, or nothing
    const photo = photoRef.current;
    if (reduced || !photo) return;
    const tw = gsap.to(photo, {
      '--drift': 1,
      duration: 9,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    });
    return () => {
      tw.kill();
      gsap.set(photo, { '--drift': 0 });
    };
  }, [reduced]);

  return (
    <section className="home" aria-labelledby="home-title">
      <div className="home__type">
        <h1 className="home__title" id="home-title" ref={markRef} data-reveal>
          Akkarawat
        </h1>

        {/* THE COPY NAMES TAB, SO IT ALSO NAMES THE OTHER WAY IN.

            A phone has no Tab key. "Press Tab" as the only instruction on a
            page whose only other content is a video would be a dead end for
            every touch device, so the Menu button gets named in the same
            breath — it is the same menu, and it is the one that exists on
            everything. The buttons below stay for the same reason. */}
        <p className="home__tag" data-reveal>
          There&rsquo;s nothing here. Genuinely &mdash; it&rsquo;s a name and a
          hole in the page.
        </p>
        <p className="home__tag" data-reveal>
          <span className="home__onkeys">
            Press <kbd className="home__key">Tab</kbd>, or poke{' '}
          </span>
          <span className="home__ontouch">Poke </span>
          <b>Menu</b> up in the corner, and go look at the stuff that actually
          exists.
        </p>

        <div className="home__cta" data-reveal>
          <a
            className="btn btn--primary label"
            data-magnetic
            href={CERTIFICATE_SITE_URL}
            onClick={(e) => {
              if (browserOwnsClick(e)) return;
              e.preventDefault();
              depart(CERTIFICATE_SITE_URL, reduced);
            }}
          >
            Projects
            <span className="btn__arrow" aria-hidden="true" />
          </a>
          <a
            className="btn label"
            data-magnetic
            href="/contact"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              navigate('/contact');
            }}
          >
            Contact
          </a>
        </div>
      </div>

      <div className="home__frame" ref={frameRef} data-reveal>
        <div className="home__photo" ref={photoRef} data-parallax>
          {/* THE CURTAIN.

              A black frame with the shot torn open inside it, looping — the
              page being pulled apart from behind rather than a photograph
              sitting in a box. The black is not a background the video
              happens to have; it is the thing being ripped, and it is why
              this is `object-fit: cover` on a source with black margins
              rather than a portrait cropped to the frame.

              It is opaque, and that was worth checking rather than assuming:
              every frame of the render measures a mean alpha of 255 except
              the last, which is empty and is dropped. An opaque encode is a
              third of a megabyte where an alpha one would have been several,
              and would have cost Safari the alpha anyway.

              `muted` and `playsInline` are not decoration — without both,
              `autoPlay` is refused, on mobile silently. */}
          <video
            className="home__clip"
            width={768}
            height={1080}
            autoPlay={!reduced}
            muted
            loop
            playsInline
            preload="auto"
            poster="/media/hello-still.jpg"
            aria-label="Akkarawat pulling the page open"
          >
            <source src="/media/hello.webm" type="video/webm" />
            <source src="/media/hello.mp4" type="video/mp4" />
          </video>
        </div>
        <span className="tick tick--tl" aria-hidden="true" />
        <span className="tick tick--br" aria-hidden="true" />
      </div>
    </section>
  );
}
