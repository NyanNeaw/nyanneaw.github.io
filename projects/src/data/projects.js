/**
 * The single source of truth for the gallery.
 *
 * Beyond the record fields (id/title/category/year/image) each project also
 * carries its art direction, because in this portfolio the composition IS the
 * content: how large a piece is printed, how far it sits off the rail's
 * centre line and how much air is left in front of it are editorial decisions
 * made per project, not layout defaults.
 *
 *   ar     intrinsic aspect ratio of the artwork (w / h)
 *   scale  multiplier on the rail height - the printed size of the piece
 *   drift  vertical offset from the rail centre line, -1..1
 *   lead   air in front of the piece, in rail-height units
 *
 * PHASE 3 added the record the detail view reads:
 *
 *   video  optional. A piece can move: the still stays as its poster and
 *          as the detail view's plates, and the scene uploads the video's
 *          current frame to its texture every frame instead.
 *   face   which of the two families the index sets this name in. An index
 *          of names all in one face is a list; mixing them is what makes it
 *          read as a contents page.
 *   client who it was built for, or with
 *   award  a mark for the pieces that were recognised, or null
 *   link   optional. Where the work actually lives — a repository, a video.
 *          The detail view's arrow points here when it exists and at the
 *          artwork when it does not.
 *
 * WHAT REPLACED `plates`, AND WHY
 *
 * The eight pieces here before this were invented, and each one was a single
 * SVG. So the detail view's stack was that one artwork re-cropped — `plates`
 * was a list of `{ ar, focus, zoom }`, and the crop's own shape was part of
 * the art direction because there was nothing else to vary.
 *
 * These five are real, and they came with real screenshots: four screens of
 * an app, three of a relay, six of a visual novel. Cropping one of those six
 * times would be throwing away five real images to fake the other five. So
 * `shots` is a list of FILES, and `detail.js` reads it in preference to
 * `plates`. A project with neither still works: the stack falls back to the
 * hero image alone.
 */

export const projects = [
  {
    id: 'virtual-angklung',
    title: 'Virtual Angklung',
    category: 'Interactive',
    year: '2026',
    face: 'sans',
    client: 'อังกะลุง',
    award: null,
    link: 'https://github.com/NyanNeaw/virtual-angklung',
    image: '/work/angklung-instrument.jpg',
    description:
      'An angklung in your pocket, and a way to play one as a band. Shake the phone or tap the bamboo; the app tells you which note is yours and when to shake it. Everyone joins one phone hotspot — no internet.',
    /* portrait, and hard: these are phone screens and cropping them to
       landscape would cut the instrument in half */
    ar: 0.45,
    scale: 0.92,
    drift: -0.08,
    lead: 0,
    shots: [
      '/work/angklung-instrument.jpg',
      '/work/angklung-ensemble.jpg',
      '/work/angklung-3.jpg',
      '/work/angklung-4.jpg',
    ],
  },
  {
    id: 'teto-relay',
    title: 'Teto Relay',
    category: 'Audio',
    year: '2026',
    face: 'serif',
    client: 'Kasane Teto',
    award: null,
    link: 'https://github.com/NyanNeaw/teto-relay',
    image: '/work/teto-relay.jpg',
    description:
      'Talk into the mic and Kasane Teto sings it back, live, through any UTAU voicebank. Live is the voice changer for Discord, OBS or a game; Studio sings a whole song over the music, line by line on a timeline; Tune shapes how she sounds.',
    ar: 1.63,
    scale: 1.0,
    drift: 0.06,
    lead: 0.06,
    shots: ['/work/teto-relay.jpg', '/work/teto-relay-2.jpg', '/work/teto-relay-3.jpg'],
  },
  {
    id: 'whale-bin',
    title: 'Whale Bin',
    category: 'AI',
    year: '2026',
    face: 'sans',
    client: 'IPST × NECTEC',
    award: '2nd Runner-up',
    link: null,
    /* the same files the certificates page uses — one project, two places
       it is talked about, and no second copy of the photograph */
    image: '/certs/ipst-presentation.jpg',
    description:
      'A bin that knows what you put in it. Waste is sorted on the device and the day is read back as a dashboard — recycling ratio, CO₂ saved, what should not have gone in. Second runner-up at IPST AI Inventor.',
    ar: 1.5,
    scale: 1.06,
    drift: -0.05,
    lead: 0.08,
    shots: [
      '/certs/ipst-presentation.jpg',
      '/certs/ipst-team.jpg',
      '/placeholder/cert-ipst-ai-inventor.jpg',
    ],
  },
  {
    id: 'renpy-games',
    title: "Ren'Py Game",
    category: 'Game',
    year: '2025',
    face: 'serif',
    client: "Ren'Py",
    award: null,
    link: null,
    image: '/work/renpy-idin.jpg',
    description:
      'The Disappearance of Idin — a visual novel set in a school that is missing somebody, cast and photographed with the people it is about.',
    ar: 1.68,
    scale: 0.94,
    drift: 0.1,
    lead: 0.05,
    shots: [
      '/work/renpy-idin.jpg',
      '/work/renpy-2.jpg',
      '/work/renpy-3.jpg',
      '/work/renpy-4.jpg',
      '/work/renpy-5.jpg',
    ],
  },
  {
    id: 'tekit-animation',
    title: 'Tekit',
    category: 'Animation',
    year: '2026',
    face: 'sans',
    client: 'Loei Pittayakhom',
    award: null,
    link: 'https://www.youtube.com/watch?v=rezNjsExu-g',
    /* THE TILE MOVES. The final render is `Final ProjectEE.mp4` — nearly four
       minutes and 269 MB, a download nobody asked for — so what ships is
       fourteen seconds of the walk at half resolution: 204 KB, because flat
       cel animation compresses to almost nothing. The whole film is one
       click away on YouTube, which is what `link` is for. The poster is a
       frame OF that excerpt rather than a separate picture, so the tile does
       not jump when the loop starts.

       There are two other renders beside it in that folder. `Comp 1.mp4` is
       not this film and its footage is not ours; if this ever needs
       re-cutting, it is the EE one. */
    image: '/work/tekit-poster.jpg',
    video: '/work/tekit.mp4',
    description:
      'Vector cel work — every character traced, every frame moved by hand. Nearly four minutes of it; fourteen seconds here.',
    ar: 1.778,
    scale: 1.0,
    drift: 0,
    lead: 0.06,
    /* `tekit-timeline` was filed under the visual novel and is not one: it
       is this film's own After Effects comp, so it moved here. */
    shots: [
      '/work/tekit-poster.jpg',
      '/work/tekit-te.jpg',
      '/work/tekit-need.jpg',
      '/work/tekit-impact.jpg',
      '/work/tekit-timeline.jpg',
    ],
  },
  {
    id: 'voxmidi',
    title: 'VoxMIDI',
    category: 'Music',
    year: '2026',
    face: 'serif',
    client: 'FL Studio',
    award: null,
    link: 'https://github.com/NyanNeaw/voxmidi',
    /* last on the rail so the faces still alternate: Tekit is sans, and the
       rail wraps back round to Virtual Angklung, which is sans too */
    image: '/work/voxmidi.jpg',
    description:
      'Sing a melody, beatbox a beat, or go "ooo" to sweep a filter, and the DAW plays it. VoxMIDI turns a voice into MIDI in real time, and a take drags straight into FL Studio as a .mid file.',
    ar: 1.43,
    scale: 0.96,
    drift: -0.06,
    lead: 0.04,
    shots: ['/work/voxmidi.jpg', '/work/voxmidi-take.jpg', '/work/voxmidi-aqua.jpg'],
  },
];

/**
 * The index number beside a name, zero-padded to two digits.
 *
 * A separate export rather than a template literal at the call site because
 * the rail renders three copies of every project and the number has to be
 * the same in all of them — it counts position in the work, not position in
 * the DOM.
 */
export const ordinal = (i) => String(i + 1).padStart(2, '0');

export const studio = {
  name: 'Project',
  role: 'Random project I have been working on',
  email: 'lpk38127@loeipit.ac.th',

  /* the opening plate in Featured */
  statement:
    'Six things I built because I wanted them to exist: an instrument, a ' +
    'voice, a bin that thinks, a story, a film, and a voice that plays a DAW.',

  /* the profile portal. Keep it short - it is set inside a circle. */
  bio:
    'I build things that respond — to a hand, a voice, a room, a shake of a ' +
    'phone. Some of it competes and wins; most of it exists because it was ' +
    'more interesting to make than not to.',

  /* a single line of recognition, or an empty string to hide the line */
  standing: 'Six pieces, 2025-2026',

  /* the portal's links. Replace the hrefs; drop any you do not use. */
  links: [
    { label: 'GitHub', href: 'https://github.com/NyanNeaw' },
    { label: 'YouTube', href: 'https://www.youtube.com/watch?v=rezNjsExu-g' },
  ],
};
