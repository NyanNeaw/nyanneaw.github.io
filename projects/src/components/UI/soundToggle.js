import { h } from '../../core/dom.js';
import { sfx } from '../../../../src/motion/audio';

/* ---------------------------------------------------------------------
   The sound toggle, on the gallery side.

   The same control as `src/site/SoundToggle.tsx`, in vanilla, wearing the
   same class names so `site.css`'s `.snd` rules dress it and the two cannot
   drift apart visually. What is NOT duplicated is the thing underneath:
   both call the same `audio.ts`, so the preference, the buffers and the
   AudioContext are one, and turning sound off here turns it off there.

   THREE STATES, NOT TWO, and the third is the whole point.

     muted     the reader said no
     on        sound is on and the context is actually running
     blocked   sound is on and NOTHING IS COMING OUT, because the browser
               has not seen a gesture yet — every refresh starts here

   Reporting the preference instead of the truth would mean sitting there
   saying "Sound" over a silent page after every refresh. `blocked` says
   what is true and names the fix, and pressing it IS the fix.

   It holds no state of its own. `sfx.subscribe` fires on every change —
   including ones this control did not cause, like the browser suspending
   the context when the tab goes to the background — and the label is
   recomputed from the module each time, so it cannot drift from what is
   actually audible.
   --------------------------------------------------------------------- */

const LABEL = {
  muted: 'Muted',
  blocked: 'Press for sound',
  on: 'Sound',
};

const TITLE = {
  muted: 'Turn sound on',
  blocked: 'Your browser is holding sound until you interact — press to start it',
  on: 'Turn sound off',
};

const read = () => (!sfx.enabled ? 'muted' : sfx.ready ? 'on' : 'blocked');

/** @returns {HTMLElement} the button, already subscribed */
export function soundToggle() {
  const word = h('span.snd__word');

  const el = h(
    'button.snd.snd--nav.label',
    {
      type: 'button',
      onClick: () => {
        /* A blocked toggle is already ON, so pressing it must not turn it
           off — it has to be the gesture that starts the thing it claims to
           control. Toggling from here would mute a reader asking for the
           opposite. */
        if (read() === 'blocked') void sfx.unlock();
        else void sfx.set(read() !== 'on');
      },
    },
    h('span.snd__bars', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    word,
  );

  const paint = () => {
    const state = read();
    el.dataset.state = state;
    el.setAttribute('aria-pressed', String(sfx.enabled));
    el.title = TITLE[state];
    word.textContent = LABEL[state];
  };

  paint();
  sfx.subscribe(paint);
  return el;
}
