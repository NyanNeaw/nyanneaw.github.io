/* Make a synthetic night-sky "photo" (a list of star positions) for a known
   place, time and phone pose. Used by the accuracy simulator in the app and
   by every benchmark in star-nav-lab. Nothing made here is ever shown as a
   real measurement. */

import * as A from './astro.js';
import { rayToPixel } from './solve.js';
import { camToDev } from './locate.js';

const { D2R, dot, cross, norm, add, sub, scale, mtxv } = A;

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  r.gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  return r;
}

/* camera -> sky rotation for a camera pointing at (alt, az) with the image
   "up" turned by roll from the vertical */
export function cameraAttitude(frame, altRad, azRad, rollRad) {
  const dir = (h, a) => add(add(scale(frame.N, Math.cos(h) * Math.cos(a)), scale(frame.E, Math.cos(h) * Math.sin(a))), scale(frame.U, Math.sin(h)));
  const Z = dir(altRad, azRad);
  let ref = sub(frame.U, scale(Z, dot(frame.U, Z)));
  if (Math.hypot(...ref) < 1e-6) ref = sub(frame.N, scale(Z, dot(frame.N, Z)));
  let Yd = scale(norm(ref), -1);                     // image down = away from the zenith
  Yd = add(scale(Yd, Math.cos(rollRad)), scale(cross(Z, Yd), Math.sin(rollRad)));
  const X = cross(Yd, Z);
  return [[X[0], Yd[0], Z[0]], [X[1], Yd[1], Z[1]], [X[2], Yd[2], Z[2]]];
}

/* opts: lat, lon (rad), utcMs, eop, stars (catalogue), alt, az, roll (rad),
   W, H, f, k1, magLimit, centroidPx, magNoise, dropFrac, fakes, cover
   ('half' | 0..1 fraction), weather {P,T}, seed */
export function makeScene(o) {
  const r = rng(o.seed || 1);
  const ctx = o.ctx || A.makeContext(o.utcMs, o.eop);
  const frame = A.enu(o.lat, o.lon, ctx);
  const Rcs = cameraAttitude(frame, o.alt, o.az, o.roll || 0);
  const cam = { f: o.f, cx: (o.W - 1) / 2, cy: (o.H - 1) / 2, k1: o.k1 || 0 };
  const rc = A.refco(o.weather?.P ?? 1010, o.weather?.T ?? 25, 0.6);
  const img = [];
  const axis = [Rcs[0][2], Rcs[1][2], Rcs[2][2]];
  const cosHalf = Math.cos(Math.atan(Math.hypot(o.W, o.H) / 2 / o.f) + 0.02);
  for (let i = 0; i < o.stars.length; i++) {
    const s = o.stars[i];
    if (s[6] > (o.magLimit ?? 5)) continue;
    let v = A.starApparent(s, ctx);
    if (dot(v, axis) < cosHalf) continue;
    v = A.diurnalAberration(v, frame);
    const h = Math.asin(dot(v, frame.U));
    if (h < (o.minAlt ?? 3 * D2R)) continue;
    const R = A.refractionFromTrue(h, rc), t = sub(frame.U, scale(v, dot(v, frame.U)));
    const vo = norm(add(scale(v, Math.cos(R)), scale(t, Math.sin(R) / Math.hypot(...t))));
    const p = rayToPixel(mtxv(Rcs, vo), cam);
    if (!p || p[0] < 0 || p[1] < 0 || p[0] >= o.W || p[1] >= o.H) continue;
    if (r() < (o.dropFrac ?? 0)) continue;
    const sig = o.centroidPx ?? 0;
    img.push({ x: p[0] + sig * r.gauss(), y: p[1] + sig * r.gauss(), flux: Math.pow(10, -0.4 * (s[6] + (o.magNoise ?? 0) * r.gauss())), hip: s[0], cat: i });
  }
  for (let k = 0; k < (o.fakes ?? 0); k++) img.push({ x: r() * o.W, y: r() * o.H, flux: Math.pow(10, -0.4 * (1 + 4 * r())), hip: 0, cat: -1 });
  let vis = img;
  if (o.cover === 'half' || (typeof o.cover === 'number' && o.cover > 0)) {
    // a random straight edge (cloud bank, roof, tree line) covering the given fraction
    const frac = o.cover === 'half' ? 0.5 : o.cover;
    const ang = r() * 2 * Math.PI, nx = Math.cos(ang), ny = Math.sin(ang);
    const proj = [];
    for (let y = 0; y < o.H; y += 16) for (let x = 0; x < o.W; x += 16) proj.push((x - o.W / 2) * nx + (y - o.H / 2) * ny);
    proj.sort((a, b) => a - b);
    const cut = proj[Math.floor(frac * proj.length)];
    vis = img.filter(s => (s.x - o.W / 2) * nx + (s.y - o.H / 2) * ny > cut);
  }
  vis.sort((a, b) => b.flux - a.flux);
  const upDev = norm(camToDev(mtxv(Rcs, frame.U)));
  return { stars: vis, upDev, Rcs, cam, ctx, frame, truth: { lat: o.lat, lon: o.lon } };
}
