// Dump the app engine's numbers for random cases, for astropy_check.py.
// node dump_engine.mjs > ../results/engine_cases.json
import fs from 'node:fs';
import * as A from '../../public/star-nav/js/astro.js';
const root = new URL('../../public/star-nav/data/', import.meta.url);
const stars = JSON.parse(fs.readFileSync(new URL('stars.json', root))).stars;
const eop = JSON.parse(fs.readFileSync(new URL('eop.json', root)));
let seed = 20250916; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const t0 = Date.UTC(2000, 0, 1), t1 = Date.UTC(2050, 11, 31), tm = Date.UTC(2026, 10, 30);
const out = { tete: [], altaz: [], gast: [], planets: [], zenith: [] };
for (let i = 0; i < 3000; i++) {           // apparent place, 2000-2050
  const s = stars[Math.floor(rnd() * stars.length)], ms = Math.round(t0 + rnd() * (t1 - t0));
  const ctx = A.makeContext(ms, eop);
  const [ra, dec] = A.v2radec(A.starApparent(s, ctx));
  out.tete.push({ hip: s[0], ra0: s[1], dec0: s[2], pmra: s[3], pmdec: s[4], plx: s[5], ms, ra: ra * A.R2D, dec: dec * A.R2D });
}
for (let i = 0; i < 2000; i++) {           // alt/az inside the measured IERS range
  const ms = Math.round(t0 + rnd() * (tm - t0));
  const lat = Math.asin(2 * rnd() - 1), lon = (rnd() * 2 - 1) * Math.PI;
  const ctx = A.makeContext(ms, eop), fr = A.enu(lat, lon, ctx);
  // pick a star that is up
  let s, aa;
  for (let k = 0; k < 200; k++) { s = stars[Math.floor(rnd() * stars.length)]; aa = A.altAz(A.starApparent(s, ctx), fr); if (aa[0] > 5 * A.D2R) break; }
  const rc = A.refco(1010, 15, 0.5, 0.55);
  const app = aa[0] + A.refractionFromTrue(aa[0], rc);
  out.altaz.push({ hip: s[0], ra0: s[1], dec0: s[2], pmra: s[3], pmdec: s[4], plx: s[5], ms, lat: lat * A.R2D, lon: lon * A.R2D, alt: aa[0] * A.R2D, az: aa[1] * A.R2D, altRefr: app * A.R2D, dut1: ctx.dut1 });
  out.gast.push({ ms, dut1: ctx.dut1, gast: ctx.gast * A.R2D, gmstSimple: A.gmstSimpleDeg(ctx.jdUT1), gmst: ctx.gmst * A.R2D });
}
for (let i = 0; i < 400; i++) {            // planets 2000-2050
  const ms = Math.round(t0 + rnd() * (t1 - t0)), ctx = A.makeContext(ms, eop);
  for (const p of A.planetsApparent(ctx)) { const [ra, dec] = A.v2radec(p.v); out.planets.push({ ms, name: p.name, ra: ra * A.R2D, dec: dec * A.R2D }); }
}
for (let i = 0; i < 1000; i++) {           // zenith -> lat/lon, given astropy's zenith (filled in python)
  const ms = Math.round(t0 + rnd() * (tm - t0));
  out.zenith.push({ ms, lat: Math.asin(2 * rnd() - 1) * A.R2D, lon: (rnd() * 2 - 1) * 180 });
}
console.log(JSON.stringify(out));
