/**
 * chroma.js - the lens.
 *
 * PHASE 4. Everything up to here has been geometry: things moved, turned and
 * dimmed, but the artwork itself was never touched. This is the one effect
 * that alters the media, and it is the one thing in the project that plain
 * CSS genuinely cannot do - splitting an image into its channels and putting
 * them back in the wrong places needs a filter graph.
 *
 * The model is a real lens rather than a look. Lateral chromatic aberration
 * grows toward the edge of the frame and flips sign across the optical
 * centre, so a piece to the left fringes the opposite way from a piece to
 * the right, and a piece dead centre has none at all. Speed adds to it,
 * the way a fast pan does through real glass.
 *
 *   amount = 0.75 * how fast the rail is moving
 *          + 0.30 * how far this piece has turned off-axis
 *
 * WHY THIS IS NOT AN ANIMATED FILTER
 *
 * The obvious build is one filter whose feOffset dx is written every frame.
 * That is also the slow one: changing a filter primitive invalidates the
 * filter's cached output, so every frame re-runs the whole graph over a
 * 900x550 image. Instead there are four fixed strengths per side, and a
 * piece is assigned the nearest one. Filters rasterise on a change of level
 * - four buckets, so rarely - and between changes cost nothing, because the
 * arc's transform happens after the filter and never re-runs it.
 *
 * At rest in the middle of the view a piece carries no filter at all, which
 * is the only cost that really matters.
 */

/* dx per level, in px. Level 0 is no filter and no cost. */
const LEVELS = [1, 2.2, 4, 6.5];

/* what the rail's speed counts as "fast", in px/s */
const FAST = 2600;

const SPEED_WEIGHT = 0.75;
const TURN_WEIGHT = 0.3;

/* matches CURVE_MAX in depth.js - the turn a piece can reach */
const TURN_MAX = 46;

/* Past this a piece is off the side of the window, and phase 2 has already
   dimmed it to the floor. Filtering something nobody can see is the purest
   waste there is, and these are exactly the pieces the model would otherwise
   assign the STRONGEST filter to, since they are the ones turned furthest. */
const VISIBLE = 1.15;

/* Below this there is no filter at all. Set so that a piece only mildly off
   axis carries nothing while the rail is still - at rest the lens should be
   almost entirely absent, not a permanent tint on six of eight pieces. */
const DEAD = 0.12;

const NS = 'http://www.w3.org/2000/svg';

/** one channel-splitting filter, built once */
function makeFilter(id, dx) {
  const filter = document.createElementNS(NS, 'filter');
  filter.setAttribute('id', id);
  /* room for the offset channels, so nothing is clipped at the edges */
  filter.setAttribute('x', '-4%');
  filter.setAttribute('y', '-4%');
  filter.setAttribute('width', '108%');
  filter.setAttribute('height', '108%');
  filter.setAttribute('color-interpolation-filters', 'sRGB');

  const add = (tag, attrs) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    filter.append(node);
    return node;
  };

  const only = (channel) =>
    ({
      r: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
      g: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
      b: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
    })[channel];

  /* red one way, blue the other, green left where it is */
  add('feOffset', { in: 'SourceGraphic', dx: String(dx), dy: '0', result: 'ro' });
  add('feColorMatrix', { in: 'ro', type: 'matrix', values: only('r'), result: 'r' });

  add('feColorMatrix', {
    in: 'SourceGraphic',
    type: 'matrix',
    values: only('g'),
    result: 'g',
  });

  add('feOffset', { in: 'SourceGraphic', dx: String(-dx), dy: '0', result: 'bo' });
  add('feColorMatrix', { in: 'bo', type: 'matrix', values: only('b'), result: 'b' });

  /* screen puts the three back together: where they line up the original
     colour returns, where they do not the fringe is what is left over */
  add('feBlend', { in: 'r', in2: 'g', mode: 'screen', result: 'rg' });
  add('feBlend', { in: 'rg', in2: 'b', mode: 'screen' });

  return filter;
}

export function createChroma() {
  const fine = matchMedia('(min-width: 901px)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  let defs = null;
  let enabled = false;
  const memo = new Map();

  /** the filter defs are injected once, on first use, and then reused */
  function install() {
    if (defs) return;

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    /* out of the layout and out of the way, but not display:none - a
       display:none subtree cannot be referenced by filter: url() */
    svg.setAttribute(
      'style',
      'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none'
    );

    defs = document.createElementNS(NS, 'defs');
    LEVELS.forEach((dx, i) => {
      defs.append(makeFilter(`gf-chroma-l${i + 1}`, -dx));
      defs.append(makeFilter(`gf-chroma-r${i + 1}`, dx));
    });

    svg.append(defs);
    document.body.append(svg);
  }

  /** 0 for none, else 1..LEVELS.length */
  function levelOf(amount) {
    if (amount <= DEAD) return 0;
    return Math.min(LEVELS.length, Math.ceil(amount * LEVELS.length));
  }

  /**
   * @param readings per piece, from depth.js: { el, media, c, ry }
   * @param velocity px/s, signed
   */
  function apply(readings, velocity) {
    if (!enabled || !readings.length) return;

    const speed = Math.min(1, Math.abs(velocity) / FAST);

    for (const reading of readings) {
      const { media, c, ry } = reading;
      if (!media) continue;

      const turn = Math.min(1, Math.abs(ry) / TURN_MAX);
      const amount = Math.min(1, speed * SPEED_WEIGHT + turn * TURN_WEIGHT);

      /* off the side of the window: no filter, whatever the model says */
      const level = Math.abs(c) > VISIBLE ? 0 : levelOf(amount);

      /* the sign flips across the middle of the view, the way a lens does
         across its own axis */
      const key = level === 0 ? '' : `gf-chroma-${c < 0 ? 'l' : 'r'}${level}`;

      if (memo.get(media) === key) continue;
      memo.set(media, key);

      if (key) {
        install();
        media.style.filter = `url(#${key})`;
      } else {
        media.style.removeProperty('filter');
      }
    }
  }

  function clear() {
    for (const media of memo.keys()) media.style.removeProperty('filter');
    memo.clear();
  }

  return {
    set enabled(value) {
      /* a phone rasterises these on the CPU, and a reader who asked for less
         motion did not ask for a lens either */
      enabled = value && fine.matches && !still.matches;
      if (!enabled) clear();
    },
    get enabled() {
      return enabled;
    },
    /** for the checks */
    levelOf,
    get installed() {
      return Boolean(defs);
    },
    apply,
    clear,
  };
}
