import * as A from '../../public/star-nav/js/astro.js';
import { plateSolve } from '../../public/star-nav/js/solve.js';
import { makeScene, rng } from '../../public/star-nav/js/synth.js';
import { catalog, eop } from './lib.mjs';
import fs from 'node:fs';
const SEED = +(process.argv[2] || 2), NN = +(process.argv[3] || 1000);
const d = JSON.parse(fs.readFileSync(`../results/bench_id_main_half_${SEED}.json`));
const bad = new Set(d.trials.filter(t => t.answered && !t.correct).map(t => t.i));
const sc0 = { W: 1512, H: 2016, fov: [70, 86], mag: [3.0, 5.5], cover: 'half', fakes: [0, 6] };
const seed = SEED, r = rng(seed * 7919 + 13);
for (let i = 0; i < NN; i++) {
  const fov = (sc0.fov[0] + r() * (sc0.fov[1] - sc0.fov[0])) * A.D2R; const f = Math.hypot(sc0.W, sc0.H) / 2 / Math.tan(fov / 2);
  const lat = Math.asin(2 * r() - 1), lon = (2 * r() - 1) * Math.PI;
  const utcMs = Date.UTC(2000, 0, 1) + r() * (Date.UTC(2050, 11, 31) - Date.UTC(2000, 0, 1));
  const alt = Math.asin(Math.sin(20 * A.D2R) + r() * (1 - Math.sin(20 * A.D2R)));
  const mag = sc0.mag[0] + r() * (sc0.mag[1] - sc0.mag[0]);
  const az = r() * 2 * Math.PI, roll = (r() - 0.5) * 2 * Math.PI, k1 = 0.02 * r.gauss(), fakes = Math.floor(sc0.fakes[0] + r() * (sc0.fakes[1] - sc0.fakes[0] + 1));
  if (!bad.has(i)) continue;
  const sc = makeScene({ lat, lon, utcMs, eop, stars: catalog.stars, alt, az, roll, W: sc0.W, H: sc0.H, f, k1, magLimit: mag, centroidPx: 0.4, magNoise: 0.3, dropFrac: 0.1, fakes, cover: sc0.cover, minAlt: 10 * A.D2R, seed: i * 31 + seed });
  let stars = []; for (const s of sc.stars) { const t = stars.find(q => (q.x - s.x) ** 2 + (q.y - s.y) ** 2 < 4); if (t) { const w = t.flux + s.flux; t.x = (t.x * t.flux + s.x * s.flux) / w; t.y = (t.y * t.flux + s.y * s.flux) / w; t.flux = w; } else stars.push({ ...s }); }
  stars.sort((a, b) => b.flux - a.flux);
  const res = plateSolve(stars, sc0.W, sc0.H, catalog.index, { budgetMs: 1000, debug: false, noRescue: !!process.env.NORESCUE });
  console.log('#', i, 'nImg', stars.length, 'nTrue', stars.filter(s=>s.cat>=0).length, 'pairs', res.pairs.length, 'q', res.quality?.toFixed(2), 'f', res.cam.f.toFixed(0), 'trueF', f.toFixed(0), 'k1', res.cam.k1.toFixed(3), 'trueK1', k1.toFixed(3), 'lo', res.logOdds.toFixed(1), 'rad', res.matchRadius?.toFixed(2), 'nProj', res.nProj, 'mag', mag.toFixed(2), 'fakes', fakes);
  for (const p of res.pairs.filter(p => p.confirmed)) {
    const s = stars[p.img];
    if (s.cat === p.cat) continue;
    const sep = s.cat >= 0 ? A.angle([catalog.vecs[3*s.cat],catalog.vecs[3*s.cat+1],catalog.vecs[3*s.cat+2]],[catalog.vecs[3*p.cat],catalog.vecs[3*p.cat+1],catalog.vecs[3*p.cat+2]])*A.R2D*3600 : -1;
    console.log(i, 'img cat', s.cat, s.cat>=0?catalog.mags[s.cat]:'fake', '-> matched', p.cat, catalog.mags[p.cat], 'sep"', sep.toFixed(0), 'resid px', Math.hypot(p.dx,p.dy).toFixed(2), 'f', f.toFixed(0), 'pxscale"', (206265/f).toFixed(0), 'blend', catalog.blend[p.cat], s.cat>=0?catalog.blend[s.cat]:'');
  }
}
