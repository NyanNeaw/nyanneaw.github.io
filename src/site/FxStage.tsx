/* ---------------------------------------------------------------------
   The FX stage — the layers, and only the layers.

   What lives here is what is honestly ADDED to a frame:

     grain     ambient    filmic texture, stepped, ~10fps
     vignette  ambient    static; the edge of the thing you are looking through
     scan      burst      what a frame looks like on a failing display
     flash     burst      light

   What does NOT live here any more is anything claiming to distort the
   page. Separation and tearing happen to the composition itself, through
   filter graphs applied to the camera and the content — see `filters.ts`.
   There used to be five opaque rectangles in this file called `.fx__slice`
   that were laid over the page and slid sideways; they were a picture of a
   tear, and a picture of a tear is not a tear.

   The burst layers are `display: none` at rest, not merely transparent. A
   transparent layer is still a layer the compositor carries every frame;
   these leave the paint tree entirely between events, which is why the
   resting page measures the same with this component mounted as without it.

   Every layer is `aria-hidden` and pointer-transparent. None of them ever
   sits between the reader and a control — enforced in the stylesheet with
   `pointer-events: none` on the root, not on each child, so there is no way
   to add a fifth layer that forgets.
   --------------------------------------------------------------------- */

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { fx } from '../motion/fx';
import { useReducedMotion } from '../motion/useReducedMotion';

type Props = {
  /** what shakes, and what the channel split is applied to */
  camRef: RefObject<HTMLElement | null>;
  /** what tears — nested inside the camera, so the two filters compose */
  contentRef: RefObject<HTMLElement | null>;
};

export function FxStage({ camRef, contentRef }: Props) {
  const flashRef = useRef<HTMLDivElement>(null);
  const scanRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const cam = camRef.current;
    const content = contentRef.current;
    if (!cam || !content) return;

    return fx.mount({
      cam,
      content,
      flash: flashRef.current!,
      scan: scanRef.current!,
    });
  }, [camRef, contentRef]);

  /* The controller is told, rather than asking. A reader who turns reduced
     motion on mid-session is the one case where an effect can be running
     that is no longer allowed to run, so the flag change also resets. */
  useEffect(() => {
    fx.reduced = reduced;
    if (reduced) fx.reset();
  }, [reduced]);

  return (
    <div className="fx" aria-hidden="true">
      <div className="fx__grain" />
      <div className="fx__vignette" />

      <div className="fx__scan" ref={scanRef} />

      <div className="fx__flash" ref={flashRef} />
    </div>
  );
}
