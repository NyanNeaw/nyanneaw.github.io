/* ---------------------------------------------------------------------
   The desk — a real object on the About page.

   Loads a 234KB model, hands it to a small WebGL2 stage, and gets out of
   the way. Three things this component is careful about:

   IT DISAPPEARS RATHER THAN BREAKS. No WebGL2, a failed fetch, a model this
   reader cannot parse — any of those and the whole band renders nothing at
   all. Not an empty frame, not a broken-image box, and not a credit for a
   model nobody can see. About is a page about a person; it does not need a
   toy to make sense.

   IT ONLY RUNS WHILE IT IS ON SCREEN. An IntersectionObserver drives
   `setActive`, and the renderer's loop stops on the frame she leaves the
   viewport. Scrolled past, she is not a paused animation — she is not
   running.

   THE CREDIT IS PART OF THE COMPONENT, not part of the page. The model is
   CC-BY: the licence requires the author to be credited wherever it is
   shared, so the credit lives in the same file as the thing it credits and
   cannot be lost in a later edit to the section around it.
   --------------------------------------------------------------------- */

import { useEffect, useRef, useState } from 'react';
import { loadModel } from '../motion/gltf';
import { createPlushie, type Plushie as Stage } from '../motion/plushie';
import { sfx } from '../motion/audio';
import { useReducedMotion } from '../motion/useReducedMotion';

const MODEL_URL = '/models/miku-plushie.glb';

/** how much of her has to be on screen before the loop is worth running */
const SEEN = 0.05;

export function Plushie() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return;

    const abort = new AbortController();
    let stage: Stage | null = null;
    let observer: IntersectionObserver | null = null;

    loadModel(MODEL_URL, abort.signal)
      .then((model) => {
        if (abort.signal.aborted) return;
        stage = createPlushie(canvas, model);
        stageRef.current = stage;
        stage.setReduced(reduced);

        observer = new IntersectionObserver(
          ([entry]) => stage?.setActive(entry.isIntersecting),
          { threshold: SEEN },
        );
        observer.observe(root);
        setReady(true);
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        // a missing toy is not a broken page; say so once and stand down
        console.warn('[plushie]', error);
        setFailed(true);
      });

    return () => {
      abort.abort();
      observer?.disconnect();
      stage?.destroy();
      stageRef.current = null;
    };
    // `reduced` is pushed separately below; re-running this would refetch
    // the model and take a second WebGL context to do it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stageRef.current?.setReduced(reduced);
  }, [reduced]);

  /* --- the knife ------------------------------------------------------- */

  /* Picked up by pointer or by keyboard, and landed on her by overlapping
     her canvas. There is no drop target and no hit-testing beyond a rect
     intersection, because there is nothing else on this page it could
     plausibly be dropped on. */
  const knifeRef = useRef<HTMLButtonElement>(null);

  const stab = () => {
    stageRef.current?.poke();
    speak();
    const knife = knifeRef.current;
    if (!knife) return;
    /* re-triggerable: removing the class and forcing a reflow before adding
       it back is what makes a second stab animate at all, rather than the
       browser deciding nothing changed */
    knife.classList.remove('is-struck');
    void knife.offsetWidth;
    knife.classList.add('is-struck');
  };

  const grabKnife = (down: React.PointerEvent<HTMLButtonElement>) => {
    const knife = knifeRef.current;
    const canvas = canvasRef.current;
    if (!knife || !canvas || down.button !== 0) return;

    /* A POINTER DRAG THAT DOES NOT SELECT THE PAGE.

       Without this, pressing and moving starts a text selection and drops
       the knife having highlighted every paragraph it travelled over —
       which it did, the first time this was tested. `preventDefault` on
       pointerdown stops the selection before it begins; the button is
       focused by hand because that is the other thing the default would
       have done. */
    down.preventDefault();
    knife.focus({ preventScroll: true });

    const home = knife.getBoundingClientRect();
    const grabX = down.clientX;
    const grabY = down.clientY;
    knife.setPointerCapture(down.pointerId);
    knife.classList.add('is-held');

    const move = (e: PointerEvent) => {
      knife.style.setProperty('--kx', `${e.clientX - grabX}px`);
      knife.style.setProperty('--ky', `${e.clientY - grabY}px`);
    };

    const up = (e: PointerEvent) => {
      knife.releasePointerCapture(e.pointerId);
      knife.removeEventListener('pointermove', move);
      knife.removeEventListener('pointerup', up);
      knife.removeEventListener('pointercancel', up);
      knife.classList.remove('is-held');
      knife.style.removeProperty('--kx');
      knife.style.removeProperty('--ky');

      /* did it land on her? the knife's own rect has been reset by the two
         lines above, so this asks where the POINTER finished instead */
      const hit = canvas.getBoundingClientRect();
      const onTarget =
        e.clientX >= hit.left && e.clientX <= hit.right &&
        e.clientY >= hit.top && e.clientY <= hit.bottom;
      void home;
      if (onTarget) stab();
    };

    knife.addEventListener('pointermove', move);
    knife.addEventListener('pointerup', up);
    knife.addEventListener('pointercancel', up);
  };

  /* SHE SAYS SOMETHING WHEN POKED.

     `pointerdown` and not `click`: the poke already registers on pointer
     down — the squash starts there — and waiting for the click would put
     the sound a whole press behind the thing it is reacting to.

     The file is not part of the opening load, so the first poke asks for it
     and plays what it can. `want` resolves immediately once it is in memory,
     which means every poke after the first is instant. */
  const speak = () => {
    void sfx.want('miku-dayo').then(() => sfx.play('miku-dayo'));
  };

  if (failed) return null;

  return (
    <div className="desk" ref={rootRef} data-ready={ready || undefined} data-reveal>
      <div className="desk__stage">
        <canvas
          className="desk__canvas"
          ref={canvasRef}
          tabIndex={0}
          role="img"
          onPointerDown={speak}
          /* the keyboard path to the same poke, so she is not silent for
             anyone who reaches her with Enter rather than a pointer */
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') speak();
          }}
          aria-label="A Hatsune Miku plushie, turning slowly. Drag or use the arrow keys to spin her; press Enter to squash her."
        />
      </div>

      <div className="desk__note">
        <h2 className="desk__title">On the desk</h2>
        <p className="desk__body">
          A Hatsune Miku plushie, turning slowly. She lives here now, also in
          ur wifi, beccareful&hellip; GRRRR.
        </p>
        <p className="desk__body">
          Drag her around to spin her. Give her a poke. Grab this knife and
          stab her if you feel like causing problems.
        </p>

        {/* THE KNIFE.

            It is a real control, not a picture of one: a button you can pick
            up with a pointer or with the keyboard. Dropping it on her calls
            the renderer's `poke()` — the same squash a press gives her — and
            she says her line either way, so a stab and a poke are the same
            event as far as she is concerned. She is fine.

            `draggable` is deliberately NOT used. HTML drag-and-drop paints
            its own ghost, cannot be driven from a keyboard, and does nothing
            at all on touch; pointer events do all three. */}
        <button
          type="button"
          className="desk__knife"
          ref={knifeRef}
          aria-label="A knife. Drag it onto the plushie, or press Enter."
          onPointerDown={grabKnife}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              stab();
            }
          }}
        >
          <span aria-hidden="true">&#x1F52A;</span>
        </button>
        <p className="desk__credit label label--dim">
          <a href="https://skfb.ly/pxRGB" rel="noopener noreferrer">Hatsune Miku Plushie</a>
          {' by '}
          <a href="https://sketchfab.com/revsworks" rel="noopener noreferrer">revsworks</a>
          {', licensed '}
          <a href="http://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a>
          .
        </p>
      </div>
    </div>
  );
}
