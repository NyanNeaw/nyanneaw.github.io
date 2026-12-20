/* Star Nav astronomy engine.

   Everything the app needs to turn a catalogue star into "where it is in the
   sky right now", and a measured zenith into latitude and longitude, with no
   network and no library. Shared by the app (browser) and the lab scripts
   (Node), so the numbers in the report are the numbers the app computes.

   Model, and where each part comes from:
     time scales     UTC -> TAI (leap-second table) -> TT; UTC + DUT1 -> UT1
     precession      IAU 2006, Fukushima-Williams angles (ERFA pfw06/obl06)
     nutation        IAU 2000B, 77 luni-solar terms (ERFA nut00b)
     sidereal time   ERA (IAU 2000) and GMST (IAU 2006); GAST = GMST + dpsi cos eps
     aberration      annual, from the Sun's motion (Meeus low-precision Sun),
                     plus diurnal (0.32" cos lat)
     parallax        annual, from the catalogue parallax
     polar motion    x_p, y_p from the bundled IERS table (classical formulas)
     refraction      ERFA refco constants (A tan z + B tan^3 z) above 15 deg,
                     Saemundsson below 10 deg, blended between
   Left out, each under 0.01" for stars seen at night: gravitational light
   deflection, the equation-of-equinoxes complementary terms, and the
   difference between barycentric and heliocentric Earth velocity.

   Checked against Astropy 8.0 by star-nav-lab/check/astropy_check.py.

   The nutation coefficients and the polynomials are from ERFA
   (Copyright (C) 2013-2021, NumFOCUS Foundation, BSD 3-clause licence),
   derived from the IAU SOFA library. */

export const D2R = Math.PI / 180, R2D = 180 / Math.PI;
export const AS2R = D2R / 3600;
const TURNAS = 1296000;
const DJ00 = 2451545.0, DJC = 36525.0;
const C_AU_DAY = 173.1446326846693;

/* ------------------------------------------------------------ vectors */
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mxv = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const mtxv = (m, v) => [
  m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
  m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
  m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
export const mxm = (a, b) => a.map(r => [0, 1, 2].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
export const transpose = m => [0, 1, 2].map(i => [m[0][i], m[1][i], m[2][i]]);
export const radec2v = (ra, dec) => [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
export const v2radec = v => { let ra = Math.atan2(v[1], v[0]); if (ra < 0) ra += 2 * Math.PI; return [ra, Math.asin(Math.max(-1, Math.min(1, v[2] / Math.hypot(v[0], v[1], v[2]))))]; };
export const angle = (a, b) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));
/* ERFA's frame rotations: R = Rx(phi) * R */
const Rx = p => { const c = Math.cos(p), s = Math.sin(p); return [[1, 0, 0], [0, c, s], [0, -s, c]]; };
const Rz = p => { const c = Math.cos(p), s = Math.sin(p); return [[c, s, 0], [-s, c, 0], [0, 0, 1]]; };
export const wrap2pi = a => { a %= 2 * Math.PI; return a < 0 ? a + 2 * Math.PI : a; };
export const wrapPi = a => { a = wrap2pi(a); return a > Math.PI ? a - 2 * Math.PI : a; };

/* ------------------------------------------------------------ time */
export const jdFromMs = ms => ms / 86400000 + 2440587.5;
export const mjdFromMs = ms => ms / 86400000 + 40587;

export function taiMinusUtc(mjd, eop) {
  const leap = (eop && eop.leap) || [[51179, 32], [53736, 33], [54832, 34], [56109, 35], [57204, 36], [57754, 37]];
  let v = 32;
  for (const [m, s] of leap) if (mjd >= m) v = s;
  return v;
}

/* UT1-UTC from the bundled table. Interpolated in UT1-TAI, which is smooth
   across leap seconds. Outside the table the value is unknown: we return the
   nearest end value and say so, with the bound |UT1-UTC| <= 0.9 s that the
   leap-second rule keeps (until 2035). */
export function dut1At(mjd, eop) {
  if (!eop) return { dut1: 0, known: false, predicted: false, sigma: 0.9 };
  const n = eop.dut1.length, x = (mjd - eop.mjd0) / eop.step_days;
  if (x < 0 || x > n - 1) {
    const i = x < 0 ? 0 : n - 1;
    return { dut1: eop.dut1[i], xp: 0, yp: 0, known: false, predicted: false, sigma: 0.9 };
  }
  const i = Math.min(n - 2, Math.floor(x)), f = x - i;
  const m0 = eop.mjd0 + i * eop.step_days, m1 = m0 + eop.step_days;
  const a = eop.dut1[i] - taiMinusUtc(m0, eop), b = eop.dut1[i + 1] - taiMinusUtc(m1, eop);
  const ut1tai = a + (b - a) * f;
  const predicted = mjd > eop.last_measured_mjd;
  return {
    dut1: ut1tai + taiMinusUtc(mjd, eop),
    xp: eop.xp[i] + (eop.xp[i + 1] - eop.xp[i]) * f,
    yp: eop.yp[i] + (eop.yp[i + 1] - eop.yp[i]) * f,
    known: true, predicted,
    // IERS Bulletin A prediction error grows ~0.00025 (days)^0.75 s
    sigma: predicted ? 0.00025 * Math.pow(mjd - eop.last_measured_mjd, 0.75) + 0.0001 : 0.0001,
  };
}

/* ------------------------------------------------------------ precession-nutation */
const NUT = [[0,0,0,0,1,-172064161,-174666,33386,92052331,9086,15377],[0,0,2,-2,2,-13170906,-1675,-13696,5730336,-3015,-4587],[0,0,2,0,2,-2276413,-234,2796,978459,-485,1374],[0,0,0,0,2,2074554,207,-698,-897492,470,-291],[0,1,0,0,0,1475877,-3633,11817,73871,-184,-1924],[0,1,2,-2,2,-516821,1226,-524,224386,-677,-174],[1,0,0,0,0,711159,73,-872,-6750,0,358],[0,0,2,0,1,-387298,-367,380,200728,18,318],[1,0,2,0,2,-301461,-36,816,129025,-63,367],[0,-1,2,-2,2,215829,-494,111,-95929,299,132],[0,0,2,-2,1,128227,137,181,-68982,-9,39],[-1,0,2,0,2,123457,11,19,-53311,32,-4],[-1,0,0,2,0,156994,10,-168,-1235,0,82],[1,0,0,0,1,63110,63,27,-33228,0,-9],[-1,0,0,0,1,-57976,-63,-189,31429,0,-75],[-1,0,2,2,2,-59641,-11,149,25543,-11,66],[1,0,2,0,1,-51613,-42,129,26366,0,78],[-2,0,2,0,1,45893,50,31,-24236,-10,20],[0,0,0,2,0,63384,11,-150,-1220,0,29],[0,0,2,2,2,-38571,-1,158,16452,-11,68],[0,-2,2,-2,2,32481,0,0,-13870,0,0],[-2,0,0,2,0,-47722,0,-18,477,0,-25],[2,0,2,0,2,-31046,-1,131,13238,-11,59],[1,0,2,-2,2,28593,0,-1,-12338,10,-3],[-1,0,2,0,1,20441,21,10,-10758,0,-3],[2,0,0,0,0,29243,0,-74,-609,0,13],[0,0,2,0,0,25887,0,-66,-550,0,11],[0,1,0,0,1,-14053,-25,79,8551,-2,-45],[-1,0,0,2,1,15164,10,11,-8001,0,-1],[0,2,2,-2,2,-15794,72,-16,6850,-42,-5],[0,0,-2,2,0,21783,0,13,-167,0,13],[1,0,0,-2,1,-12873,-10,-37,6953,0,-14],[0,-1,0,0,1,-12654,11,63,6415,0,26],[-1,0,2,2,1,-10204,0,25,5222,0,15],[0,2,0,0,0,16707,-85,-10,168,-1,10],[1,0,2,2,2,-7691,0,44,3268,0,19],[-2,0,2,0,0,-11024,0,-14,104,0,2],[0,1,2,0,2,7566,-21,-11,-3250,0,-5],[0,0,2,2,1,-6637,-11,25,3353,0,14],[0,-1,2,0,2,-7141,21,8,3070,0,4],[0,0,0,2,1,-6302,-11,2,3272,0,4],[1,0,2,-2,1,5800,10,2,-3045,0,-1],[2,0,2,-2,2,6443,0,-7,-2768,0,-4],[-2,0,0,2,1,-5774,-11,-15,3041,0,-5],[2,0,2,0,1,-5350,0,21,2695,0,12],[0,-1,2,-2,1,-4752,-11,-3,2719,0,-3],[0,0,0,-2,1,-4940,-11,-21,2720,0,-9],[-1,-1,0,2,0,7350,0,-8,-51,0,4],[2,0,0,-2,1,4065,0,6,-2206,0,1],[1,0,0,2,0,6579,0,-24,-199,0,2],[0,1,2,-2,1,3579,0,5,-1900,0,1],[1,-1,0,0,0,4725,0,-6,-41,0,3],[-2,0,2,0,2,-3075,0,-2,1313,0,-1],[3,0,2,0,2,-2904,0,15,1233,0,7],[0,-1,0,2,0,4348,0,-10,-81,0,2],[1,-1,2,0,2,-2878,0,8,1232,0,4],[0,0,0,1,0,-4230,0,5,-20,0,-2],[-1,-1,2,2,2,-2819,0,7,1207,0,3],[-1,0,2,0,0,-4056,0,5,40,0,-2],[0,-1,2,2,2,-2647,0,11,1129,0,5],[-2,0,0,0,1,-2294,0,-10,1266,0,-4],[1,1,2,0,2,2481,0,-7,-1062,0,-3],[2,0,0,0,1,2179,0,-2,-1129,0,-2],[-1,1,0,1,0,3276,0,1,-9,0,0],[1,1,0,0,0,-3389,0,5,35,0,-2],[1,0,2,0,0,3339,0,-13,-107,0,1],[-1,0,2,-2,1,-1987,0,-6,1073,0,-2],[1,0,0,0,2,-1981,0,0,854,0,0],[-1,0,0,1,0,4026,0,-353,-553,0,-139],[0,0,2,1,2,1660,0,-5,-710,0,-2],[-1,0,2,4,2,-1521,0,9,647,0,4],[-1,1,0,1,1,1314,0,0,-700,0,0],[0,-2,2,-2,1,-1283,0,0,672,0,0],[1,0,2,2,1,-1331,0,8,663,0,4],[-2,0,2,2,2,1383,0,-2,-594,0,-2],[-1,0,0,0,2,1405,0,4,-610,0,2],[1,1,2,-2,2,1290,0,0,-556,0,0]];

export function nutation2000B(t) {
  const el = ((485868.249036 + 1717915923.2178 * t) % TURNAS) * AS2R;
  const elp = ((1287104.79305 + 129596581.0481 * t) % TURNAS) * AS2R;
  const f = ((335779.526232 + 1739527262.8478 * t) % TURNAS) * AS2R;
  const d = ((1072260.70369 + 1602961601.2090 * t) % TURNAS) * AS2R;
  const om = ((450160.398036 - 6962890.5431 * t) % TURNAS) * AS2R;
  let dp = 0, de = 0;
  for (let i = NUT.length - 1; i >= 0; i--) {
    const x = NUT[i];
    const arg = x[0] * el + x[1] * elp + x[2] * f + x[3] * d + x[4] * om;
    const s = Math.sin(arg), c = Math.cos(arg);
    dp += (x[5] + x[6] * t) * s + x[7] * c;
    de += (x[8] + x[9] * t) * c + x[10] * s;
  }
  const U2R = AS2R / 1e7;
  return { dpsi: dp * U2R - 0.135e-3 * AS2R, deps: de * U2R + 0.388e-3 * AS2R };
}

export const obl06 = t => (84381.406 + (-46.836769 + (-0.0001831 + (0.00200340 + (-0.000000576 - 0.0000000434 * t) * t) * t) * t) * t) * AS2R;

export function pfw06(t) {
  return {
    gamb: (-0.052928 + (10.556378 + (0.4932044 + (-0.00031238 + (-0.000002788 + 0.0000000260 * t) * t) * t) * t) * t) * AS2R,
    phib: (84381.412819 + (-46.811016 + (0.0511268 + (0.00053289 + (-0.000000440 - 0.0000000176 * t) * t) * t) * t) * t) * AS2R,
    psib: (-0.041775 + (5038.481484 + (1.5584175 + (-0.00018522 + (-0.000026452 - 0.0000000148 * t) * t) * t) * t) * t) * AS2R,
    epsa: obl06(t),
  };
}
/* r = Rx(-eps) Rz(-psi) Rx(phib) Rz(gamb)  (ERFA fw2m) */
export const fw2m = (gamb, phib, psi, eps) => mxm(Rx(-eps), mxm(Rz(-psi), mxm(Rx(phib), Rz(gamb))));

export function era(jdUT1) {
  const t = jdUT1 - DJ00;
  const f = ((jdUT1 % 1) + 1) % 1;
  return wrap2pi(2 * Math.PI * (f + 0.7790572732640 + 0.00273781191135448 * t));
}
export function gmst06(jdUT1, tTT) {
  return wrap2pi(era(jdUT1) + (0.014506 + (4612.156534 + (1.3915817 + (-0.00000044 + (-0.000029956 - 0.0000000368 * tTT) * tTT) * tTT) * tTT) * tTT) * AS2R);
}

/* ------------------------------------------------------------ Sun, Moon, planets */
/* Geocentric Sun, ecliptic and mean equinox of date (Meeus ch. 25), AU. */
export function sunEclDate(T) {
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * D2R;
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const lon = (L0 + C) * D2R, nu = M + C * D2R;
  const R = 1.000001018 * (1 - e * e) / (1 + e * Math.cos(nu));
  return [R * Math.cos(lon), R * Math.sin(lon), 0];
}
const eclDateToMeanEq = (v, eps) => [v[0], v[1] * Math.cos(eps) - v[2] * Math.sin(eps), v[1] * Math.sin(eps) + v[2] * Math.cos(eps)];

/* JPL "Approximate positions of the planets", Standish, table 1 (1800-2050):
   a, e, I, L, long.peri, long.node, and their rates per Julian century. */
const PLANETS = {
  mercury: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  venus: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255, 0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
  emb: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  mars: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  jupiter: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503, -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
};
export const PLANET_NAMES = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus'];
function helioEclJ2000(name, T) {
  const p = PLANETS[name];
  const a = p[0] + p[6] * T, e = p[1] + p[7] * T, I = (p[2] + p[8] * T) * D2R;
  const L = p[3] + p[9] * T, w = p[4] + p[10] * T, O = p[5] + p[11] * T;
  const om = (w - O) * D2R, Om = O * D2R;
  let M = ((L - w) % 360) * D2R;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const co = Math.cos(om), so = Math.sin(om), cO = Math.cos(Om), sO = Math.sin(Om), cI = Math.cos(I), sI = Math.sin(I);
  return [
    (co * cO - so * sO * cI) * x + (-so * cO - co * sO * cI) * y,
    (co * sO + so * cO * cI) * x + (-so * sO + co * cO * cI) * y,
    (so * sI) * x + (co * sI) * y];
}
const EPS0 = 84381.406 * AS2R;
/* Apparent (true equator and equinox of date) unit vectors and rough
   magnitudes of the bright planets. Good to a few arcminutes: enough to say
   "that point is Saturn" and keep it out of the star match. */
export function planetsApparent(ctx) {
  const T = ctx.tTT, out = [];
  const earth = helioEclJ2000('emb', T);
  const sunDist = Math.hypot(...earth);
  for (const name of PLANET_NAMES) {
    const h = helioEclJ2000(name, T);
    const g = sub(h, earth);
    const r = Math.hypot(...h), d = Math.hypot(...g);
    const eq = eclDateToMeanEq(g, EPS0);   // ecliptic J2000 -> equator J2000 (~GCRS)
    const v = mxv(ctx.npb, norm(eq));
    // phase angle and a crude magnitude, only to decide whether it shows
    const cosi = (r * r + d * d - sunDist * sunDist) / (2 * r * d);
    const i = Math.acos(Math.max(-1, Math.min(1, cosi))) * R2D;
    const H = { mercury: -0.4, venus: -4.4, mars: -1.5, jupiter: -9.4, saturn: -8.9, uranus: -7.2 }[name];
    let mag = H + 5 * Math.log10(r * d);
    if (name === 'mercury') mag += 0.038 * i; else if (name === 'venus') mag += 0.013 * i; else if (name === 'mars') mag += 0.016 * i;
    out.push({ name, v, mag: +mag.toFixed(1), dist: d });
  }
  return out;
}
/* Moon, ecliptic of date, main terms of Meeus ch. 47 (about 0.2 deg). */
export function moonApparent(ctx) {
  const T = ctx.tTT;
  const Lp = 218.3164477 + 481267.88123421 * T, D = (297.8501921 + 445267.1114034 * T) * D2R;
  const M = (357.5291092 + 35999.0502909 * T) * D2R, Mp = (134.9633964 + 477198.8675055 * T) * D2R, F = (93.2720950 + 483202.0175233 * T) * D2R;
  const lon = (Lp + 6.289 * Math.sin(Mp) + 1.274 * Math.sin(2 * D - Mp) + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * Mp) - 0.186 * Math.sin(M) - 0.114 * Math.sin(2 * F)) * D2R;
  const lat = (5.128 * Math.sin(F) + 0.281 * Math.sin(Mp + F) + 0.278 * Math.sin(Mp - F) + 0.173 * Math.sin(2 * D - F)) * D2R;
  const ecl = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const eps = ctx.epsA + ctx.deps;
  const v = [ecl[0], ecl[1] * Math.cos(eps) - ecl[2] * Math.sin(eps), ecl[1] * Math.sin(eps) + ecl[2] * Math.cos(eps)];
  const elong = Math.acos(Math.cos(lat) * Math.cos(lon - Math.atan2(ctx.sunMeanDate[1], ctx.sunMeanDate[0]))) * R2D;
  return { v, elongation: elong };
}

/* ------------------------------------------------------------ the context for one instant */
/* utcMs: the phone's clock. opts.dut1 overrides the table (e.g. read from a
   radio time signal). Returns every quantity the rest of the app needs. */
export function makeContext(utcMs, eop, opts = {}) {
  const mjdUTC = mjdFromMs(utcMs);
  const tai = taiMinusUtc(mjdUTC, eop);
  const e = dut1At(mjdUTC, eop);
  const dut1 = opts.dut1 != null ? opts.dut1 : e.dut1;
  const ttMs = utcMs + (tai + 32.184) * 1000;
  const ut1Ms = utcMs + dut1 * 1000;
  const jdTT = jdFromMs(ttMs), jdUT1 = jdFromMs(ut1Ms);
  const tTT = (jdTT - DJ00) / DJC;
  const fw = pfw06(tTT);
  const { dpsi, deps } = nutation2000B(tTT);
  const pb = fw2m(fw.gamb, fw.phib, fw.psib, fw.epsa);           // GCRS -> mean of date
  const npb = fw2m(fw.gamb, fw.phib, fw.psib + dpsi, fw.epsa + deps); // GCRS -> true of date
  const gmst = gmst06(jdUT1, tTT);
  const eqeq = dpsi * Math.cos(fw.epsa);
  const gast = wrap2pi(gmst + eqeq);
  // Earth's heliocentric position and velocity (GCRS axes) from the Sun.
  const sunAt = T => mtxv(pb, eclDateToMeanEq(sunEclDate(T), fw.epsa));
  const h = 0.5 / DJC;
  const s0 = sunAt(tTT), sp = sunAt(tTT + h), sm = sunAt(tTT - h);
  const vEarth = scale(sub(sp, sm), -1 / (2 * 0.5) / C_AU_DAY); // in units of c
  return {
    utcMs, mjdUTC, taiUtc: tai, dut1, dut1Known: opts.dut1 != null || e.known, dut1Predicted: opts.dut1 == null && e.predicted,
    dut1Sigma: opts.dut1 != null ? (opts.dut1Sigma ?? 0.1) : e.sigma,
    xp: (e.xp || 0) * AS2R, yp: (e.yp || 0) * AS2R,
    jdTT, jdUT1, tTT, fw, dpsi, deps, epsA: fw.epsa, pb, npb, gmst, eqeq, gast,
    earthPos: scale(s0, -1), vEarth, sunMeanDate: eclDateToMeanEq(sunEclDate(tTT), fw.epsa),
    sunTrue: mxv(npb, norm(s0)),
  };
}

/* ------------------------------------------------------------ star places */
/* star = [hip, ra, dec, pmra*, pmdec, plx, ...] (degrees, mas/yr, mas)
   Returns the geocentric apparent direction, true equator and equinox of date. */
export function starApparent(s, ctx) {
  const ra = s[1] * D2R, dec = s[2] * D2R;
  const yrs = (ctx.jdTT - DJ00) / 365.25;
  const ca = Math.cos(ra), sa = Math.sin(ra), cd = Math.cos(dec), sd = Math.sin(dec);
  const mas = AS2R / 1000;
  let p = [cd * ca, cd * sa, sd];
  const ea = [-sa, ca, 0], ed = [-sd * ca, -sd * sa, cd];
  p = add(p, add(scale(ea, s[3] * mas * yrs), scale(ed, s[4] * mas * yrs)));
  if (s[5]) p = sub(p, scale(ctx.earthPos, s[5] * mas));
  p = norm(add(norm(p), ctx.vEarth));
  return mxv(ctx.npb, p);
}
/* All catalogue stars at once, as a flat Float64Array [x0,y0,z0,x1,...]. */
export function apparentCatalog(stars, ctx) {
  const out = new Float64Array(stars.length * 3);
  for (let i = 0; i < stars.length; i++) {
    const v = starApparent(stars[i], ctx);
    out[3 * i] = v[0]; out[3 * i + 1] = v[1]; out[3 * i + 2] = v[2];
  }
  return out;
}

/* ------------------------------------------------------------ the observer */
/* Polar motion: the instantaneous (CIP) latitude and longitude of a point
   whose ITRS coordinates are lat, lon. */
export function itrsToInstant(lat, lon, ctx) {
  return [lat + (ctx.xp * Math.cos(lon) - ctx.yp * Math.sin(lon)),
    lon + (ctx.xp * Math.sin(lon) + ctx.yp * Math.cos(lon)) * Math.tan(lat)];
}
export function instantToItrs(lat, lon, ctx) {
  let a = lat, b = lon;
  for (let k = 0; k < 3; k++) { const [p, q] = itrsToInstant(a, b, ctx); a += lat - p; b += lon - q; }
  return [a, b];
}
/* Unit vectors Up, East, North of an observer, in true-of-date axes. */
export function enu(lat, lon, ctx) {
  const [p, l] = itrsToInstant(lat, lon, ctx);
  const th = ctx.gast + l;
  const cp = Math.cos(p), sp = Math.sin(p), ct = Math.cos(th), st = Math.sin(th);
  return { U: [cp * ct, cp * st, sp], E: [-st, ct, 0], N: [-sp * ct, -sp * st, cp], last: th, latI: p };
}
/* 0.32" x cos(lat) towards the east, the observer's own speed */
export function diurnalAberration(v, frame) {
  const k = 1.5472e-6 * Math.cos(frame.latI);
  return norm(add(v, scale(frame.E, k)));
}
/* true (airless) altitude and azimuth, radians; az from north through east */
export function altAz(v, frame) {
  const w = diurnalAberration(v, frame);
  return [Math.asin(Math.max(-1, Math.min(1, dot(w, frame.U)))), wrap2pi(Math.atan2(dot(w, frame.E), dot(w, frame.N)))];
}
/* The zenith direction (true-of-date axes) -> latitude, longitude (ITRS, radians). */
/* Z is the zenith in the frame of TOPOCENTRIC apparent star directions (the
   solver fits the photo to catalogue vectors that already carry the
   observer's 0.32" diurnal aberration), so it is a pure rotation away from
   latitude and longitude. Checked against Astropy: 0.06 m median. Pass
   diurnalSign = +1 if Z was fitted to geocentric apparent vectors. */
export function latLonFromZenith(Z, ctx, diurnalSign = 0) {
  let z = norm(Z);
  for (let k = 0; k < 2; k++) {
    const latI = Math.asin(z[2]), th = Math.atan2(z[1], z[0]);
    const E = [-Math.sin(th), Math.cos(th), 0];
    z = norm(add(norm(Z), scale(E, diurnalSign * 1.5472e-6 * Math.cos(latI))));
  }
  const latI = Math.asin(z[2]);
  const lonI = wrapPi(Math.atan2(z[1], z[0]) - ctx.gast);
  return instantToItrs(latI, lonI, ctx);
}

/* ------------------------------------------------------------ refraction */
/* ERFA refco: refraction constants A, B (radians) for pressure hPa,
   temperature C, relative humidity 0-1, wavelength micrometres. */
export function refco(phpa = 1010, tc = 15, rh = 0.5, wl = 0.55) {
  const t = Math.min(Math.max(tc, -150), 200), p = Math.min(Math.max(phpa, 0), 10000), r = Math.min(Math.max(rh, 0), 1);
  let pw = 0;
  if (p > 0) {
    const ps = Math.pow(10, (0.7859 + 0.03477 * t) / (1 + 0.00412 * t)) * (1 + p * (4.5e-6 + 6e-10 * t * t));
    pw = r * ps / (1 - (1 - r) * ps / p);
  }
  const tk = t + 273.15, wlsq = wl * wl;
  const gamma = ((77.53484e-6 + (4.39108e-7 + 3.666e-9 / wlsq) / wlsq) * p - 11.2684e-6 * pw) / tk;
  const beta = 4.4474e-6 * tk;
  return { A: gamma * (1 - beta), B: -gamma * (beta - gamma / 2), P: p, T: t };
}
/* refraction R (radians) to add to a TRUE altitude h (radians) */
export function refractionFromTrue(h, rc) {
  if (rc.P <= 0) return 0;
  const hi = 15 * D2R, lo = 10 * D2R;
  const erfa = () => {
    const z = Math.max(Math.sin(h), 0.05), r = Math.max(Math.cos(h), 1e-6), tz = r / z, w = rc.B * tz * tz;
    return (rc.A + w) * tz / (1 + (rc.A + 3 * w) / (z * z));
  };
  const saem = () => {
    const hd = Math.max(h * R2D, -1);
    return 1.02 / Math.tan((hd + 10.3 / (hd + 5.11)) * D2R) / 60 * D2R * (rc.P / 1010) * (283 / (273 + rc.T));
  };
  if (h >= hi) return erfa();
  if (h <= lo) return saem();
  const f = (h - lo) / (hi - lo);
  return f * erfa() + (1 - f) * saem();
}
/* the inverse: true altitude from an apparent (observed) one */
export function trueFromApparent(ha, rc) {
  let h = ha;
  for (let k = 0; k < 6; k++) h = ha - refractionFromTrue(h, rc);
  return h;
}

/* ------------------------------------------------------------ simple formulas the student uses */
/* GMST by the calculator formula (degrees), d = days of UT1 since J2000.0 */
export function gmstSimpleDeg(jdUT1) {
  const d = jdUT1 - DJ00, T = d / DJC;
  const D = Math.floor(d), f = d - D;
  let g = 280.46061837 + 0.98564736629 * d + 360 * f + 0.000387933 * T * T - T * T * T / 38710000;
  return ((g % 360) + 360) % 360;
}
/* Bennett: refraction in arcminutes from an APPARENT altitude in degrees */
export function bennettArcmin(hDeg, P = 1010, T = 10) {
  return 1 / Math.tan((hDeg + 7.31 / (hDeg + 4.4)) * D2R) * (P / 1010) * (283 / (273 + T));
}

/* ------------------------------------------------------------ great circles */
export const EARTH_R_KM = 6371.0088;
export function distanceBearing(lat1, lon1, lat2, lon2) {
  const dphi = lat2 - lat1, dl = lon2 - lon1;
  const a = Math.sin(dphi / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dl / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const y = Math.sin(dl) * Math.cos(lat2), x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dl);
  return { km: c * EARTH_R_KM, bearing: wrap2pi(Math.atan2(y, x)), central: c, a };
}
/* Vincenty on WGS84, for error statistics in metres */
export function geodesicKm(lat1, lon1, lat2, lon2) {
  const a = 6378137, f = 1 / 298.257223563, b = a * (1 - f);
  const L = lon2 - lon1, U1 = Math.atan((1 - f) * Math.tan(lat1)), U2 = Math.atan((1 - f) * Math.tan(lat2));
  const sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
  let lam = L, it = 0, sS, cS, sig, sA, c2A, c2Sm;
  do {
    const sL = Math.sin(lam), cL = Math.cos(lam);
    sS = Math.sqrt((cU2 * sL) ** 2 + (cU1 * sU2 - sU1 * cU2 * cL) ** 2);
    if (sS === 0) return 0;
    cS = sU1 * sU2 + cU1 * cU2 * cL; sig = Math.atan2(sS, cS);
    sA = cU1 * cU2 * sL / sS; c2A = 1 - sA * sA;
    c2Sm = c2A ? cS - 2 * sU1 * sU2 / c2A : 0;
    const C = f / 16 * c2A * (4 + f * (4 - 3 * c2A));
    const prev = lam;
    lam = L + (1 - C) * f * sA * (sig + C * sS * (c2Sm + C * cS * (-1 + 2 * c2Sm * c2Sm)));
    if (Math.abs(lam - prev) < 1e-12) break;
  } while (++it < 200);
  if (it >= 200) return distanceBearing(lat1, lon1, lat2, lon2).km;
  const u2 = c2A * (a * a - b * b) / (b * b);
  const A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dS = B * sS * (c2Sm + B / 4 * (cS * (-1 + 2 * c2Sm * c2Sm) - B / 6 * c2Sm * (-3 + 4 * sS * sS) * (-3 + 4 * c2Sm * c2Sm)));
  return b * A * (sig - dS) / 1000;
}
