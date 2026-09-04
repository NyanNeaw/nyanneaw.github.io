/* ---------------------------------------------------------------------
   The site under the intro.

   Mounted and laid out from the first frame, behind the intro, so the exit
   opens onto a page that has been there all along.

   THREE NESTED ELEMENTS, and the order is load-bearing:

     .site        the intro's exit animates this, and only this
     .site__cam   the camera. FX shakes this and nothing else.
     .site__field the page. Fields listen here; the paint group starts here.

   They are separate because they have separate owners. Collapsing the
   camera into either of its neighbours means the exit zoom and a camera
   shake write the same matrix, and the first shake after an interrupted
   exit inherits half a zoom.

   The FX stage is a sibling of the camera, not a child: a flash that shakes
   is not a flash, it is a shaking light.
   --------------------------------------------------------------------- */

import { useCallback, useRef, type Ref } from 'react';
import { fx } from '../motion/fx';
import { useCursorField } from '../motion/useCursorField';
import { useMagnetic } from '../motion/useMagnetic';
import { useReducedMotion } from '../motion/useReducedMotion';
import { useReveal } from '../motion/useReveal';
import { useRouteTransition } from '../motion/useRouteTransition';
import { useVelocityBias } from '../motion/useVelocityBias';
import { useViewportField } from '../motion/useViewportField';
import { useRoute } from '../router';
import { SwooshEffect } from '../intro/SwooshEffect';
import { FxStage } from './FxStage';
import { PauseMenu } from './PauseMenu';
import { HomeSection } from './HomeSection';
import { AboutSection } from './AboutSection';
import { CertificatesSection } from './CertificatesSection';
import { ContactSection } from './ContactSection';

type Props = {
  ref?: Ref<HTMLDivElement>;
  /** true while the intro still owns the screen */
  hidden: boolean;
};

export function Site({ ref, hidden }: Props) {
  const camRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const meterRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const route = useRoute();

  /* The route in the address bar and the route on the screen are not the
     same thing during a transition. This is the one on the screen. */
  const shown = useRouteTransition({ route, mainRef, active: !hidden, reduced });


  // the wordmark leans toward the cursor on every route, same field as the intro
  const markRef = useRef<HTMLHeadingElement>(null);

  useCursorField({
    rootRef,
    items: () => [markRef.current],
    glowRef,
    strength: 0.8,
    active: !hidden,
    reduced,
  });

  /* Every pill on the page, whatever route drew it. One field rather than
     one per section: the cursor does not know where a section ends, and
     neither should the thing that answers it. Re-collected on navigation,
     which is the only moment the set of pills changes. */
  useMagnetic({
    rootRef,
    selector: '[data-magnetic]',
    active: !hidden,
    reduced,
    epoch: shown,
  });

  /* Blocks arrive as they cross into view. Nothing arrives while the intro
     is still on top, so the homepage comes up as the doors open rather
     than having already happened behind them. */
  useReveal({ rootRef: mainRef, active: !hidden, reduced, epoch: shown });

  /* Parallax on the media, the hairline meter under the nav, and how fast
     the page is travelling — which the FX controller spends on separation. */
  const onSpeed = useCallback((v: number) => fx.setBias('scroll', v), []);

  useViewportField({
    rootRef,
    meterRef,
    onSpeed,
    active: !hidden,
    reduced,
    epoch: shown,
  });

  /* and how fast the hand is travelling, which it spends the same way */
  useVelocityBias({ rootRef, active: !hidden, reduced });

  return (
    <div className="site" ref={ref} inert={hidden || undefined}>
      <div className="site__cam" ref={camRef}>
        {/* `is-live` is what arms the arrival rest state: content is only
            ever hidden on a page where the script that reveals it is running */}
        <div className="site__field is-live" ref={rootRef}>
          <div className="site__glow" ref={glowRef} aria-hidden="true" />

          <PauseMenu meterRef={meterRef} />

          <main className="site__main" id="main" ref={mainRef}>
            {shown === '/' && <HomeSection markRef={markRef} />}
            {shown === '/about' && <AboutSection />}
            {shown === '/certificates' && <CertificatesSection />}
            {shown === '/contact' && <ContactSection />}
          </main>

          <footer className="site__foot">
            <span className="label label--dim">Portfolio 2026</span>
            <a className="label site__footLink" data-magnetic href="mailto:lpk38127@loeipit.ac.th">
              lpk38127@loeipit.ac.th
            </a>
          </footer>

          {/* one pass when the site arrives, and then nothing */}
          {!hidden && !reduced && <SwooshEffect active mode="once" delay={0.5} />}
        </div>
      </div>

      <FxStage camRef={camRef} contentRef={rootRef} />
    </div>
  );
}
