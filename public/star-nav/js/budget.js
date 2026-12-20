/* Star Nav: the accuracy simulator. SIMULATED, never a measurement.

   One trial runs the app's own pipeline (scene -> plate solve -> solveShot ->
   solveSession) with every error the app cannot see injected: accelerometer
   bias, bias wander, white noise, camera-to-sensor misalignment, hand sway,
   frame/sensor timing, clock error, DUT1 error, unknown weather (refraction),
   centroid noise, and the deflection of the vertical (gravity is not the
   map's "up"). Shared by the in-app simulator and star-nav-lab/sim/error_budget.mjs. */
import * as A from './astro.js';
import { plateSolve } from './solve.js';
import { solveShot, solveSession, rotDev } from './locate.js';
import { makeScene } from './synth.js';

export const UG = 1e-6;   // micro-g as a fraction of g (= microradians of tilt)

export const BASE = {
  noiseDensity: 150,      // ug/sqrt(Hz), consumer MEMS accelerometer datasheets: 70-180
  biasFixed: 15000,       // ug per axis, 1 sigma: left after factory calibration (~0.9 deg)
  biasWander: 20,         // ug per axis between shots a minute or more apart
  misalign: 0.3,          // deg per axis, camera module vs accelerometer axes
  sway: 0,                // ug per axis: mean hand acceleration over one shot
  syncDeg: 0,             // deg per axis: pose change between frame and sensor window
  clockS: 0.1,            // s, phone clock error, one offset for the whole session
  dut1S: 0,               // s, extra DUT1 error (0 inside the IERS table, to Dec 2027)
  tempSigma: 8, presSigma: 12,   // C, hPa: real weather vs the 25 C / 1010 hPa assumed
  centroidPx: 0.15, magLimit: 5.0, k1: 0.01,
  W: 1512, H: 2016, f: 1400,     // iPhone 1x camera, processed size
  alt: 70, altJitter: 0.1, rollJitter: 0.1,   // deg
  faces: 8, turn: 180, secondsPerShot: 60,
  prior: 1, priorBias: 30000,     // deg, ug: session-solve priors
  dov: 'loei', place: 'loei',
};
const HAND = { rollJitter: 4, altJitter: 4, faces: 4, turn: 90, secondsPerShot: 3, sway: 700, syncDeg: 0.01, centroidPx: 0.35, magLimit: 4.0, alt: 65 };
export const SCEN = {
  stand: {},
  stand_nodov: { dov: 'none' },
  stand_loeigrid: { dov: 'loei-grid' },
  stand_thaigrid: { dov: 'thai-grid', place: 'thailand' },
  stand_land: { dov: 'land', place: 'random' },
  stand_single: { faces: 1, secondsPerShot: 600 },
  hand: { ...HAND },
  hand_loeigrid: { ...HAND, dov: 'loei-grid' },
  hand_land: { ...HAND, dov: 'land', place: 'random' },
  hand_single: { ...HAND, faces: 1 },
  hand_after2027: { ...HAND, dut1S: 0.5 },
};

/* dov: { land: {p: arcsec} quantiles, loei: [xi, eta], loeiGrid: [xi, eta] residual, thai: [[xi, eta], ...] residual samples } */
export function dovSampler(P, r, dov) {
  return () => {
    if (P.dov === 'none') return [0, 0];
    if (P.dov === 'loei') return dov.loei;
    if (P.dov === 'loei-grid') return dov.loeiGrid;
    if (P.dov === 'thai-grid') return dov.thai[Math.floor(r() * dov.thai.length)];
    const Q = dov.land, ps = Object.keys(Q).map(Number).sort((a, b) => a - b);
    const u = r() * 100; let m;
    if (u <= ps[0]) m = Q[ps[0]] * u / ps[0];
    else if (u >= ps[ps.length - 1]) m = Q[ps[ps.length - 1]];
    else for (let i = 1; i < ps.length; i++) if (u <= ps[i]) { m = Q[ps[i - 1]] + (Q[ps[i]] - Q[ps[i - 1]]) * (u - ps[i - 1]) / (ps[i] - ps[i - 1]); break; }
    const th = r() * 2 * Math.PI; return [m * Math.cos(th), m * Math.sin(th)];
  };
}

/* One simulated session. r: rng with .gauss; catalog: prepareCatalog(); eop. */
export function runTrial(P, r, n, { catalog, eop, dovSample }) {
  const g3 = s => [s * r.gauss(), s * r.gauss(), s * r.gauss()];
  let lat, lon;
  if (P.place === 'loei') { lat = 17.49 * A.D2R; lon = 101.72 * A.D2R; }
  else if (P.place === 'thailand') { lat = (6 + 14 * r()) * A.D2R; lon = (98 + 7 * r()) * A.D2R; }
  else { lat = Math.asin((2 * r() - 1) * Math.sin(60 * A.D2R)); lon = (2 * r() - 1) * Math.PI; }
  const t0 = Date.UTC(2000, 0, 1) + r() * (Date.UTC(2050, 11, 31) - Date.UTC(2000, 0, 1));
  const bias = g3(P.biasFixed * UG), mis = g3(P.misalign * A.D2R);
  const clockErr = P.clockS * r.gauss(), dut1Err = P.dut1S * r.gauss();
  const az0 = r() * 2 * Math.PI, roll0 = 0.3 * r.gauss();
  const shots = []; let failed = 0;
  for (let k = 0; k < P.faces; k++) {
    const utcMs = t0 + k * (P.secondsPerShot + 15) * 1000;
    const az = az0 + k * P.turn * A.D2R;
    const weather = { P: 1010 + P.presSigma * r.gauss(), T: 25 + P.tempSigma * r.gauss() };
    const sc = makeScene({ lat, lon, utcMs, eop, stars: catalog.stars, alt: (P.alt + P.altJitter * r.gauss()) * A.D2R, az, roll: roll0 + P.rollJitter * A.D2R * r.gauss(),
      W: P.W, H: P.H, f: P.f, k1: P.k1, magLimit: P.magLimit, centroidPx: P.centroidPx, magNoise: 0.2, minAlt: 8 * A.D2R, weather, seed: n * 101 + k + 1 });
    const ps = plateSolve(sc.stars, P.W, P.H, catalog.index, { budgetMs: 1000 });
    if (!ps.ok) { failed++; continue; }
    const white = P.noiseDensity * UG / Math.sqrt(2 * P.secondsPerShot);
    const e = [0, 1, 2].map(i => bias[i] + P.biasWander * UG * r.gauss() + white * r.gauss() + P.sway * UG * r.gauss());
    let up = A.norm(A.add(sc.upDev, e));
    up = rotDev(up, mis);
    up = rotDev(up, g3(P.syncDeg * A.D2R));
    const ctx = A.makeContext(utcMs + clockErr * 1000, eop, P.dut1S ? { dut1: A.makeContext(utcMs, eop).dut1 + dut1Err } : {});
    const s = solveShot(ps, sc.stars, up, ctx, catalog.stars, { blend: catalog.blend });
    const nStars = s.pairs.length;
    const sig = Math.hypot(white, P.biasWander * UG, P.sway * UG, P.syncDeg * A.D2R, P.centroidPx / P.f / Math.sqrt(Math.max(nStars, 1)) * 2);
    shots.push({ R: s.R, upDev: up, ctx, sigma: sig, lat: s.lat, lon: s.lon });
  }
  if (!shots.length) return { failed };
  const sess = shots.length >= 2 ? solveSession(shots, { sigma: P.prior * A.D2R, sigmaB: P.priorBias * UG }) : shots[0];
  const [xi, eta] = dovSample();
  const mPerRad = A.EARTH_R_KM * 1000;
  const dN0 = (sess.lat - lat) * mPerRad, dE0 = A.wrapPi(sess.lon - lon) * Math.cos(lat) * mPerRad;
  const dN = dN0 + xi * A.AS2R * mPerRad, dE = dE0 + eta * A.AS2R * mPerRad;
  return { m: Math.hypot(dN, dE), mNoDov: Math.hypot(dN0, dE0), shots: shots.length, failed, year: new Date(t0).getUTCFullYear() };
}
