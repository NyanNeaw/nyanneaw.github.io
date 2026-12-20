// End-to-end, noise-free: synthetic scene -> plate solve -> position. Must come back to < 1 m.
import * as A from '../../public/star-nav/js/astro.js';
import { plateSolve } from '../../public/star-nav/js/solve.js';
import { solveShot } from '../../public/star-nav/js/locate.js';
import { makeScene, rng } from '../../public/star-nav/js/synth.js';
import { catalog, eop, pct } from './lib.mjs';
const r = rng(99), errs = [];
let t = performance.now(); catalog.index; console.log('index ms', (performance.now() - t).toFixed(0));
for (let i = 0; i < 60; i++) {
  const lat = Math.asin(2 * r() - 1) * 0.95, lon = (2 * r() - 1) * Math.PI;
  const utcMs = Date.UTC(2000, 0, 1) + r() * (Date.UTC(2050, 11, 31) - Date.UTC(2000, 0, 1));
  const sc = makeScene({ lat, lon, utcMs, eop, stars: catalog.stars, alt: (30 + 60 * r()) * A.D2R, az: r() * 2 * Math.PI, roll: (r() - 0.5) * 0.5, W: 3024, H: 4032, f: 3024 * 0.97, magLimit: 5, seed: i + 1 });
  const ps = plateSolve(sc.stars, 3024, 4032, catalog.index, {});
  if (!ps.ok) { console.log('no solve', sc.stars.length); continue; }
  const s = solveShot(ps, sc.stars, sc.upDev, sc.ctx, catalog.stars, { blend: catalog.blend });
  const e = A.geodesicKm(lat, lon, s.lat, s.lon) * 1000; errs.push(e);
  if (e > 1) console.log("big", e.toFixed(1), "pairs", ps.pairs.length, "rms", ps.rmsPx.toFixed(3), "f", ps.cam.f.toFixed(1), "k1", ps.cam.k1.toFixed(4), "axisAlt", (s.axisAlt*A.R2D).toFixed(1), "lat", (lat*A.R2D).toFixed(1), "minAlt", Math.min(...ps.pairs.map(p=>Math.asin(A.dot(A.starApparent(catalog.stars[p.cat], sc.ctx), sc.frame.U))*A.R2D)).toFixed(1));
}
console.log('n', errs.length, 'median m', pct(errs, 0.5).toFixed(3), 'max m', Math.max(...errs).toFixed(3));
