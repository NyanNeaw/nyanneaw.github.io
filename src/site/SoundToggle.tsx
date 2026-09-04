/* ---------------------------------------------------------------------
   The sound toggle.

   It does two jobs and the second one is the reason it exists in the intro
   as well as the nav.

   The obvious job is consent: the site makes noise, so there has to be an
   obvious way to stop it — in the intro, where the noise is, and in the nav
   afterwards.

   The load-bearing job is that pressing it is a USER GESTURE, and a user
   gesture is the only thing that will open an AudioContext. Sound being on
   by default does not change that: the page still loads silent, and without
   a control inside the intro there is no moment at which a first-time
   reader could act on it — the letters have landed and the T has struck
   long before the nav exists.

   THREE STATES, NOT TWO, and the third one is the whole point.

   `muted`   the reader said no
   `on`      sound is on and the context is actually running
   `blocked` sound is on and NOTHING IS COMING OUT, because the browser has
             not seen a gesture yet — every refresh starts here

   The first version had two states and reported the preference, so after a
   refresh it sat there saying "Sound" over a silent page. That is not a
   near-miss, it is the control telling the reader something false about the
   thing it controls. `blocked` says what is true and names the fix, and
   pressing it IS the fix.

   It holds no state of its own — it re-reads the module on every change —
   so the label cannot drift from what is actually audible.
   --------------------------------------------------------------------- */

import { useEffect, useState } from 'react';
import { sfx } from '../motion/audio';

type State = 'muted' | 'blocked' | 'on';

const read = (): State => (!sfx.enabled ? 'muted' : sfx.ready ? 'on' : 'blocked');

const LABEL: Record<State, string> = {
  muted: 'Muted',
  blocked: 'Press for sound',
  on: 'Sound',
};

const TITLE: Record<State, string> = {
  muted: 'Turn sound on',
  blocked: 'Your browser is holding sound until you interact — press to start it',
  on: 'Turn sound off',
};

type Props = {
  /** `intro` sits in the corner of the title sequence, `nav` in the bar */
  where?: 'intro' | 'nav';
};

export function SoundToggle({ where = 'nav' }: Props) {
  const [state, setState] = useState<State>(read);

  useEffect(() => sfx.subscribe(() => setState(read())), []);

  /* A blocked toggle is already on, so pressing it must not turn it off —
     it has to be the gesture that starts the thing it claims to control.
     Toggling from here would mute a reader who was asking for the opposite. */
  const press = () => {
    if (state === 'blocked') void sfx.unlock();
    else void sfx.set(state !== 'on');
  };

  return (
    <button
      type="button"
      className={`snd snd--${where} label`}
      data-state={state}
      aria-pressed={sfx.enabled}
      onClick={press}
      title={TITLE[state]}
    >
      <span className="snd__bars" aria-hidden="true">
        <i /><i /><i />
      </span>
      <span className="snd__word">{LABEL[state]}</span>
    </button>
  );
}
