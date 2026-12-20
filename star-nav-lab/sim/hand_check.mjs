// Goal 5 (the arithmetic half): does the hand method, rounded the way the
// student writes numbers down, land within 1 km of the app's answer?
// SIMULATED skies from the catalogue. Whether a person finishes in
// 10 minutes is a human test (TESTS.md), not something code can show.
//   node hand_check.mjs N SEED  ->  ../results/hand_check.json
import * as A from '../../public/star-nav/js/astro.js';
import { solveAltitudes } from '../../public/star-nav/js/locate.js';
import { twoStar, polarisPlusStar, tableFor, pickPair, destination } from '../../public/star-nav/js/hand.js';
import { rng } from '../../public/star-nav/js/synth.js';
import { catalog, eop, save, pct } from './lib.mjs';
import { starLabel } from '../../public/star-nav/js/catalog.js';

const [N = 2000, SEED = 1] = process.argv.slice(2).map(Number);
const r = rng(SEED * 101 + 7);
const bright = catalog.stars.map((s, i) => ({ s, i })).filter(o => o.s[6] <= 2.5 && o.s[8]);
const polaris = catalog.stars.find(s => s[0] === 11767);
const weather = { P: 1010, T: 25 };
const km = (a, b) => A.geodesicKm(a.lat * A.D2R, a.lon * A.D2R, b.lat * A.D2R, b.lon * A.D2R);
const two = [], pol = [], dest = [];
let skipped = 0;
for (let n = 0; n < N; n++) {
  const lat = Math.asin(2 * r() - 1) * 0.94, lon = (2 * r() - 1) * Math.PI;   // |lat| < 85 deg
  const utcMs = Math.round((Date.UTC(2000, 0, 1) + r() * (Date.UTC(2050, 11, 31) - Date.UTC(2000, 0, 1))) / 1000) * 1000;
  const ctx = A.makeContext(utcMs, eop);
  const fr = A.enu(lat, lon, ctx);
  const cands = bright.map(o => {
    const v = A.starApparent(o.s, ctx); const [h, az] = A.altAz(v, fr);
    return { v, altDeg: h * A.R2D, azDeg: az * A.R2D, mag: o.s[6], name: starLabel(o.s) };
  });
  const pick = pickPair(cands);
  if (!pick) { skipped++; continue; }
  const dut1 = +ctx.dut1.toFixed(2);
  const tab = tableFor(pick.pair.map(c => c.v), lat, lon, ctx, weather);
  const inp = { utcMs, dut1, ...weather, leftOf: pick.leftOf, stars: tab };
  // the app's answer from exactly these rounded numbers
  const obs = tab.map((t, k) => ({ hObs: t.hApp * A.D2R, v: pick.pair[k].v, ctx, sigma: 1 }));
  const app = solveAltitudes(obs, weather);
  // two solutions mirror each other; the app picks the one matching the photo
  const appSols = [app.best, ...app.others].map(s => ({ lat: s.lat * A.R2D, lon: s.lon * A.R2D }));
  const truth = { lat: lat * A.R2D, lon: lon * A.R2D };
  const appAns = appSols.sort((a, b) => km(a, truth) - km(b, truth))[0];
  const hand = twoStar(inp, { round: true });
  const exact = twoStar(inp, { round: false });
  two.push({ kmHandApp: km(hand, appAns), kmHandTruth: km(hand, truth), kmExactApp: km(exact, appAns), kmAppTruth: km(appAns, truth),
    numbers: hand.steps.length, sinDaz: pick.sinDaz, stars: pick.pair.map(c => c.name), year: new Date(utcMs).getUTCFullYear(), latDeg: truth.lat });
  // destination: haversine vs the app's ellipsoid distance (same as the app shows)
  const to = { lat: truth.lat + (r() - 0.5) * 4, lon: truth.lon + (r() - 0.5) * 4 };
  const dh = destination(hand, to), da = A.distanceBearing(appAns.lat * A.D2R, appAns.lon * A.D2R, to.lat * A.D2R, to.lon * A.D2R);
  dest.push({ dKm: Math.abs(dh.km - da.km), dBrg: Math.abs(((dh.bearing - da.bearing * A.R2D) + 540) % 360 - 180), km: da.km });
  // Polaris + one star, northern sky only
  const pv = A.starApparent(polaris, ctx); const [hp] = A.altAz(pv, fr);
  const side = cands.filter(c => c.altDeg > 20 && c.altDeg < 70 && Math.abs(Math.sin(c.azDeg * A.D2R)) > 0.7).sort((a, b) => a.mag - b.mag)[0];
  if (hp * A.R2D > 5 && hp * A.R2D < 70 && side) {
    const tp = tableFor([pv, side.v], lat, lon, ctx, weather);
    const ph = polarisPlusStar({ utcMs, dut1, ...weather, stars: tp }, { round: true, lonGuess: Math.round(truth.lon + (r() - 0.5) * 20) });
    const obs2 = tp.map((t, k) => ({ hObs: t.hApp * A.D2R, v: [pv, side.v][k], ctx, sigma: 1 }));
    const a2 = solveAltitudes(obs2, weather);
    const a2s = [a2.best, ...a2.others].map(s => ({ lat: s.lat * A.R2D, lon: s.lon * A.R2D })).sort((a, b) => km(a, truth) - km(b, truth))[0];
    pol.push({ kmHandApp: km(ph, a2s), kmHandTruth: km(ph, truth), numbers: ph.steps.length });
  }
}
const sum = (arr, key) => {
  const v = arr.map(o => o[key]);
  return { n: v.length, median: pct(v, 0.5), p95: pct(v, 0.95), p99: pct(v, 0.99), max: Math.max(...v), over1km: v.filter(x => x > 1).length };
};
const out = {
  note: 'SIMULATED: random places (|lat| < 85) and times 2000-2050, stars from the catalogue. Measures arithmetic only; the 10-minute part needs people (TESTS.md).',
  settings: { N, SEED, decimals: 'angles 4 dp (deg), vector components 6 dp, hours 6 dp, refraction 2 dp (arcmin)', weather },
  skippedNoPair: skipped,
  twoStar: { handVsApp_km: sum(two, 'kmHandApp'), handUnroundedVsApp_km: sum(two, 'kmExactApp'), appVsTruth_km: sum(two, 'kmAppTruth'),
    numbersWritten: pct(two.map(t => t.numbers), 0.5), worst: [...two].sort((a, b) => b.kmHandApp - a.kmHandApp).slice(0, 5) },
  polarisPlusStar: { handVsApp_km: sum(pol, 'kmHandApp'), numbersWritten: pol.length ? pol[0].numbers : null },
  destination: { distanceDiff_km: sum(dest, 'dKm'), bearingDiff_deg: sum(dest, 'dBrg') },
};
save('hand_check.json', out);
console.log(JSON.stringify({ two: out.twoStar.handVsApp_km, raw: out.twoStar.handUnroundedVsApp_km, app: out.twoStar.appVsTruth_km, pol: out.polarisPlusStar.handVsApp_km, dest: out.destination, nums: out.twoStar.numbersWritten, skipped }, null, 1));
