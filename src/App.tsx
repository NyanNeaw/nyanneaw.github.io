/* ---------------------------------------------------------------------
   App — two layers, one of which leaves.

   The site is mounted and laid out from the first frame; the intro sits
   over it. That is what makes the exit feel instant: the doors open onto a
   page that has been there the whole time, not onto a mount.

   The intro is gated on the route the browser ARRIVED at, captured once
   and never recomputed. Two things fall out of that, both intended:

     landing on /about or /contact never plays it, because the intro is a
     front door and those are not the front;

     and coming back to / from another section does not replay it either,
     because a client-side navigation does not remount the app. Only a real
     load of / does, which is exactly "once, until you refresh".
   --------------------------------------------------------------------- */

import { useCallback, useEffect, useRef, useState } from 'react';
import { IntroExperience } from './intro/IntroExperience';
import { StartGate } from './intro/StartGate';
import { Site } from './site/Site';
import { isReturnVisit, readRoute } from './router';

export default function App() {
  /* Captured on mount, deliberately not reactive.

     The sequence is a front door, so it plays for someone arriving at the
     front — and not for someone walking back in from the gallery, which is
     a real page load only because that half of the site ships its own
     bundle. A refresh still replays it: that is a request, not a return. */
  const [landedHome] = useState(() => readRoute() === '/' && !isReturnVisit());

  /* Three states, not two, and they nest.

     `started` is the front door: on the home route the sequence does not
     exist until the reader presses. Landing anywhere else skips it, because
     a gate in front of a page that has no intro behind it is a toll booth.

     `entered` is the far side of the sequence, as before. */
  const [started, setStarted] = useState(!landedHome);
  const [entered, setEntered] = useState(!landedHome);
  const homeRef = useRef<HTMLDivElement>(null);

  // while the intro owns the viewport nothing underneath may scroll
  useEffect(() => {
    document.body.dataset.intro = entered ? 'done' : 'running';
    return () => {
      delete document.body.dataset.intro;
    };
  }, [entered]);

  const handleEnter = useCallback(() => setEntered(true), []);
  const handleStart = useCallback(() => setStarted(true), []);

  return (
    <>
      <Site ref={homeRef} hidden={!entered} />
      {/* The sequence is not mounted until the door opens, so nothing is
          running behind it and the reader never joins it late. */}
      {started && !entered && <IntroExperience homeRef={homeRef} onEnter={handleEnter} />}
      {!started && <StartGate onStart={handleStart} />}
    </>
  );
}
