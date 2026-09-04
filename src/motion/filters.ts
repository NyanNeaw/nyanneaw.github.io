/* ---------------------------------------------------------------------
   Filters — effects that touch the composition instead of covering it.

   This module exists because the first version of the FX layer cheated
   twice, and said so in its own comments. "Text only." "Slicing, not buffer
   tearing." Both were overlays: a coloured shadow behind a glyph, and five
   opaque bands laid on top of the page. Neither one touched a single pixel
   of the thing it claimed to be distorting.

   The gallery solved this years earlier and the answer is not WebGL. It is
   that a filter is expensive to RE-RUN and nearly free to LEAVE ALONE:

     changing a filter primitive invalidates the filter's cached output,
     so an feOffset whose dx is written every frame re-runs the whole
     graph over the whole subtree sixty times a second

     but a fixed graph, applied and then left, rasterises ONCE — and a
     transform on the same element happens after the filter and never
     re-runs it

   So instead of one filter that animates, there are three at fixed
   strengths, built once, and an effect picks the nearest. A burst crosses
   three levels and lets go: four rasterisations, not sixty. At rest the
   element carries no filter at all, which is the only cost that matters.

   Two graphs live here.

   CHROMA splits the composition into channels and puts them back in the
   wrong places — red one way, blue the other, green where it was, screened
   back together. Where they line up the original colour returns; where they
   do not, the fringe is what is left over. This is the gallery's lens,
   ported, and it acts on everything: type, photographs, hairlines, borders.

   TEAR displaces the real content in horizontal bands. `feTurbulence` with
   a baseFrequency of zero on X varies only down the frame, which IS a stack
   of horizontal bands, and `feDisplacementMap` reads it as how far to push
   each row sideways. Nothing is drawn over the page — the page itself comes
   apart. Several seeds are built so no two tears are the same shape.
   --------------------------------------------------------------------- */

const NS = 'http://www.w3.org/2000/svg';

/* THREE LEVELS, NOT FOUR, AND THAT IS A MEASURED DECISION.

   Every level a burst passes through is one rasterisation of the filtered
   subtree, and the subtree here is a whole page. Four levels up and four
   down is eight; three is six. Measured, one rasterisation of a 1440x2263
   surface is 30-50ms of software raster, so a level is not a free unit of
   resolution — it is most of a frame. Three steps is still a curve and the
   burst is over in under half a second. */

/** channel separation per level, in px. Level 0 is no filter and no cost. */
const CHROMA_LEVELS = [1.8, 4, 7];

/** how far a row of the frame is displaced per level, in px */
const TEAR_LEVELS = [11, 26, 48];

/** different tear patterns, so a second tear is never the first one again */
const TEAR_SEEDS = [3, 17, 41];

/** how tall the bands are: lower is fewer, taller bands */
const TEAR_BAND = 0.055;

let defs: SVGDefsElement | null = null;

const el = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

/** the region a filter is allowed to paint into, as a percentage box */
function region(filter: SVGFilterElement, pad: number) {
  filter.setAttribute('x', `${-pad}%`);
  filter.setAttribute('y', `${-pad}%`);
  filter.setAttribute('width', `${100 + pad * 2}%`);
  filter.setAttribute('height', `${100 + pad * 2}%`);
  /* sRGB, not linearRGB: the default would brighten every fringe and every
     displaced edge, because the graph would composite in a space the page
     was never authored in */
  filter.setAttribute('color-interpolation-filters', 'sRGB');
}

/** keep one channel and throw the other two away */
const only = (channel: 'r' | 'g' | 'b') =>
  ({
    r: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
    g: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
    b: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
  })[channel];

/** one channel-splitting filter, built once */
function makeChroma(id: string, dx: number): SVGFilterElement {
  const filter = el('filter', { id });
  region(filter, 4);

  filter.append(
    el('feOffset', { in: 'SourceGraphic', dx: String(dx), dy: '0', result: 'ro' }),
    el('feColorMatrix', { in: 'ro', type: 'matrix', values: only('r'), result: 'r' }),

    el('feColorMatrix', {
      in: 'SourceGraphic',
      type: 'matrix',
      values: only('g'),
      result: 'g',
    }),

    el('feOffset', { in: 'SourceGraphic', dx: String(-dx), dy: '0', result: 'bo' }),
    el('feColorMatrix', { in: 'bo', type: 'matrix', values: only('b'), result: 'b' }),

    /* screen puts the three back together: where they line up the original
       colour returns, where they do not the fringe is what is left over */
    el('feBlend', { in: 'r', in2: 'g', mode: 'screen', result: 'rg' }),
    el('feBlend', { in: 'rg', in2: 'b', mode: 'screen' }),
  );

  return filter;
}

/**
 * One tear filter, built once.
 *
 * `baseFrequency="0 N"` is the whole trick: zero frequency across X means
 * the noise does not vary horizontally at all, so every pixel in a row gets
 * the same value and the field is a stack of horizontal bands. One octave,
 * because a second one would add detail WITHIN a band and turn a clean cut
 * into a smear.
 *
 * `xChannelSelector="R"` displaces sideways by the red channel and
 * `yChannelSelector="G"` would displace down — but a tear that also moves
 * rows vertically reads as melting rather than as a broken frame, so Y is
 * pointed at a channel the turbulence leaves flat.
 *
 * AND THE NOISE IS GENERATED IN A NARROW STRIP AND TILED.
 *
 * `feTurbulence` is procedural: left alone it evaluates its function at
 * every pixel of the filter region, and the region here is a whole page.
 * But this field does not vary horizontally AT ALL — that is the entire
 * point of the zero X frequency — so generating a 32px column and tiling it
 * across is not an approximation, it is the same field for a fortieth of
 * the work. The subregion is deliberately taller than any page; it is
 * clipped to the filter region anyway.
 */
function makeTear(id: string, scale: number, seed: number): SVGFilterElement {
  const filter = el('filter', { id });
  region(filter, 6);

  filter.append(
    el('feTurbulence', {
      type: 'fractalNoise',
      baseFrequency: `0 ${TEAR_BAND}`,
      numOctaves: '1',
      seed: String(seed),
      x: '0',
      y: '-10000',
      width: '32',
      height: '30000',
      result: 'strip',
    }),
    el('feTile', { in: 'strip', result: 'bands' }),
    el('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: 'bands',
      scale: String(scale),
      xChannelSelector: 'R',
      yChannelSelector: 'B',
    }),
  );

  return filter;
}

/**
 * The defs are injected once, on first use, and then reused forever.
 *
 * Not `display: none`: a display:none subtree cannot be referenced by
 * `filter: url()`, and the failure is silent — the filter simply does not
 * apply and the effect looks like it was never wired up.
 */
export function install() {
  if (defs) return;

  const svg = el('svg', {
    'aria-hidden': 'true',
    focusable: 'false',
    style: 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none',
  });

  defs = document.createElementNS(NS, 'defs');

  CHROMA_LEVELS.forEach((dx, i) => {
    defs!.append(makeChroma(`fx-chroma-${i + 1}`, dx));
  });

  TEAR_SEEDS.forEach((seed, s) => {
    TEAR_LEVELS.forEach((scale, i) => {
      defs!.append(makeTear(`fx-tear-${s}-${i + 1}`, scale, seed));
    });
  });

  svg.append(defs);
  document.body.append(svg);
}

/** 0 for none, else 1..LEVELS.length */
const levelOf = (amount: number, levels: readonly number[], dead: number) =>
  amount <= dead ? 0 : Math.min(levels.length, Math.ceil(amount * levels.length));

/**
 * Below this there is no filter at all. Set so that the resting page and a
 * slow hand carry nothing — a permanent fringe on a portfolio is not a lens,
 * it is a fault.
 */
const CHROMA_DEAD = 0.06;
const TEAR_DEAD = 0.02;

export const chromaLevel = (amount: number) => levelOf(amount, CHROMA_LEVELS, CHROMA_DEAD);
export const tearLevel = (amount: number) => levelOf(amount, TEAR_LEVELS, TEAR_DEAD);

export const TEAR_VARIANTS = TEAR_SEEDS.length;

/** how many px of separation a level actually produces, for the checks */
export const chromaPx = (level: number) => (level ? CHROMA_LEVELS[level - 1] : 0);
export const tearPx = (level: number) => (level ? TEAR_LEVELS[level - 1] : 0);

/**
 * Put a filter on an element, or take it off — and do nothing at all when
 * the answer has not changed.
 *
 * This guard is the difference between the technique working and not. A
 * filter written every frame, even with the same value, is a filter that
 * re-rasterises every frame; the whole design rests on the write being rare.
 */
export function setFilter(target: HTMLElement, id: string | null, memo: Map<HTMLElement, string>) {
  const key = id ?? '';
  if (memo.get(target) === key) return false;
  memo.set(target, key);

  if (key) {
    install();
    target.style.filter = `url(#${key})`;
  } else {
    target.style.removeProperty('filter');
  }
  return true;
}
