// The worked example in MATH_TH.md, printed straight from hand.js so the
// document and the app cannot disagree. SIMULATED: the altitudes are what
// an observer at Loei (17.49 N, 101.72 E) would see on 16 Sep 2025 at
// 21:21 UTC+7, computed, not measured.
//   node hand_example.mjs > ../results/hand_example.json
import * as A from '../../public/star-nav/js/astro.js';
import { twoStar, polarisPlusStar, destination, tableFor, pickPair } from '../../public/star-nav/js/hand.js';
import { starLabel } from '../../public/star-nav/js/catalog.js';
import { catalog, eop } from './lib.mjs';
const utcMs = Date.UTC(2025, 8, 16, 14, 21, 0);
const ctx = A.makeContext(utcMs, eop), lat = 17.49 * A.D2R, lon = 101.72 * A.D2R, fr = A.enu(lat, lon, ctx);
const idx = catalog.stars.map((s, i) => i).filter(i => catalog.stars[i][6] <= 1.5 && catalog.stars[i][8]);
const cands = idx.map(i => { const v = A.starApparent(catalog.stars[i], ctx); const [h, az] = A.altAz(v, fr); return { i, v, altDeg: h * A.R2D, azDeg: az * A.R2D, mag: catalog.stars[i][6], name: starLabel(catalog.stars[i]) }; });
const pick = pickPair(cands);
const w = { P: 1010, T: 25 };
const tab = tableFor(pick.pair.map(c => c.v), lat, lon, ctx, w).map((r, k) => ({ ...r, name: pick.pair[k].name }));
const inp = { utcMs, dut1: +ctx.dut1.toFixed(2), ...w, leftOf: pick.leftOf, stars: tab };
const two = twoStar(inp);
const pv = A.starApparent(catalog.stars[catalog.byHip.get(11767)], ctx);
const side = cands.filter(c => c.altDeg > 20 && c.altDeg < 70 && Math.abs(Math.sin(c.azDeg * A.D2R)) > 0.7).sort((a, b) => a.mag - b.mag)[0];
const tp = tableFor([pv, side.v], lat, lon, ctx, w).map((r, k) => ({ ...r, name: k ? side.name : 'Polaris' }));
const pol = polarisPlusStar({ utcMs, dut1: inp.dut1, ...w, stars: tp });
const dest = destination({ lat: two.lat, lon: two.lon }, { lat: 13.7563, lon: 100.5018 });
const km = (a, b) => A.geodesicKm(a.lat * A.D2R, a.lon * A.D2R, b.lat * A.D2R, b.lon * A.D2R);
const truth = { lat: 17.49, lon: 101.72 };
console.log(JSON.stringify({ simulated: true, inputTwo: inp, azimuths: pick.pair.map(c => +c.azDeg.toFixed(2)), two: { lat: two.lat, lon: two.lon, kmFromTruth: km(two, truth), steps: two.steps },
  inputPolaris: tp, polaris: { lat: pol.lat, lon: pol.lon, kmFromTruth: km(pol, truth), steps: pol.steps }, dest: { km: dest.km, bearing: dest.bearing, steps: dest.steps },
  eqeqSec: ctx.eqeq * A.R2D * 240, gmstExactDeg: ctx.gmst * A.R2D }, null, 1));
