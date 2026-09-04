import { Gallery } from './components/Gallery/gallery.js';
import { Navigation } from './components/Navigation/navigation.js';
import { Detail } from './components/Project/detail.js';
import { Preview } from './components/UI/preview.js';
import { Profile } from './components/UI/profile.js';
import { PauseMenu } from './components/UI/pauseMenu.js';
import { createRailScroll } from './hooks/useScroll.js';
import { createHoverField, canHover } from './hooks/useInteraction.js';
import { createDepth, nearnessOf } from './effects/depth.js';
import { createChroma } from './effects/chroma.js';
import { createScene } from './effects/gl/scene.js';
import { subscribe, damp } from './core/ticker.js';
import { h } from './core/dom.js';
/* THE PORTFOLIO'S AUDIO MODULE, IMPORTED RATHER THAN COPIED.

   The pause menu had to be written twice because it is a component and this
   entry has no React. Sound is not a component — `audio.ts` is a plain
   module with no framework in it, already guarded for a missing `window`,
   and Vite compiles TypeScript for this bundle whether or not the file
   importing it is TypeScript. So both entries share one Web Audio graph,
   one buffer cache, and — because the preference lives in `localStorage`
   under one origin — one answer to "did this reader ask for silence". Turn
   sound off in the portfolio and arrive here: still off. */
import { sfx } from '../../src/motion/audio';
import { projects, studio } from './data/projects.js';

/* ---------------------------------------------------------------------
   PHASE 4 - the lens.

   The route carries three things: which composition the stage is wearing,
   whether a project is open on top of it, and whether the portal is. Both
   overlays sit on top of a composition rather than replacing it, and both
   return to the one they were opened from.
   --------------------------------------------------------------------- */

const VIEWS = new Set(['featured', 'full']);

const app = document.getElementById('app');

/* the soft dark ring that follows the pointer */
const shade = h('div.lens', { 'aria-hidden': 'true' });

/* The vignette. Always on, above the scene and under the interface: it is
   the edge of the lens the whole composition is being seen through, and it
   is what stops the arc from simply stopping at the window's corners. */
const vignette = h('div.vignette', { 'aria-hidden': 'true' });
const gallery = Gallery();
const preview = Preview();
const detail = Detail({ onClose: () => go(base) });
const profile = Profile({ onClose: () => go(base) });
/* The menu owns its trigger; the chrome only owns where the trigger sits. */
const menu = PauseMenu();

/* THE FIRST GESTURE IS THE ONLY ONE THAT COUNTS.

   A browser will not open an AudioContext until the reader has touched the
   page, so every cue before that is silently dropped — by design, in
   `play()`. This is the one listener that turns the first touch into an
   open context, and it removes itself once it has done its job. `unlock`
   rather than `prime`: priming decodes the files, opening needs the
   gesture, and this IS the gesture. */
for (const type of ['pointerdown', 'keydown']) {
  const wake = () => {
    void sfx.unlock();
    for (const t of ['pointerdown', 'keydown']) window.removeEventListener(t, wake);
  };
  window.addEventListener(type, wake, { passive: true });
}
const nav = Navigation({
  onView: (view) => go(view),
  onProfile: () => go(portal ? base : 'profile'),
  menuTrigger: menu.trigger,
});

app.append(gallery.stage, vignette, nav.el, preview.el, profile.el, detail.el, shade);

/* OUTSIDE `app`, and outside `.chrome` inside it. `.chrome` carries
   `mix-blend-mode: difference`, which would invert the overlay's red half to
   green; and the menu makes `app` inert while it is open, which it cannot do
   from within. */
document.body.append(menu.el);

const plate = gallery.stage.querySelector('.plate');
const depth = createDepth(gallery.items, gallery.rail, plate);
const hover = createHoverField(gallery.items, nearnessOf(gallery.items));
const chroma = createChroma();

const still = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width: 901px)');

/* ---------------------------------------------------------------------
   The scene. If WebGL is unavailable this is null and everything below
   simply carries on with the CSS pipeline from phases 2 to 4, unchanged.

   Tuned by measurement rather than taste: the reference's centre panel is
   about 1.16x the height of its own edge, and these numbers reproduce
   1.167 while leaving the plane's width within 1.2% of the rect CSS gave
   it - so the warp changes the shape of the composition without inflating
   the one phase 1 art-directed.
   --------------------------------------------------------------------- */
const scene = createScene({
  warp: {
    radius: 1,
    /* How far the eye stands off the arc, in radii. Was 2.2, which put the
       reader almost inside the circle: a piece three panels along was
       turned so far that the artwork on it was edge-on. Further back the
       arc opens out, and a piece at the edge of the window is still a
       picture rather than a sliver. */
    dist: 4.5,
    span: 0.88,
    /* How much of a panel is wrapped ONTO the arc rather than standing flat
       on it. This is the readability dial, and it is the change: at 1 - what
       phase 4 shipped - a panel curved through sixty degrees of the circle
       between its own two edges, which bowed the top and bottom edges into
       arcs and squeezed the middle of the artwork. A screen you cannot read
       is a decoration. At 0.12 the panel is a flat rectangle turned to face
       along the arc, with just enough curve left in it to read as glass. */
    bow: 0.12,
    /* How far the arc is stretched back out to fill the window.

       At 1 - what phase 4 shipped - panel centres are spread about a third
       further apart than the layout set them while each panel keeps its own
       size. A gap is the difference between two large numbers, so scaling
       those two numbers differently is what multiplies it: eight css pixels
       of air arrived on screen as eighty.

       At 0 spacing and size are scaled by exactly the same amount and the
       rhythm survives intact. The cost is that the arc no longer reaches the
       window's edges on its own, which is what uZoom below is paying for. */
    fan: 0,
    /* Negative: the rail SQUEEZES inward, pulling the edges of the view
       toward the middle, which is what a wide surface curving away from
       you actually does. Much smaller than it was, because with a rigid
       panel this is now the only step left that can bend a straight edge,
       and straight edges are the entire point of a rigid panel. */
    barrel: -0.03,
    /* With no fan, this is what carries the arc out to the window - and it
       has to carry it PAST: the projection folds a panel back inward at the
       silhouette, and at 1.03 that fold landed at 93% of the half-width,
       inside the frame. 1.14 puts it at 1.03, just outside. */
    zoom: 1.14,
    lensSize: 0.09,
    /* Cell size, in the ground's own world units. Was 0.052, which put
       sixty-odd columns across the window and read as graph paper. The
       reference lays down about fourteen. */
    cell: 0.2,
  },
});

const GL = Boolean(scene) && wide.matches && !still.matches;

/**
 * One copy of the set, measured rather than assumed: the distance from the
 * first piece of one copy to the first piece of the next. Everything about
 * the loop depends on this being exact - a pixel out and the seam shows.
 */
function measureLoop() {
  const first = gallery.all[0];
  const third = gallery.all[projects.length * 2];
  if (!first || !third) return 0;

  /* Measured with rects rather than offsetLeft, and across TWO copies
     rather than one. offsetLeft is rounded to whole pixels, and the wrap
     shifts the reader by exactly this number every cycle - so a rounding
     error of one pixel is not lost, it accumulates, and the seam walks
     further out of true the longer the rail is used. */
  const span =
    third.getBoundingClientRect().left - first.getBoundingClientRect().left;
  return span > 0 ? span / 2 : 0;
}

if (GL) {
  document.documentElement.classList.add('is-gl');
  gallery.stage.append(scene.canvas);
  scene.start();
  /* every plane claims the element carrying its id, and follows it from
     there - nothing else in the project ever positions a plane */
  /* Every repeated element gets its own plane, but every copy of a piece
     reads the SAME image - the canonical one. A lazy image inside a hidden
     frame may never load at all, which left the outer copies drawing a flat
     tint instead of artwork; borrowing the canonical element's image means
     one upload per piece and no copy that can fail to arrive. */
  for (const item of gallery.all) {
    const canonical = gallery.items[Number(item.dataset.index)];
    scene.claim(
      item.dataset.id + '#' + item.dataset.copy,
      item.querySelector('.project__frame'),
      canonical.media
    );
  }
  /* The ground is a plane like any other, which is what lets the cursor
     lens bend it: it claims the same element CSS was drawing, and the
     shader paints the grid across it. */
  scene.claim('ground', gallery.floor, null, 1);

  addEventListener('resize', () => {
    scene.resize();
    scene.wake();
  });
}


/* --- how far the ground has travelled ----------------------------------
   The rail's own position is not usable for this. It wraps: cross the end
   of the middle copy and it jumps back by exactly one copy width. That is
   invisible in the work, because the content either side of the seam is the
   same content - but the ground is a continuous grid and has no idea it
   happened. Fed the absolute position, it slides sideways by whatever one
   copy width comes to against the cell size, which is about a pixel on a
   1440 window and sixty-seven on a 2560 one. Measured, at the wrap.

   So the ground is handed a DELTA with the wrap taken back out of it, and
   keeps its own count. A single frame cannot move the reader half a copy,
   so a step that large is the seam and nothing else. */
let travelled = 0;
let railWas = null;

function groundTravel(x) {
  if (railWas !== null) {
    let step = x - railWas;
    const width = rail.loop;
    if (width) {
      if (step > width / 2) step -= width;
      else if (step < -width / 2) step += width;
    }
    travelled += step;
  }
  railWas = x;
  return travelled;
}

const rail = createRailScroll(gallery.rail, {
  /* the rail has jumped a whole copy; everything following it moves too,
     so that the jump is the one thing on screen that does not happen */
  onWrap(dx) {
    if (GL) scene.shift(dx);
  },

  onUpdate(x, max, velocity) {
    depth.apply(x);
    /* the lens reads the geometry the depth pass just worked out, rather
       than measuring the same eight pieces a second time */
    chroma.apply(depth.readings, velocity);

    if (GL) {
      /* the planes are already following the rail, because the rail is what
         moved their elements. All the scene needs is how hard it moved. */
      scene.view = { twist: Math.max(-0.16, Math.min(0.16, velocity / 9000)) };
      scene.wake();
    }
    /* The ground travels slower than the pieces standing on it, which is
       the whole reason it is there: without it the arc turns but never goes
       anywhere. In the scene that is a uniform; in the CSS fallback it is
       still a background offset. Both read the odometer, not the rail. */
    const ground = groundTravel(x);
    if (GL) scene.view = { travel: ground * 0.0016 };
    else gallery.floor.style.setProperty('--floor-x', (-ground * 0.34).toFixed(1) + 'px');
  },
});

/** the composition a project was opened from, and returns to */
let base = 'featured';
let current = null;
let opened = null;
let portal = false;
let restore = null;

/** parse `#/full`, `#/featured`, `#/project/<id>` */
function parse() {
  const raw = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);

  if (raw[0] === 'project' && raw[1]) {
    const project = projects.find((p) => p.id === raw[1]);
    if (project) return { view: base, open: project, portal: false };
  }

  /* the portal and a project both sit on top of a composition rather than
     replacing it, so both keep whatever view they were opened from */
  if (raw[0] === 'profile') return { view: base, open: null, portal: true };

  const view = VIEWS.has(raw[0]) ? raw[0] : 'featured';
  base = view;
  return { view, open: null, portal: false };
}

/**
 * The artwork is printed slightly larger than its frame so it has room to
 * drift inside it. With reduced motion there is no drift, so there is no
 * reason to crop the artwork either - it goes back to sitting exactly in
 * its frame the way Phase 1 printed it.
 */
function setMediaZoom() {
  const zoom = current === 'featured' && !still.matches ? depth.zoom : 1;
  gallery.stage.style.setProperty('--media-zoom', String(zoom));
}

function setView(view) {
  if (view === current) return;
  sfx.play('nav');
  current = view;
  const featured = view === 'featured';

  gallery.stage.classList.toggle('stage--featured', featured);
  gallery.stage.classList.toggle('stage--full', !featured);
  nav.setView(view);
  document.title = featured
    ? `${studio.name} - ${studio.role}`
    : `Index - ${studio.name}`;

  rail.live = featured;
  /* Only Featured loops. Full is an index: it has a first name and a last
     one, and wrapping a reader round a list of eight is disorienting. */
  rail.loop = featured ? measureLoop() : 0;
  /* With the scene running, the arc, the recession and the aberration are
     all the shader's job, and the DOM has to stay flat for the planes to
     have an honest rect to follow. */
  depth.enabled = featured && !GL;
  hover.enabled = featured && !GL;
  chroma.enabled = featured && !GL;
  setMediaZoom();

  /* The class toggle has already landed, so the planes can be re-read right
     now. Waiting for the loop would leave the last Featured frame sitting
     on the canvas underneath the index - the planes are gone from the DOM
     in Full, but the pixels they drew are not. */
  if (GL) {
    scene.draw();
    scene.wake();
  }

  if (!featured) preview.hide();
  gallery.inner.classList.remove('is-browsing');

  /* the class change has to land before anything is measured against it */
  requestAnimationFrame(() => {
    /* reset() is a deliberate jump, not travel. Left to count it, the
       odometer would drag the ground sideways by however far the reader
       happened to be into the cycle when they left Featured. */
    railWas = null;
    rail.reset();
    /* always: it is what clears the interface's transforms on the way out
       of Full, as well as what measures them on the way in. The bend that
       follows is not waiting for a pointer - the middle lens is the shape
       of the page and is already there when the composition arrives. */
    measureLens();
    bendPage();
    if (featured) {
      depth.measure();
      depth.apply(0);
    }
  });
}

/**
 * A project is open. The gallery behind it goes `inert`, which removes it
 * from the tab order and hides it from assistive technology in one
 * attribute - so focus cannot wander behind the panel while it is up.
 */
function setOpen(project) {
  const id = project ? project.id : null;
  if (id === opened) return;

  if (project) {
    if (!opened) restore = document.activeElement;
    preview.hide();
    hover.enabled = false;
    /* a piece behind a scrim has no lens on it */
    chroma.enabled = false;
    rail.live = false;
    gallery.stage.inert = true;
    nav.el.inert = true;
    /* the loudest thing on this page gets the sharpest cue the set has */
    sfx.play('slice');
    detail.open(project);
  } else {
    if (opened) sfx.play('nav');
    detail.close();
    gallery.stage.inert = false;
    nav.el.inert = false;
    rail.live = current === 'featured';
    hover.enabled = current === 'featured';
    chroma.enabled = current === 'featured';
    if (restore && restore.isConnected) restore.focus({ preventScroll: true });
    restore = null;
  }

  opened = id;
  document.documentElement.classList.toggle('is-detail', Boolean(project));
}

/**
 * The portal is open. Unlike a project it is not modal: the corner that
 * opened it is the corner that closes it, and Featured/Full stay reachable
 * underneath, so the chrome has to stay live. Only the gallery goes inert.
 */
function setPortal(isOpen) {
  if (isOpen === portal) return;
  sfx.play('nav');
  portal = isOpen;

  if (isOpen) {
    if (!restore) restore = document.activeElement;
    preview.hide();
    hover.enabled = false;
    chroma.enabled = false;
    /* The gallery keeps moving behind the portal. It is not a modal - the
       corner that opened it closes it - and a hole laid over a rail you
       cannot turn is a picture of a hole. The scrim lets the pointer
       through; only the record itself catches it. */
    rail.live = true;
    setHole(true);
    profile.open();
  } else {
    profile.close();
    setHole(false);
    rail.live = current === 'featured';
    hover.enabled = current === 'featured';
    chroma.enabled = current === 'featured';
    if (restore && restore.isConnected) restore.focus({ preventScroll: true });
    restore = null;
  }

  nav.setProfile(isOpen);
}

function render() {
  const next = parse();
  setView(next.view);
  setPortal(next.portal);
  setOpen(next.open);
}

function go(view) {
  if (location.hash === `#/${view}`) render();
  else location.hash = `#/${view}`;
}

/* --- the cursor lens --------------------------------------------------
   In Featured the pointer draws the surface toward itself: the shader pulls
   every vertex in, falling off with distance, so the pieces around it lean
   inward and the space beneath it compresses. Nothing travels to the
   cursor - the space the pieces sit in deforms under it, which is why a
   piece can appear to lean without ever leaving its rect.

   In Full there are no planes to bend, because the index is real type, so
   the lens works the other way: each name is pushed radially away from the
   pointer and grows very slightly, which is what makes static text look
   magnified without any of it actually moving.
   -------------------------------------------------------------------- */

/**
 * The two lenses pull opposite ways, and that is the point.
 *
 * FEATURED squeezes INWARD. The pointer draws the surface toward itself,
 * so the pieces around it lean in and the space under the cursor
 * compresses - it reads as pressing into the scene.
 *
 * FULL pushes OUTWARD. There is nothing to press into, only type on a
 * page, so the pointer bulges it: the names part around the cursor and
 * grow, which is what makes static text look magnified without moving.
 */
const LENS_GL = -0.14;    // negative: toward the pointer
const LENS_LAMBDA = 7;

/* THE PAGE'S OWN LENS. It never moves and it is never off: it sits in the
   middle of the window and it is not an effect that answers the hand, it is
   the shape of the page. The index is set to the middle of the screen, so
   the middle is where the page is nearest. Wide and soft, and its reach IS
   the window - that is the point of it. */
const MID_LIFT = 0.28;
const MID_KNEE = 340;

/* THE POINTER'S. How hard the page is magnified directly under it, and the
   distance at which that has fallen to a quarter.

   A QUARTER, NOT A HALF, AND THAT IS THE DIFFERENCE BETWEEN THE TWO. The
   page's lens uses the falloff once, which leaves a 1/d tail - the far side
   of the window still moves, and for the shape of the page that is right,
   because a page has no edge to its own shape. The pointer's uses it
   SQUARED, so the tail goes as 1/d^3 instead and dies inside a few hundred
   pixels. A lens you carry has to have somewhere it is not; run with the
   long tail it stopped reading as a lens moving over the page and started
   reading as the whole page sliding about, which is a different and much
   worse effect. */
const PAGE_LIFT = 0.32;
const PAGE_KNEE = 140;

/* How much of that the interface takes. It is not exempt - a lens over the
   page that left the corners alone would be a rectangle of bent type in a
   window that had not noticed - but it does not take the whole of it
   either, and the reason is geometric rather than a fudge: the chrome sits
   ABOVE the page rather than on it, and a lens reaches what is further from
   its focal plane less.

   It is also the difference between the wordmark leaning and the wordmark
   leaving. Peak displacement is a full 60px at the knee, and the corners
   are set 60px in from the window's edge. */
const PAGE_CHROME = 0.4;

/* how dark the ring around the pointer gets, 0..1 */
const SHADE = 1;

/* --- the hole ---------------------------------------------------------
   The portal is not a picture of a black hole, it is a lens laid over the
   gallery: the pieces behind it are bent around a shadow, and where the
   bending falls away the composition simply carries on. That is why the
   scrim lifts when it opens - an opaque ground would leave nothing to
   bend, and the whole effect would be a drawing of itself.
   -------------------------------------------------------------------- */

/* Slower than anything else on the page, on purpose: this is the one thing
   in the composition with mass. 3.2 is a third of a second of travel where
   the interface uses a fifth. */
const HOLE_LAMBDA = 3.2;

/**
 * Exponential damping leaves at full speed and arrives at none, which reads
 * as a snap at the start and a crawl at the end. Smoothstep puts a zero
 * derivative at BOTH ends, so the hole eases open and eases shut.
 *
 * It matters more here than it would anywhere else, because the shader takes
 * this number as the horizon's RADIUS and the strength of the bend rather
 * than as an opacity. What is being eased is the hole growing, not a picture
 * of one fading up.
 */
const ease = (t) => t * t * (3 - 2 * t);

let holeTarget = 0;
let holeNow = 0;
let holeRelease = null;

function holeFrame(dt) {
  holeNow = damp(holeNow, holeTarget, HOLE_LAMBDA, dt);

  const done = Math.abs(holeNow - holeTarget) < 0.0015;
  if (done) holeNow = holeTarget;

  scene.view = { hole: { amount: ease(holeNow) } };
  scene.wake();

  if (done) {
    holeRelease();
    holeRelease = null;
  }
}

function setHole(open) {
  if (!GL || !scene.lensingAvailable) return;
  holeTarget = open ? 1 : 0;
  scene.view = { hole: { x: 0.5, y: 0.5 } };
  if (!holeRelease) holeRelease = subscribe(holeFrame);
}

/* one damped amount, 0..1, that both lenses and the shade read */
let lensTarget = 0;
let lensNow = 0;
let cursorNdc = [0, 0];
let lensRelease = null;

function lensFrame(dt) {
  lensNow = damp(lensNow, lensTarget, LENS_LAMBDA, dt);

  if (GL) {
    scene.view = {
      cursor: cursorNdc,
      lens: lensNow * LENS_GL,
      /* The bright side of the photon ring faces the pointer. On a real one
         that side is the material coming toward the camera; here it answers
         the hand, which is what the rest of the site does. */
      hole: { phase: Math.atan2(cursorNdc[1], cursorNdc[0]) },
    };
    scene.wake();
  }

  if (current === 'full') bendPage();
  paintShade();

  if (Math.abs(lensNow - lensTarget) < 0.0006) {
    lensNow = lensTarget;
    if (GL) scene.view = { lens: lensNow * LENS_GL };
    if (current === 'full') bendPage();
    paintShade();
    lensRelease();
    lensRelease = null;
  }
}

function wakeLens() {
  if (!lensRelease) lensRelease = subscribe(lensFrame);
}

/** the soft dark ring that sits where the lens bends hardest */
function paintShade() {
  const x = ((cursorNdc[0] + 1) / 2) * innerWidth;
  const y = ((1 - cursorNdc[1]) / 2) * innerHeight;
  shade.style.setProperty('--cx', x.toFixed(1) + 'px');
  shade.style.setProperty('--cy', y.toFixed(1) + 'px');
  shade.style.opacity = (lensNow * SHADE).toFixed(3);
}

/* --- the page lens ----------------------------------------------------
   Featured has planes to bend and a shader to bend them with. Full has
   neither: the index is real type in the DOM, and it has to stay real type,
   because it is the record. So the lens is built out of the one thing type
   will accept without becoming a picture of itself - a transform, per
   character.

   It is one idea, and the whole page is inside it: **magnify the plane
   about the pointer, by an amount that thins out with distance.**

       m(d) = 1 + lift / (1 + (d / knee)^2)

   Under the pointer m is 1 + lift and a letter swells in place. Far away m
   is 1 and nothing has happened. In between everything is pushed outward,
   because that is what magnifying a plane does to the things on it.

   Which makes the transform fall out with no trigonometry at all. A box
   resting at offset (dx, dy) from the pointer belongs at (dx, dy) * m, so
   it moves by (dx, dy) * (m - 1) and grows by m. No normalising, no atan,
   no radius to divide by - the offset IS the direction, already scaled.

   The falloff is a Lorentzian rather than a bounded fisheye on purpose.
   The bounded one - Furnas's, which this replaces - has to squeeze what is
   near its rim as hard as it enlarges what is under its middle, because it
   maps a disc onto itself; that is honest for a lens the size of a coin
   and wrong for one the size of the window, where the "rim" is the reader's
   own type. This one only ever enlarges, and lets go instead of ending.
   -------------------------------------------------------------------- */

/** every box the lens can move, and where it rests */
let lensBoxes = [];

/**
 * Measured once per layout, never per frame.
 *
 * Two reasons, and the second is the one that matters. A rect per character
 * per frame is a hundred forced reflows a frame - but worse, a transformed
 * element reports its TRANSFORMED box, so a lens that measured live would
 * be reading its own output and would walk away from the pointer on its own.
 */
function measureLens() {
  /* Cleared first and unconditionally. Half of these are the interface,
     which outlives the composition that bent it - leaving Full with the
     corners still displaced would strand the chrome wherever the pointer
     happened to be. */
  for (const box of lensBoxes) box.el.style.removeProperty('transform');
  lensBoxes = [];

  if (current !== 'full') return;

  const boxes = [];
  for (const item of gallery.items) {
    boxes.push(...item.querySelectorAll('.ch, .project__meta'));
  }
  boxes.push(...gallery.inner.querySelectorAll('.sep'));

  const type = boxes.length;

  /* the interface is on the page, so the page lens has it too - see
     PAGE_CHROME for how much of it */
  boxes.push(...nav.el.querySelectorAll('.chrome__tl, .chrome__tr, .views__item, .chrome__br'));

  /* every write above is done, so this read pass flushes layout once */
  for (let i = 0; i < boxes.length; i++) {
    const el = boxes[i];
    const r = el.getBoundingClientRect();
    /* a separator belonging to another copy is display:none and has no box */
    if (r.width <= 0 && r.height <= 0) continue;
    lensBoxes.push({
      el,
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      weight: i < type ? 1 : PAGE_CHROME,
    });
  }
}

/** the page, magnified about the middle of the window and then the pointer */
function bendPage() {
  if (!lensBoxes.length) return;

  const midX = innerWidth / 2;
  const midY = innerHeight / 2;
  const cx = ((cursorNdc[0] + 1) / 2) * innerWidth;
  const cy = ((1 - cursorNdc[1]) / 2) * innerHeight;
  const strength = lensNow;

  for (const box of lensBoxes) {
    /* 1. THE PAGE'S OWN LENS. It does not move and it is never off, so this
          runs whether or not there is a pointer in the window at all. */
    let dx = box.x - midX;
    let dy = box.y - midY;
    const um = (dx * dx + dy * dy) / (MID_KNEE * MID_KNEE);
    const mid = (MID_LIFT * box.weight) / (1 + um);

    /* where the middle lens has put it - which is where the pointer's lens
       finds it, because the pointer is looking at the bulged page and not
       at the flat one underneath */
    const x = midX + dx * (1 + mid);
    const y = midY + dy * (1 + mid);

    /* 2. AND THE POINTER'S, over the top of it */
    dx = x - cx;
    dy = y - cy;
    const up = 1 + (dx * dx + dy * dy) / (PAGE_KNEE * PAGE_KNEE);
    /* squared - see PAGE_KNEE. This is the whole of what keeps the
       pointer's reach local. */
    const lift = (PAGE_LIFT * strength * box.weight) / (up * up);

    /* the two magnifications multiply, because they are magnifications */
    box.el.style.transform =
      'translate(' + (x + dx * lift - box.x).toFixed(2) + 'px,' +
      (y + dy * lift - box.y).toFixed(2) + 'px) scale(' +
      ((1 + mid) * (1 + lift)).toFixed(4) + ')';
  }
}

function onPointer(e) {
  /* The portal no longer blocks this. A project detail still does - it is
     a solid paper panel, and a dark disc dragged across it reads as a
     smudge - but the portal is a dark scene the pointer belongs in, and
     freezing the lens the moment it opened just looked like a fault. */
  if (!canHover() || opened) return;
  cursorNdc = [
    (e.clientX / innerWidth) * 2 - 1,
    1 - (e.clientY / innerHeight) * 2,
  ];
  lensTarget = 1;
  wakeLens();
}

function dropLens() {
  lensTarget = 0;
  wakeLens();
}

addEventListener('pointermove', onPointer, { passive: true });
addEventListener('pointerleave', dropLens);

/* --- the index preview ------------------------------------------------
   Full withdraws the media and sets the eight pieces as type, so hovering
   a name hands the artwork back for as long as the cursor is on it. It is
   decoration: every name is a link that works without it, and the record
   is in the index itself. */

const inIndex = () => current === 'full' && !opened && !portal && canHover();

for (const item of gallery.items) {
  item.addEventListener('pointerenter', (e) => {
    if (!inIndex()) return;
    preview.show(item.project, e.clientX, e.clientY);
    gallery.inner.classList.add('is-browsing');
  });
  item.addEventListener('pointermove', (e) => {
    if (inIndex()) preview.move(e.clientX, e.clientY);
  });
}

/* The card is dismissed when the cursor leaves the whole block, not when
   it leaves a name - otherwise crossing from one name to the next flickers
   it out and back in between every pair. */
gallery.inner.addEventListener('pointerleave', () => {
  preview.hide();
  gallery.inner.classList.remove('is-browsing');
});

/* --- layout changes ---------------------------------------------------
   Geometry is cached, so anything that can move a piece has to invalidate
   it: a resize, crossing the mobile breakpoint, or the artwork arriving. */

addEventListener('hashchange', render);

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (opened || portal)) {
    e.preventDefault();
    go(base);
  }
});

addEventListener('resize', () => {
  preview.hide();

  /* The loop width is measured from the layout, and the layout changes
     with the window - a browser zoom rescales every piece. Holding the old
     figure leaves the wrap aiming at a window that is no longer there, and
     the rail walks off the end of its own content. */
  if (current === 'featured') rail.loop = measureLoop();

  if (GL) {
    scene.resize();
    scene.wake();
  }

  /* the lens is measured from the layout, and the layout just changed */
  if (current === 'full') {
    measureLens();
    bendPage();
  }

  if (!depth.enabled) return;
  depth.measure();
  depth.apply(rail.position);
});

still.addEventListener('change', () => {
  setMediaZoom();
  hover.clear();
  chroma.enabled = current === 'featured' && !opened && !portal;
  depth.apply(rail.position);
});

addEventListener('load', () => {
  /* a webfont arriving re-flows the page under the lens's feet */
  if (current === 'full') measureLens();

  if (!depth.enabled) return;
  depth.measure();
  depth.apply(rail.position);
});

render();

/* Report the composition to the console once, so the guardrails in the
   README can be checked against what actually rendered. */
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
  requestAnimationFrame(() => {
    const rows = gallery.items.map((el) => {
      const r = el.querySelector('.project__frame').getBoundingClientRect();
      return {
        project: el.project.title,
        w: Math.round(r.width),
        h: Math.round(r.height),
        '%vw': +((r.width / innerWidth) * 100).toFixed(1),
        '%vh': +((r.height / innerHeight) * 100).toFixed(1),
      };
    });
    console.groupCollapsed('composition');
    console.table(rows);
    console.groupEnd();
  });

  /* expose the moving parts so the phases can be measured from the console */
  Object.assign(window, {
    __rail: rail,
    __depth: depth,
    __hover: hover,
    __chroma: chroma,
    __scene: scene,
    /* the lens is driven by the ticker, which a hidden page never runs -
       this lets the checks step it by hand */
    __hole: {
      set(amount) {
        holeNow = amount;
        holeTarget = amount;
        scene.view = { hole: { x: 0.5, y: 0.5, amount: ease(amount) } };
      },
      get value() {
        return holeNow;
      },
    },
    __lens: {
      aim(x, y, amount) {
        cursorNdc = [(x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2];
        lensNow = amount;
        lensTarget = amount;
        /* exactly what lensFrame does, sign and all - a hook that applies
           the amount differently from the real loop measures nothing */
        if (GL) scene.view = { cursor: cursorNdc, lens: lensNow * LENS_GL };
        if (current === 'full') bendPage();
        paintShade();
      },
      get value() {
        return lensNow;
      },
    },
    __preview: preview,
    __detail: detail,
    __profile: profile,
    __gallery: gallery,
  });
}
