// Goal 2: is the star identification right 99.9% of the time, in under 1 s,
// with half the sky covered?  SIMULATED images (star lists), not real photos.
//   node bench_id.mjs SCENARIO N SEED  ->  ../results/bench_id_SCENARIO.json
import * as A from '../../public/star-nav/js/astro.js';
import { plateSolve } from '../../public/star-nav/js/solve.js';
import { makeScene, rng } from '../../public/star-nav/js/synth.js';
import { catalog, eop, save, pct } from './lib.mjs';

const SCEN = {
  // iPhone 1x camera (24-26 mm, 79-84 deg diagonal), photo processed at 1512x2016
  main_half: { W: 1512, H: 2016, fov: [70, 86], mag: [3.0, 5.5], cover: 'half', fakes: [0, 6] },
  main_full: { W: 1512, H: 2016, fov: [70, 86], mag: [3.0, 5.5], cover: 0, fakes: [0, 6] },
  tele_half: { W: 1512, H: 2016, fov: [25, 40], mag: [3.5, 6.0], cover: 'half', fakes: [0, 4] },
  video_half: { W: 720, H: 1280, fov: [60, 75], mag: [2.0, 4.0], cover: 'half', fakes: [0, 4], centroid: 0.6 },
  no_stars: { W: 1512, H: 2016, fov: [70, 86], noStars: true },
};
const [name = 'main_half', N = 1000, seed = 1] = process.argv.slice(2);
const sc0 = SCEN[name], r = rng(+seed * 7919 + 13);
catalog.index;
const out = { scenario: name, settings: sc0, budgetMs: +(process.env.BUDGET || 750), simulated: true, trials: [], note: 'SIMULATED star lists from the catalogue; not real photographs' };
const blendOK = (a, b) => a === b || (catalog.blend[a] && catalog.blend[b] && A.angle([catalog.vecs[3*a],catalog.vecs[3*a+1],catalog.vecs[3*a+2]],[catalog.vecs[3*b],catalog.vecs[3*b+1],catalog.vecs[3*b+2]]) < 130 * A.AS2R);
for (let i = 0; i < +N; i++) {
  const fov = (sc0.fov[0] + r() * (sc0.fov[1] - sc0.fov[0])) * A.D2R;
  const f = Math.hypot(sc0.W, sc0.H) / 2 / Math.tan(fov / 2);
  const lat = Math.asin(2 * r() - 1), lon = (2 * r() - 1) * Math.PI;
  const utcMs = Date.UTC(2000, 0, 1) + r() * (Date.UTC(2050, 11, 31) - Date.UTC(2000, 0, 1));
  const alt = Math.asin(Math.sin(20 * A.D2R) + r() * (1 - Math.sin(20 * A.D2R)));   // uniform over the sky above 20 deg
  let stars, nTrue = 0;
  if (sc0.noStars) {
    stars = []; const n = 10 + Math.floor(r() * 60);
    for (let k = 0; k < n; k++) stars.push({ x: r() * sc0.W, y: r() * sc0.H, flux: Math.pow(10, -0.4 * (r() * 5)), cat: -1 });
    stars.sort((a, b) => b.flux - a.flux);
  } else {
    const mag = sc0.mag[0] + r() * (sc0.mag[1] - sc0.mag[0]);
    const sc = makeScene({ lat, lon, utcMs, eop, stars: catalog.stars, alt, az: r() * 2 * Math.PI, roll: (r() - 0.5) * 2 * Math.PI,
      W: sc0.W, H: sc0.H, f, k1: 0.02 * r.gauss(), magLimit: mag, centroidPx: sc0.centroid ?? 0.4, magNoise: 0.3, dropFrac: 0.1,
      fakes: Math.floor(sc0.fakes[0] + r() * (sc0.fakes[1] - sc0.fakes[0] + 1)), cover: sc0.cover, minAlt: 10 * A.D2R, seed: i * 31 + +seed });
    // points closer than 2 px are one blob to the detector
    stars = [];
    for (const s of sc.stars) {
      const t = stars.find(q => (q.x - s.x) ** 2 + (q.y - s.y) ** 2 < 4);
      if (t) { const w = t.flux + s.flux; t.x = (t.x * t.flux + s.x * s.flux) / w; t.y = (t.y * t.flux + s.y * s.flux) / w; t.flux = w; }
      else stars.push({ ...s });
    }
    stars.sort((a, b) => b.flux - a.flux);
    nTrue = stars.filter(s => s.cat >= 0).length;
    var Rtrue = sc.Rcs, ctx = sc.ctx;
  }
  const t0 = performance.now();
  const res = plateSolve(stars, sc0.W, sc0.H, catalog.index, { budgetMs: +(process.env.BUDGET || 750) });
  const ms = performance.now() - t0;
  const rec = { i, ms: +ms.toFixed(1), nImg: stars.length, nTrue, answered: !!res.ok };
  if (res.ok) {
    if (sc0.noStars) { rec.correct = false; rec.wrongLabels = res.pairs.length; }
    else {
      const Rapp = A.mxm(ctx.npb, res.R);
      rec.axisErrDeg = +(A.angle([Rapp[0][2], Rapp[1][2], Rapp[2][2]], [Rtrue[0][2], Rtrue[1][2], Rtrue[2][2]]) * A.R2D).toFixed(4);
      const named = res.pairs.filter(p => p.confirmed);
      rec.labels = named.length; rec.ambiguous = res.pairs.filter(p => p.ambiguous).length; rec.unnamed = res.pairs.length - named.length;
      rec.wrongLabels = named.filter(p => !(stars[p.img].cat >= 0 && blendOK(stars[p.img].cat, p.cat))).length;
      rec.correct = rec.wrongLabels === 0 && rec.axisErrDeg < 1;
      rec.log10Odds = +res.logOdds.toFixed(1);
    }
  }
  out.trials.push(rec);
}
const T = out.trials, ans = T.filter(t => t.answered);
const amb = ans.reduce((s, t) => s + (t.ambiguous || 0), 0);
const corr = ans.filter(t => t.correct).length, labels = ans.reduce((s, t) => s + (t.labels || 0), 0), wrongL = ans.reduce((s, t) => s + (t.wrongLabels || 0), 0);
const ms = T.map(t => t.ms);
const byStars = {};
for (const [lo, hi] of [[0, 5], [6, 9], [10, 14], [15, 24], [25, 1e9]]) {
  const g = T.filter(t => t.nTrue >= lo && t.nTrue <= hi); if (!g.length) continue;
  const ga = g.filter(t => t.answered);
  byStars[`${lo}-${hi === 1e9 ? '+' : hi}`] = { n: g.length, answered: ga.length, correct: ga.filter(t => t.correct).length };
}
out.summary = {
  n: T.length, answered: ans.length, answerRate: ans.length / T.length,
  correctOfAnswered: ans.length ? corr / ans.length : null, wrongAnswers: ans.length - corr,
  labelAccuracy: labels ? 1 - wrongL / labels : null, labels, wrongLabels: wrongL, ambiguousNamedAsBoth: amb,
  msMedian: pct(ms, 0.5), msP99: pct(ms, 0.99), msMax: Math.max(...ms), over1s: ms.filter(m => m > 1000).length,
  answeredMsP99: ans.length ? pct(ans.map(t => t.ms), 0.99) : null,
  byVisibleStars: byStars,
};
save(`bench_id_${name}_${seed}.json`, out);
console.log(name, seed, JSON.stringify(out.summary));
