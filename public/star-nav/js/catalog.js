/* The star list and the triangle index, prepared once. */
import * as A from './astro.js';
import { buildIndex, SphereGrid } from './solve.js';

export function prepareCatalog(json) {
  const stars = json.stars;
  const vecs = new Float64Array(stars.length * 3);
  stars.forEach((s, i) => vecs.set(A.radec2v(s[1] * A.D2R, s[2] * A.D2R), 3 * i));
  const mags = Float64Array.from(stars, s => s[6]);
  // A star with a neighbour within 2' that is less than 3 mag fainter shows
  // up in a phone picture as one blob whose centre is neither star: such
  // stars still help to identify the field but are kept out of the precise
  // fit (alpha Centauri A/B, many wide doubles).
  const grid = new SphereGrid(vecs, 0.01), blend = new Uint8Array(stars.length);
  const lim = 120 * A.AS2R;
  stars.forEach((s, i) => {
    const v = [vecs[3 * i], vecs[3 * i + 1], vecs[3 * i + 2]];
    const j = grid.nearest(v, lim, k => k !== i && mags[k] < mags[i] + 3);
    if (j >= 0) blend[i] = 1;
  });
  let index = null;
  return {
    stars, vecs, mags, blend, meta: json.meta,
    // J2000 directions: the triangle shapes do not change with precession,
    // so one index serves 2000-2050
    get index() { return index || (index = buildIndex(vecs, mags)); },
    byHip: new Map(stars.map((s, i) => [s[0], i])),
  };
}
/* A readable star name: proper name, else Bayer/Flamsteed, else HIP number */
export function starLabel(s) { return s[8] || s[9] || ('HIP ' + s[0]); }
