/* Star Nav worker: everything heavy runs here so the page stays smooth.
   Messages in:  {id, type, ...}   out: {id, type: 'done'|'progress'|'error', ...} */
import * as A from './astro.js';
import { prepareCatalog, starLabel } from './catalog.js';
import { detectStars, luminance } from './detect.js';
import { plateSolve } from './solve.js';
import { solveShot, solveSession, solveAltitudes, polarisLatitude } from './locate.js';
import { makeDov } from './dov.js';
import { BASE, SCEN, runTrial, dovSampler } from './budget.js';
import { rng, makeScene } from './synth.js';
import { tableFor, pickPair } from './hand.js';

const base = new URL('../data/', import.meta.url);
let catalog, eop, dov, dovSim, ready;
async function init() {
  if (ready) return ready;
  ready = (async () => {
    const [s, e, dm, db, ds] = await Promise.all([
      fetch(new URL('stars.json', base)).then(r => r.json()),
      fetch(new URL('eop.json', base)).then(r => r.json()),
      fetch(new URL('dov_th.json', base)).then(r => r.json()),
      fetch(new URL('dov_th.bin', base)).then(r => r.arrayBuffer()),
      fetch(new URL('dov_sim.json', base)).then(r => r.json()),
    ]);
    catalog = prepareCatalog(s); eop = e; dov = makeDov(dm, db); dovSim = ds;
    catalog.index;
  })();
  return ready;
}

// shots kept for the session solve (turn the phone, shoot again)
let shots = [];

const deg = x => x * A.R2D;
function starInfo(i) {
  const s = catalog.stars[i];
  return { i, hip: s[0], name: starLabel(s), proper: !!s[8], mag: s[6], bv: s[7], con: s[10] };
}

/* Position from one picture: stars in the picture, "up" in the phone's own
   frame, the time. Without "up" it still names the stars. */
function photo(m) {
  const t0 = performance.now();
  const lum = m.lum ? new Float32Array(m.lum) : luminance(new Uint8ClampedArray(m.rgba), m.w, m.h);
  const det = detectStars(lum, m.w, m.h, { sigma: m.sigma ?? 5 });
  const tDet = performance.now() - t0;
  const ps = plateSolve(det.stars, m.w, m.h, catalog.index, { budgetMs: m.budgetMs ?? 1000 });
  const out = { detected: det.stars.length, detectMs: tDet, ok: ps.ok, w: m.w, h: m.h, imgStars: det.stars.slice(0, 120).map(s => [s.x, s.y, s.flux]) };
  if (!ps.ok) return out;
  out.solveMs = ps.ms; out.log10Odds = ps.logOdds; out.rmsPx = ps.rmsPx; out.fovDeg = deg(2 * Math.atan(Math.hypot(m.w, m.h) / 2 / ps.cam.f));
  const ctx = A.makeContext(m.utcMs, eop, m.dut1 != null ? { dut1: m.dut1 } : {});
  const Rapp = A.mxm(ctx.npb, ps.R);
  const [ra, dec] = A.v2radec([Rapp[0][2], Rapp[1][2], Rapp[2][2]]);
  out.centre = { ra: deg(ra), dec: deg(dec) };
  out.matches = ps.pairs.map(p => ({ ...starInfo(p.cat), x: det.stars[p.img].x, y: det.stars[p.img].y, confirmed: p.confirmed, ambiguous: p.ambiguous, residPx: Math.hypot(p.dx, p.dy) }));
  out.dut1 = ctx.dut1; out.dut1Known = ctx.dut1Known; out.dut1Predicted = ctx.dut1Predicted;
  if (!m.upDev) return out;
  const s = solveShot(ps, det.stars, m.upDev, ctx, catalog.stars, { blend: catalog.blend, P: m.weather?.P, T: m.weather?.T });
  const sigma = m.sigmaUp ?? 0.02 * A.D2R;
  shots.push({ R: s.R, upDev: m.upDev, ctx, sigma, lat: s.lat, lon: s.lon, axisAz: s.axisAz, axisAlt: s.axisAlt, n: s.pairs.length, time: m.utcMs });
  out.shot = { lat: deg(s.lat), lon: deg(s.lon), axisAlt: deg(s.axisAlt), axisAz: deg(s.axisAz), used: s.pairs.length };
  out.session = sessionAnswer();
  // the two stars to give the student: this shot's named matches
  out.hand = handPayload(s.lat, s.lon, ctx, s.pairs.filter(p => p.confirmed && catalog.stars[p.cat][8]).map(p => p.cat), m.utcMs, m.weather);
  return out;
}


/* What the hand method needs: two stars, alpha', delta, and the apparent
   altitude the app's own answer implies for them. */
function handPayload(lat, lon, ctx, idxs, utcMs, weather = {}) {
  const fr = A.enu(lat, lon, ctx);
  const cands = idxs.map(i => { const v = A.starApparent(catalog.stars[i], ctx); const [h, az] = A.altAz(v, fr); return { i, v, altDeg: deg(h), azDeg: deg(az), mag: catalog.stars[i][6], name: starLabel(catalog.stars[i]) }; });
  const pick = pickPair(cands);
  if (!pick) return null;
  const w = { P: weather.P ?? 1010, T: weather.T ?? 25 };
  const tab = tableFor(pick.pair.map(c => c.v), lat, lon, ctx, w);
  return { utcMs: Math.round(utcMs / 1000) * 1000, dut1: +ctx.dut1.toFixed(2), ...w, leftOf: pick.leftOf, sinDaz: pick.sinDaz,
    stars: tab.map((r, k) => ({ ...r, name: pick.pair[k].name, azDeg: pick.pair[k].azDeg })), app: { lat: deg(lat), lon: deg(lon) } };
}

/* A worked example: what an observer at Loei would have measured on
   16 Sep 2025 at 21:21 (UTC+7). SIMULATED: the altitudes are computed, not measured. */
function example() {
  const utcMs = Date.UTC(2025, 8, 16, 14, 21, 0);
  const ctx = A.makeContext(utcMs, eop);
  const lat = 17.49 * A.D2R, lon = 101.72 * A.D2R;
  const idxs = catalog.stars.map((s, i) => i).filter(i => catalog.stars[i][6] <= 1.5 && catalog.stars[i][8]);
  const hand = handPayload(lat, lon, ctx, idxs, utcMs);
  const pv = A.starApparent(catalog.stars[catalog.byHip.get(11767)], ctx), fr = A.enu(lat, lon, ctx);
  const side = idxs.map(i => { const v = A.starApparent(catalog.stars[i], ctx); const [h, az] = A.altAz(v, fr); return { i, v, h: deg(h), az: deg(az) }; })
    .filter(c => c.h > 20 && c.h < 70 && Math.abs(Math.sin(c.az * A.D2R)) > 0.7).sort((a, b) => catalog.stars[a.i][6] - catalog.stars[b.i][6])[0];
  const tp = tableFor([pv, side.v], lat, lon, ctx, { P: 1010, T: 25 });
  hand.polaris = { stars: [{ ...tp[0], name: 'Polaris' }, { ...tp[1], name: starLabel(catalog.stars[side.i]) }] };
  hand.simulated = true;
  return hand;
}

function sessionAnswer() {
  if (!shots.length) return null;
  const azs = shots.map(s => s.axisAz);
  // how far round the shots go: a single direction leaves the tilt error in
  let spread = 0;
  for (const a of azs) for (const b of azs) spread = Math.max(spread, Math.abs(Math.sin((a - b) / 2)) * 2);
  const res = shots.length >= 2 && spread > 1.0 ? solveSession(shots, { sigma: 1 * A.D2R, sigmaB: 0.03 }) : null;
  const ast = res ? { lat: deg(res.lat), lon: deg(res.lon) } : { lat: deg(shots[shots.length - 1].lat), lon: deg(shots[shots.length - 1].lon) };
  const g = dov.toGeodetic(ast.lat, ast.lon);
  // honest error bars: from the fit when turned round; otherwise the tilt
  // error of an uncalibrated phone, about 1 degree (REPORT.md, goal 1)
  const sigmaKm = res ? Math.max(res.sigmaKm, 0.05) : 111;
  return { lat: g.lat, lon: g.lon, astro: ast, dov: g.dov, shots: shots.length, turned: !!res, sigmaKm, chi2: res?.chi2, dof: res?.dof,
    tiltDeg: res ? deg(Math.hypot(...res.tilt)) : null };
}

function altitudes(m) {
  const ctx = A.makeContext(m.utcMs, eop, m.dut1 != null ? { dut1: m.dut1 } : {});
  const obs = m.rows.map(r => {
    const i = catalog.byHip.get(r.hip);
    return { ctx, v: A.starApparent(catalog.stars[i], ctx), hObs: r.altDeg * A.D2R, sigma: (r.sigmaDeg ?? 0.1) * A.D2R, i };
  });
  const out = { n: obs.length };
  if (obs.length === 1 && m.rows[0].hip === 11767) {
    const rc = A.refco(m.weather?.P ?? 1010, m.weather?.T ?? 25, 0.6);
    const h = A.trueFromApparent(obs[0].hObs, rc);
    const p = polarisLatitude(h, obs[0].v, ctx, m.lonGuess != null ? m.lonGuess * A.D2R : null);
    out.polaris = p.lat != null ? { lat: deg(p.lat) } : { min: deg(p.min), max: deg(p.max), p: deg(p.p) };
    return out;
  }
  if (obs.length < 2) return out;
  const r = solveAltitudes(obs, m.weather);
  const conv = s => { const g = dov.toGeodetic(deg(s.lat), deg(s.lon)); return { lat: g.lat, lon: g.lon, sigmaNkm: s.sigmaNkm, sigmaEkm: s.sigmaEkm }; };
  out.best = conv(r.best); out.others = r.others.map(conv);
  // what the student is given for the hand method
  out.table = obs.map(o => ({ ...starInfo(o.i), alphaP: ((deg(A.v2radec(o.v)[0] - ctx.eqeq) % 360) + 360) % 360, delta: deg(A.v2radec(o.v)[1]), hApp: deg(o.hObs) }));
  out.dut1 = ctx.dut1;
  out.hand = handPayload(r.best.lat, r.best.lon, ctx, obs.map(o => o.i), m.utcMs, m.weather);
  return out;
}

/* the sky at a place and time: what to look for (no photo needed) */
function sky(m) {
  const ctx = A.makeContext(m.utcMs, eop);
  const fr = A.enu(m.lat * A.D2R, m.lon * A.D2R, ctx);
  const list = [];
  catalog.stars.forEach((s, i) => {
    if (s[6] > (m.magLimit ?? 2.2)) return;
    const [h, az] = A.altAz(A.starApparent(s, ctx), fr);
    if (h > 0) list.push({ ...starInfo(i), altDeg: deg(h), azDeg: deg(az) });
  });
  const sun = A.altAz(ctx.sunTrue, fr);
  return { stars: list, sunAltDeg: deg(sun[0]) };
}

function simulate(m, post) {
  const P = { ...BASE, ...(SCEN[m.scenario] || {}), ...(m.params || {}) };
  const r = rng((m.seed ?? 1) * 9973 + 1);
  const dovSample = dovSampler(P, r, dovSim);
  const res = [];
  const t0 = performance.now();
  for (let n = 0; n < m.n; n++) {
    res.push(runTrial(P, r, n, { catalog, eop, dovSample }));
    if (performance.now() - t0 > 250 * (1 + res.length % 1000) || n === m.n - 1) post({ type: 'progress', done: n + 1, of: m.n, trials: res.filter(t => t.m != null).map(t => t.m) });
  }
  return { trials: res.filter(t => t.m != null).map(t => t.m), failed: res.filter(t => t.m == null).length, params: P };
}


/* Speed test for a real phone (TESTS.md, T6): the goal-2 benchmark, half
   the sky covered, run on this device. SIMULATED star fields. */
function bench(m, post) {
  const r = rng((m.seed ?? 5) * 7919 + 13), W = 1512, H = 2016, out = [];
  for (let i = 0; i < m.n; i++) {
    const fov = (70 + 16 * r()) * A.D2R, f = Math.hypot(W, H) / 2 / Math.tan(fov / 2);
    const lat = Math.asin(2 * r() - 1), lon = (2 * r() - 1) * Math.PI;
    const utcMs = Date.UTC(2000, 0, 1) + r() * (Date.UTC(2050, 11, 31) - Date.UTC(2000, 0, 1));
    const alt = Math.asin(Math.sin(20 * A.D2R) + r() * (1 - Math.sin(20 * A.D2R)));
    const mag = 3 + 2.5 * r();
    const sc = makeScene({ lat, lon, utcMs, eop, stars: catalog.stars, alt, az: r() * 2 * Math.PI, roll: (r() - 0.5) * 2 * Math.PI, W, H, f, k1: 0.02 * r.gauss(),
      magLimit: mag, centroidPx: 0.4, magNoise: 0.3, dropFrac: 0.1, fakes: Math.floor(r() * 7), cover: 'half', minAlt: 10 * A.D2R, seed: i * 31 + 5 });
    const t0 = performance.now();
    const ps = plateSolve(sc.stars, W, H, catalog.index, { budgetMs: 750 });
    const ms = performance.now() - t0;
    let correct = null;
    if (ps.ok) {
      const Rapp = A.mxm(sc.ctx.npb, ps.R);
      const ax = A.angle([Rapp[0][2], Rapp[1][2], Rapp[2][2]], [sc.Rcs[0][2], sc.Rcs[1][2], sc.Rcs[2][2]]);
      correct = ax < A.D2R && ps.pairs.filter(p => p.confirmed && sc.stars[p.img].cat !== p.cat && !(catalog.blend[p.cat])).length === 0;
    }
    out.push({ ms, ok: ps.ok, correct, nTrue: sc.stars.filter(s => s.cat >= 0).length });
    if (i % 10 === 9 || i === m.n - 1) post({ type: 'progress', done: i + 1, of: m.n });
  }
  const ms = out.map(o => o.ms).sort((a, b) => a - b), ans = out.filter(o => o.ok);
  return { n: out.length, answered: ans.length, correct: ans.filter(o => o.correct).length, p50: ms[ms.length >> 1], p99: ms[Math.floor(0.99 * (ms.length - 1))], max: ms[ms.length - 1],
    ua: navigator.userAgent };
}

onmessage = async e => {
  const m = e.data;
  const post = o => postMessage({ id: m.id, ...o });
  try {
    await init();
    let out;
    if (m.type === 'init') out = { stars: catalog.stars.length, eopEnd: eop.last_measured_mjd, eopPredEnd: eop.mjd0 + eop.step_days * (eop.dut1.length - 1) };
    else if (m.type === 'photo') out = photo(m);
    else if (m.type === 'reset') { shots = []; out = {}; }
    else if (m.type === 'altitudes') out = altitudes(m);
    else if (m.type === 'sky') out = sky(m);
    else if (m.type === 'example') out = example();
    else if (m.type === 'bench') out = bench(m, post);
    else if (m.type === 'simulate') out = simulate(m, post);
    else if (m.type === 'starlist') out = { list: catalog.stars.map((s, i) => [i, s[0], starLabel(s), s[6], !!s[8]]).filter(x => x[3] <= 3.5) };
    post({ type: 'done', ...out });
  } catch (err) {
    post({ type: 'error', message: String(err && err.message || err), stack: String(err && err.stack || '') });
  }
};
