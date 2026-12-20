/* From star directions and "up" to latitude and longitude.

   SHOT    one picture: plate solution R (camera -> sky), the up vector the
           phone measured (device frame), the time. The zenith in the sky is
           Z = R * M * up, with M the fixed device-to-camera flip. Latitude is
           the declination of Z; longitude is its right ascension minus the
           Greenwich sidereal time. Refraction and the observer's diurnal
           aberration both depend on where the zenith is, so the stars are
           corrected for the current estimate and the rotation refitted, three
           times.

   SESSION several shots at one place. Each phone reads "up" with an unknown
           fixed tilt error e (a small rotation of the device frame: sensor
           bias plus camera-to-sensor misalignment). Unknowns: lat, lon, e.
           Least squares over all shots, with a prior on e. One shot cannot
           separate e from position, which is why a single uncalibrated shot
           is only good to about the phone's tilt error (1 deg = 111 km).
           Turning the phone 180 deg about the vertical between shots flips
           the effect of e on the sky, so the average cancels it: the same
           "two faces" trick a surveyor's theodolite uses.

   ALTITUDES typed in, or measured by aiming: each gives a circle on the
           Earth; least squares finds where they meet. */

import * as A from './astro.js';
import { refineRotationOnly, refine, solveLin, smallRot, rayToPixel } from './solve.js';

const { D2R, R2D, dot, cross, norm, add, sub, scale, mxv, mtxv } = A;

/* device frame (W3C: x right, y up the screen, z out of the screen) to the
   camera frame used by the solver (X right, Y down, Z out of the lens). */
export const devToCam = v => [v[0], -v[1], -v[2]];
export const camToDev = v => [v[0], -v[1], -v[2]];

/* "up" in the device frame from deviceorientation beta, gamma (degrees). */
export function upFromOrientation(betaDeg, gammaDeg) {
  const b = betaDeg * D2R, g = gammaDeg * D2R;
  return [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
}

/* Bend a star toward the zenith by refraction, and add diurnal aberration. */
function observedVector(v, Zsky, frame, rc) {
  let w = frame ? A.diurnalAberration(v, frame) : v;
  if (!Zsky || !rc || rc.P <= 0) return w;
  const h = Math.asin(Math.max(-1, Math.min(1, dot(w, Zsky))));
  if (h < -0.02) return w;
  const R = A.refractionFromTrue(h, rc);
  const t = sub(Zsky, scale(w, dot(w, Zsky))), tl = Math.hypot(...t);
  if (tl < 1e-12) return w;
  return norm(add(scale(w, Math.cos(R)), scale(t, Math.sin(R) / tl)));
}

/* One shot.
   plate: result of plateSolve on catalogue vectors `vecs` (any frame that is
   a rotation of the apparent frame, e.g. J2000) ; stars: image stars;
   upDev: unit "up" in the device frame; ctx: makeContext(time);
   catalogue: the star list; opts.weather {P, T}. */
export function solveShot(plate, stars, upDev, ctx, catalogue, opts = {}) {
  plate = { ...plate };
  const rc = A.refco(opts.P ?? 1010, opts.T ?? 25, opts.RH ?? 0.6);
  // keep blended doubles out of the precise fit when there are enough others
  let pairs = plate.pairs.filter(p => p.confirmed);
  if (pairs.length < 6) pairs = plate.pairs.filter(p => !p.ambiguous);
  if (pairs.length < 4) pairs = plate.pairs;
  if (opts.blend) { const clean = pairs.filter(p => !opts.blend[p.cat]); if (clean.length >= 8) pairs = clean; }
  plate = { ...plate, pairs };
  // apparent geocentric vectors for the matched stars only
  const app = new Float64Array(catalogue.length * 3);
  for (const p of plate.pairs) app.set(A.starApparent(catalogue[p.cat], ctx), 3 * p.cat);
  // the index was built on J2000 vectors: start from the frame-rotated R
  let R = A.mxm(ctx.npb, plate.R);
  let cam = plate.cam;
  const Zcam = norm(devToCam(upDev));
  let lat = 0, lon = 0, Zsky = null, frame = null;
  const obs = new Float64Array(app.length);
  // focal length and distortion are refitted every pass: the plate solve's
  // focal length has soaked up refraction (a radial squeeze toward the
  // zenith), and leaving it would tilt the zenith
  for (let it = 0; it < 6; it++) {
    for (const p of plate.pairs) {
      const v = [app[3 * p.cat], app[3 * p.cat + 1], app[3 * p.cat + 2]];
      obs.set(observedVector(v, Zsky, frame, rc), 3 * p.cat);
    }
    if (plate.pairs.length >= 12 && !opts.fixCamera) { const f = refine(stars, plate.pairs, R, cam, { vecs: obs }, 6); R = f.R; cam = f.cam; }
    else R = refineRotationOnly(stars, plate.pairs, R, cam, obs);
    // drop matches that sit far off the fit (a wrong neighbour, a blend)
    if (it >= 1 && plate.pairs.length > 10) {
      const res = plate.pairs.map(p => {
        const q = rayToPixel(mtxv(R, [obs[3 * p.cat], obs[3 * p.cat + 1], obs[3 * p.cat + 2]]), cam);
        return q ? Math.hypot(q[0] - stars[p.img].x, q[1] - stars[p.img].y) : 1e9;
      });
      const med = [...res].sort((a, b) => a - b)[res.length >> 1];
      const keep = plate.pairs.filter((p, i) => res[i] < Math.max(4 * 1.4826 * med, 0.5));
      if (keep.length >= 8 && keep.length < plate.pairs.length) plate = { ...plate, pairs: keep };
    }
    Zsky = norm(mxv(R, Zcam));
    [lat, lon] = A.latLonFromZenith(Zsky, ctx);
    frame = A.enu(lat, lon, ctx);
  }
  // camera axis: where it pointed
  const axis = norm(mxv(R, [0, 0, 1]));
  const aa = A.altAz(axis, frame);
  return { lat, lon, Zsky, Zcam, R, cam, ctx, axisAlt: aa[0], axisAz: aa[1], frame, refco: rc, pairs: plate.pairs, obsVecs: obs };
}

/* ------------------------------------------------------------ several shots, unknown tilt error */
/* shots: [{R (camera->apparent sky, after solveShot), upDev, ctx, sigma (rad, noise of this shot's up)}]
   prior: {e: [ex,ey,ez] (rad), sigma (rad per axis): a fixed turn between the
   camera and the accelerometer; b: [bx,by,bz] (g), sigmaB (g per axis): a
   fixed accelerometer bias, ADDED to the true gravity reading}.
   A turn and a bias look alike while the phone keeps one tilt; they part
   when it is held at different tilts, so both are solved for, each held to
   its prior. Returns lat, lon, the estimates, and the covariance. */
export function solveSession(shots, prior = {}) {
  const pe = prior.e ?? [0, 0, 0], se = prior.sigma ?? 1 * D2R;
  const pb = prior.b ?? [0, 0, 0], sb = prior.sigmaB ?? 0.03;
  const zenOf = (s, e, b) => norm(mxv(s.R, devToCam(rotDev(norm(sub(s.upDev, b)), e))));
  // start: average of the single-shot answers
  let lat = 0, lon = 0;
  {
    let sx = 0, sy = 0, sz = 0;
    for (const s of shots) { const [la, lo] = A.latLonFromZenith(zenOf(s, pe, pb), s.ctx); sx += Math.cos(la) * Math.cos(lo); sy += Math.cos(la) * Math.sin(lo); sz += Math.sin(la); }
    lat = Math.atan2(sz, Math.hypot(sx, sy)); lon = Math.atan2(sy, sx);
  }
  let x = [lat, lon, ...pe, ...pb];
  const resid = x => {
    const r = [];
    const e = [x[2], x[3], x[4]], b = [x[5], x[6], x[7]];
    for (const s of shots) {
      const fr = A.enu(x[0], x[1], s.ctx);
      const Z = zenOf(s, e, b);
      r.push(dot(Z, fr.N) / s.sigma, dot(Z, fr.E) / s.sigma);
    }
    for (let k = 0; k < 3; k++) r.push((e[k] - pe[k]) / se);
    for (let k = 0; k < 3; k++) r.push((b[k] - pb[k]) / sb);
    return r;
  };
  let JTJ;
  for (let it = 0; it < 15; it++) {
    const r0 = resid(x), h = 1e-7;
    const J = x.map((_, k) => { const y = x.slice(); y[k] += h; return resid(y).map((v, i) => (v - r0[i]) / h); });
    JTJ = x.map((_, a) => x.map((_, b) => J[a].reduce((s, v, i) => s + v * J[b][i], 0)));
    const g = x.map((_, a) => -J[a].reduce((s, v, i) => s + v * r0[i], 0));
    const d = solveLin(JTJ, g); if (!d) break;
    x = x.map((v, k) => v + d[k]);
    if (Math.hypot(...d) < 1e-12) break;
  }
  const cov = x.map((_, i) => solveLin(JTJ, x.map((_, j) => (i === j ? 1 : 0))));
  const R_E = A.EARTH_R_KM;
  const sN = Math.sqrt(cov[0][0]) * R_E, sE = Math.sqrt(cov[1][1]) * Math.cos(x[0]) * R_E;
  const chi2 = resid(x).slice(0, 2 * shots.length).reduce((s, v) => s + v * v, 0);
  return { lat: x[0], lon: A.wrapPi(x[1]), tilt: [x[2], x[3], x[4]], bias: [x[5], x[6], x[7]], cov, sigmaNkm: sN, sigmaEkm: sE, sigmaKm: Math.hypot(sN, sE) / Math.SQRT2, chi2, dof: 2 * shots.length - 2 };
}
/* rotate a device-frame vector by a small rotation e (radians) */
export function rotDev(v, e) {
  const [a, b, c] = e;
  const t = Math.hypot(a, b, c);
  if (t < 1e-15) return v;
  const k = [a / t, b / t, c / t], ct = Math.cos(t), st = Math.sin(t);
  return add(add(scale(v, ct), scale(cross(k, v), st)), scale(k, dot(k, v) * (1 - ct)));
}

/* ------------------------------------------------------------ altitudes */
/* obs: [{ctx, v (apparent geocentric vector of the star, or planet), hObs (apparent altitude, rad), sigma (rad)}]
   weather {P, T}. Returns the best place and, for two stars, the mirror place. */
export function solveAltitudes(obs, weather = {}) {
  const rc = A.refco(weather.P ?? 1010, weather.T ?? 25, 0.6);
  const hTrue = obs.map(o => A.trueFromApparent(o.hObs, rc));
  const res = (la, lo) => obs.map((o, i) => {
    const fr = A.enu(la, lo, o.ctx);
    return (A.altAz(o.v, fr)[0] - hTrue[i]) / o.sigma;
  });
  const cost = (la, lo) => res(la, lo).reduce((s, v) => s + v * v, 0);
  // coarse search on a 2-degree grid
  const cands = [];
  for (let la = -89; la <= 89; la += 2) for (let lo = -179; lo <= 179; lo += 2 / Math.max(Math.cos(la * D2R), 0.05)) cands.push([cost(la * D2R, lo * D2R), la * D2R, lo * D2R]);
  cands.sort((a, b) => a[0] - b[0]);
  const polish = (la, lo) => {
    let x = [la, lo];
    for (let it = 0; it < 30; it++) {
      const r0 = res(x[0], x[1]), h = 1e-7;
      const J = [0, 1].map(k => { const y = x.slice(); y[k] += h; return res(y[0], y[1]).map((v, i) => (v - r0[i]) / h); });
      const JTJ = [[0, 1].map(b => J[0].reduce((s, v, i) => s + v * J[b][i], 0)), [0, 1].map(b => J[1].reduce((s, v, i) => s + v * J[b][i], 0))];
      JTJ[0][0] += 1e-9; JTJ[1][1] += 1e-9;
      const g = [0, 1].map(a => -J[a].reduce((s, v, i) => s + v * r0[i], 0));
      const d = solveLin(JTJ, g); if (!d) break;
      const step = Math.hypot(...d), lim = 0.2;
      if (step > lim) { d[0] *= lim / step; d[1] *= lim / step; }
      x = [Math.max(-Math.PI / 2, Math.min(Math.PI / 2, x[0] + d[0])), A.wrapPi(x[1] + d[1])];
      if (step < 1e-12) break;
      var cov = [0, 1].map(i => solveLin(JTJ, [0, 1].map(j => (i === j ? 1 : 0))));
    }
    return { lat: x[0], lon: x[1], cost: cost(x[0], x[1]), cov };
  };
  const sols = [];
  for (const c of cands.slice(0, 40)) {
    const s = polish(c[1], c[2]);
    if (!sols.some(t => A.distanceBearing(t.lat, t.lon, s.lat, s.lon).km < 20)) sols.push(s);
    if (sols.length >= 4) break;
  }
  sols.sort((a, b) => a.cost - b.cost);
  const best = sols[0];
  const R_E = A.EARTH_R_KM;
  if (best && best.cov) { best.sigmaNkm = Math.sqrt(Math.abs(best.cov[0][0])) * R_E; best.sigmaEkm = Math.sqrt(Math.abs(best.cov[1][1])) * Math.cos(best.lat) * R_E; }
  return { best, others: sols.slice(1).filter(s => s.cost < best.cost + 9), hTrue, onlyOneStar: obs.length < 2 };
}

/* Latitude from Polaris alone, for each possible hour angle: the student's
   formula phi = h - p cos(LHA) + (p^2/2) sin^2(LHA) tan(h). Without the
   longitude LHA is unknown, so the answer is a range of +-p. */
export function polarisLatitude(hTrue, polarisV, ctx, lonGuess = null) {
  const [ra, dec] = A.v2radec(polarisV);
  const p = Math.PI / 2 - dec;
  const f = lha => hTrue - p * Math.cos(lha) + 0.5 * p * p * Math.sin(lha) ** 2 * Math.tan(hTrue);
  if (lonGuess == null) return { min: hTrue - p, max: hTrue + p, p };
  const lha = A.wrap2pi(ctx.gast + lonGuess - ra);
  return { lat: f(lha), lha, p, ra, dec };
}

/* ------------------------------------------------------------ aiming at a star */
/* The phone's sighting axis in the device frame: the back camera looks along
   -z; sighting along the top edge uses +y. Apparent altitude of the axis: */
export function axisAltitude(upDev, axisDev = [0, 0, -1]) {
  return Math.asin(Math.max(-1, Math.min(1, dot(norm(upDev), norm(axisDev)))));
}
