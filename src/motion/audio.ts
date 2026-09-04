/* ---------------------------------------------------------------------
   Audio.

   Nine short files, fired by the sequence that was already calling for them.
   The cues and their call sites have been in place since the first build;
   this is what finally answers them.

   WHY WEB AUDIO AND NOT `new Audio()`

   The old version kept one `HTMLAudioElement` per cue and rewound it with
   `currentTime = 0`. That is fine for a sound that happens once. The letters
   land EIGHT times, 240ms apart, and each of those samples rings for about
   470ms — so every impact cut off the one before it and the assembly
   arrived as a single stutter instead of eight strikes. An element cannot
   play twice at once; a buffer source can, and you get a new one per hit.

   It also buys the two things that make repetition survivable: a real gain
   node per cue, and a few percent of random detune per voice, so eight
   strikes in a row are eight strikes rather than one strike eight times.

   THE AUTOPLAY PROBLEM, STATED HONESTLY

   The intro begins on page load, and browsers will not let a page make
   noise before the reader has interacted with it. There is no trick here
   and this module does not attempt one: on a cold load with no prior
   gesture, the letter flights and impacts are silent no matter what this
   file does.

   Sound is ON by default, so what that policy really buys the reader is a
   moment of quiet before anything can happen:

     - the page loads silent, whatever the setting says, because no gesture
       has happened yet
     - the first click, key or scroll opens the context, and from that
       point the sequence sounds
     - turning it off is remembered, so somebody who says no is only asked
       once

   Sound belongs to the title sequence and stops there. Pressing Enter is
   silent on purpose: the reader is leaving the intro for the site, and a
   site that keeps making noise after you have arrived is a site people
   close. The big sub boom that used to sit on the exit now lands where the
   sequence actually peaks — the frame the name snaps back together.

   The mute is in the corner of the intro and in the nav, in both states,
   because a site that makes noise owes the reader an obvious way to stop it.
   --------------------------------------------------------------------- */

export type Cue =
  | 'letter-flight'
  | 'letter-impact'
  | 'striker-recoil'
  | 'slice'
  | 'striker-hit'
  | 'reassemble'
  | 'lock'
  | 'button-assemble'
  | 'swoosh'
  | 'nav'
  | 'boom'
  | 'miku-dayo'
  | 'miku-alarm';

/**
 * Cue to file. A cue with several files alternates between them.
 *
 * Two cues are deliberately empty, and both stay wired so a sample can be
 * dropped in later without going back through the timelines:
 *
 * `swoosh` loops every 2.4 to 3.6 seconds for as long as the reader sits at
 * the Enter button, and a noise every three seconds is not atmosphere, it is
 * a dripping tap.
 *
 * `button-assemble` was the last metal sound in the sequence, landing about
 * 600ms after the name locked. The reassembly is the end of the piece — a
 * further clank while the reader is reading the finished wordmark is the
 * sequence carrying on after its own ending.
 */
const CUES: Partial<Record<Cue, readonly string[]>> = {
  'letter-flight': ['/sfx/letter-flight.mp3'],
  'letter-impact': ['/sfx/letter-impact-a.mp3', '/sfx/letter-impact-b.mp3'],
  'striker-recoil': ['/sfx/striker-recoil.mp3'],
  slice: ['/sfx/slice.mp3'],
  'striker-hit': ['/sfx/striker-hit.mp3'],
  reassemble: ['/sfx/reassemble.mp3'],
  lock: ['/sfx/lock.mp3'],
  /* The menu's own sound, taken from the reference project so the two
     behave identically under the hand. */
  nav: ['/sfx/nav.mp3'],
  boom: ['/sfx/boom.mp3'],
};

/**
 * Cues that are NOT fetched until something asks for them.
 *
 * A separate map, not a flag on the entries above, because `load()` walks
 * `CUES` and takes everything in it — so being in that object IS the
 * instruction to download on first gesture. These two belong to a plushie
 * and a portal that most visits never touch, and 164 KB for a joke nobody
 * heard is a bad trade. `want()` reads this; `prime()` does not.
 */
const LATER: Partial<Record<Cue, readonly string[]>> = {
  'miku-dayo': ['/sfx/miku-dayo.mp3'],
  'miku-alarm': ['/sfx/miku-teto-alarm.mp3'],
};

/**
 * Perceptual balance, kept here rather than baked into the files.
 *
 * Every file is peak-normalised to -1 dBFS, which makes them all equally
 * LOUD and not remotely equally heavy: a sub boom and a metal tick at the
 * same peak are nowhere near the same event. These are the numbers that
 * make the strike land and the lock stay out of the way, and they belong
 * next to the sequence, where they can be argued with.
 */
const GAIN: Record<Cue, number> = {
  'letter-flight': 0.30,
  'letter-impact': 0.52,
  'striker-recoil': 0.55,
  slice: 0.5,
  'striker-hit': 1.0,
  reassemble: 0.46,
  lock: 0.34,
  'button-assemble': 0.4,
  swoosh: 0.25,
  nav: 0.48,
  'miku-dayo': 0.85,
  /* held well under the one-shots: this one does not stop until the portal
     closes, and a loop at cue volume stops being a joke in about ten
     seconds */
  'miku-alarm': 0.32,
  boom: 1.0,
};

/** how far a voice may be detuned, either way, so repeats do not machine-gun */
const DETUNE = 0.045;

const STORE = 'akk:sound';

type Loaded = { buffers: AudioBuffer[]; next: number };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let loading: Promise<void> | null = null;
const loaded = new Map<Cue, Loaded>();

const listeners = new Set<() => void>();

/** tell every toggle to re-read; they hold no state of their own */
function notify() {
  for (const fn of listeners) fn();
}

/**
 * On unless this reader has said otherwise.
 *
 * The absence of a stored value means "never been asked", which is not the
 * same as "said no" — only an explicit `off` turns it off. A refused
 * localStorage falls back to the default rather than to silence, because a
 * private window is not a preference.
 */
function remembered(): boolean {
  try {
    return localStorage.getItem(STORE) !== 'off';
  } catch {
    return true;
  }
}

/**
 * Fetch and decode every cue, once.
 *
 * A cue that will not load is dropped rather than retried: a missing file is
 * a silent cue, and a silent cue is the state this whole module is designed
 * to be safe in.
 */
async function load(): Promise<void> {
  if (!ctx) return;
  await Promise.all(
    (Object.entries(CUES) as [Cue, readonly string[]][]).map(async ([cue, urls]) => {
      if (loaded.has(cue)) return;
      try {
        const buffers = await Promise.all(
          urls.map(async (url) => {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`${url} — ${res.status}`);
            return ctx!.decodeAudioData(await res.arrayBuffer());
          }),
        );
        loaded.set(cue, { buffers, next: 0 });
      } catch {
        /* this cue simply has no sound */
      }
    }),
  );
}

export const sfx = {
  /** on unless this reader has turned it off before */
  enabled: typeof window === 'undefined' ? false : remembered(),

  volume: 0.55,

  /**
   * True only when sound will ACTUALLY come out.
   *
   * `enabled` is a preference; this is a fact. They disagree on every cold
   * load, because the context starts suspended until the reader touches
   * something — and a control that reports the preference while the page is
   * silent is a control that lies.
   */
  get ready(): boolean {
    return this.enabled && ctx !== null && ctx.state === 'running';
  },

  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    // the braces matter: `Set.delete` returns a boolean, and a React effect
    // cleanup that returns anything but undefined is a type error
    return () => {
      listeners.delete(fn);
    };
  },

  /**
   * Turn sound on or off. Calling this from a click is what unlocks audio
   * for the rest of the session — which is the real reason the toggle
   * exists, over and above letting people say no.
   */
  async set(on: boolean) {
    this.enabled = on;
    try {
      localStorage.setItem(STORE, on ? 'on' : 'off');
    } catch {
      /* nothing to remember with; the session still works */
    }
    notify();
    if (on) await this.unlock();
    notify();
  },

  /**
   * Build the context and get the files in, WITHOUT needing a gesture.
   *
   * Only `resume()` requires one. Constructing a context is allowed at any
   * time — it simply starts suspended — and so is decoding into it. Doing
   * that work up front is the difference between the first cue after
   * someone enables sound playing instantly and it arriving a beat late
   * while nine files are still being fetched.
   */
  async prime() {
    if (!this.enabled || typeof window === 'undefined') return;
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = this.volume;
      master.connect(ctx.destination);
      /* the browser can suspend and resume this on its own — a backgrounded
         tab, a policy change — and the toggle should follow it rather than
         keep reporting whatever was true when it was last clicked */
      ctx.addEventListener('statechange', notify);
    }
    loading ??= load();
    await loading;
  },

  /** Prime, then open the context. This half is what needs the gesture. */
  async unlock() {
    await this.prime();
    if (ctx && ctx.state === 'suspended') await ctx.resume().catch(() => {});
    notify();
  },

  /**
   * Fire a cue. Never throws, never blocks, and does nothing at all when
   * sound is off, the cue has no file, or the context is not open yet — the
   * sequence must not wait on audio to advance, and silence is the
   * designed fallback rather than an error state.
   */
  play(cue: Cue) {
    if (!this.enabled || !ctx || !master || ctx.state !== 'running') return;
    const entry = loaded.get(cue);
    if (!entry || !entry.buffers.length) return;

    const buffer = entry.buffers[entry.next % entry.buffers.length];
    entry.next += 1;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * DETUNE;

    const gain = ctx.createGain();
    gain.gain.value = GAIN[cue] ?? 0.5;

    source.connect(gain).connect(master);
    source.start();
    // a finished voice is rubbish; let it go rather than pile them up
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
  },

  /**
   * Start a cue looping, and hand back the way to stop it.
   *
   * SEPARATE FROM `play` BECAUSE THE LIFETIMES ARE DIFFERENT. A cue is fired
   * and forgotten — it cleans itself up in `onended` and nobody holds a
   * reference. A loop has no `onended`, so something has to own it, and that
   * something is whoever opened the thing making the noise. Returning the
   * stopper rather than keeping a registry keyed by cue means two callers
   * cannot fight over one entry, and a caller that forgets to stop is
   * holding the evidence.
   *
   * Fades rather than cuts, both ways: a loop that stops dead sounds like a
   * bug and one that starts dead sounds like a mistake.
   *
   * Returns a no-op when there is no sound to make, so the caller never has
   * to check — `const stop = sfx.loop(...)` then `stop()` is always valid.
   */
  loop(cue: Cue, fade = 0.25): () => void {
    if (!this.enabled || !ctx || !master || ctx.state !== 'running') return () => {};
    const entry = loaded.get(cue);
    if (!entry || !entry.buffers.length) return () => {};

    const context = ctx;
    const source = context.createBufferSource();
    source.buffer = entry.buffers[0];
    source.loop = true;

    const target = GAIN[cue] ?? 0.5;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(target, context.currentTime + fade);

    source.connect(gain).connect(master);
    source.start();

    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      const end = context.currentTime + fade;
      /* cancel first: a ramp still in flight from `loop()` would otherwise
         keep climbing past the stop and be audible under the fade */
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      source.stop(end + 0.02);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
    };
  },

  /**
   * Fetch and decode a cue that the opening load did not cover.
   *
   * `prime()` loads the title sequence's files because those are needed in
   * the first two seconds. These two are needed the first time somebody
   * pokes a plushie, which may be never, so they are asked for here instead
   * of taxing every visit for them.
   */
  async want(cue: Cue) {
    if (!this.enabled || typeof window === 'undefined') return;
    await this.prime();
    if (loaded.has(cue)) return;
    const paths = LATER[cue] ?? CUES[cue];
    if (!ctx || !paths) return;
    const buffers = await Promise.all(
      paths.map(async (path) => {
        try {
          const res = await fetch(path);
          if (!res.ok) return null;
          return await ctx!.decodeAudioData(await res.arrayBuffer());
        } catch {
          return null;
        }
      }),
    );
    const usable = buffers.filter((b): b is AudioBuffer => b !== null);
    if (usable.length) loaded.set(cue, { buffers: usable, next: 0 });
  },
};

/* ---------------------------------------------------------------------
   The first gesture, whatever it happens to be.

   If sound was left on from a previous visit, the context still starts
   suspended and needs a gesture to open. Rather than make the reader find
   the toggle again, the first pointer, key or scroll anywhere on the page
   opens it — and then these listeners remove themselves.
   --------------------------------------------------------------------- */

if (typeof window !== 'undefined') {
  /* Sound was left on from a previous visit: fetch and decode now, so the
     gesture that eventually arrives has nothing left to wait for. */
  if (sfx.enabled) void sfx.prime();

  const open = () => {
    void sfx.unlock();
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) {
      window.removeEventListener(type, open);
    }
  };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) {
    window.addEventListener(type, open, { passive: true });
  }
}
