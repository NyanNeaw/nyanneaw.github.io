/* ---------------------------------------------------------------------
   The front door.

   A black screen that waits. Nothing loads visibly, nothing moves, and the
   sequence behind it does not exist yet — `IntroExperience` is not mounted
   until this is pressed, so there is no timeline running behind the door
   and no chance of arriving to a sequence already half over.

   WHY IT EARNS ITS FRICTION

   Browsers will not let a page make a sound until the reader has interacted
   with it. Every refresh therefore started the title sequence silent, and no
   amount of care inside the audio module could change that — the letters had
   landed and the T had struck before there was any moment at which the
   reader could have said yes.

   A press is that moment. It is the gesture that opens the audio context,
   and it happens BEFORE the first letter moves rather than somewhere in the
   middle, so the sequence plays complete instead of joining late.

   NOTHING ON IT

   Black, and that is all. There was a line of micro type here at first, on
   the reasoning that a blank rectangle is hard to tell apart from a page
   that failed to load — that was overruled, and it is a fair call: the
   whole point of a threshold is that it is empty.

   The name survives as `aria-label`. That is not a hedge against the
   decision, it is the same decision applied to a reader who cannot see the
   screen: sighted visitors get a black rectangle, and a screen reader gets
   told there is a button and what it does. A full-screen click target with
   no name at all would announce as nothing and be unusable.
   --------------------------------------------------------------------- */

import { useEffect, useRef } from 'react';
import { sfx } from '../motion/audio';

export function StartGate({ onStart }: { onStart: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);

  // so a keyboard reader can press Space or Enter without hunting for it
  useEffect(() => {
    ref.current?.focus();
  }, []);

  const begin = () => {
    /* Not awaited. Priming already happened at load, so this is a `resume()`
       that returns in a frame or two — and the first cue is more than a
       second away. Making the door wait on the audio stack would be trading
       a guaranteed delay for a hypothetical one. */
    void sfx.unlock();
    onStart();
  };

  return (
    <button
      type="button"
      className="gate"
      ref={ref}
      onClick={begin}
      aria-label="Press anywhere to begin"
    />
  );
}
