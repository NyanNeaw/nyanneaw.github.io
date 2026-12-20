/* Star Nav: the hand method.

   Every step here is one a student can key into a scientific calculator
   (Casio fx-991 class). Each step's result is ROUNDED to the decimals the
   student is told to write down, and the next step uses the rounded value,
   so this file is a replica of the hand calculation, not just a formula
   sheet. The test in star-nav-lab/sim/hand_check.mjs compares it with the
   app's full answer.

   Conventions: degrees throughout, east longitude positive, latitude north
   positive, azimuth from north through east.

   Inputs the app hands the student (see table(), below):
     UT date and time, DUT1 (s), pressure P (hPa), temperature T (C),
     and per star: alpha' = apparent RA minus the equation of the equinoxes
     (deg), delta = apparent declination (deg), h' = measured altitude
     as the camera saw it (deg, includes refraction).
   alpha' lets the student use mean sidereal time (GMST) where the exact
   method uses apparent sidereal time: GAST - alpha = GMST - (alpha - EqEq).
*/
import * as A from './astro.js';

const D = A.D2R;
const sinD = x => Math.sin(x * D), cosD = x => Math.cos(x * D), tanD = x => Math.tan(x * D);
const asinD = x => Math.asin(Math.max(-1, Math.min(1, x))) / D;
const acosD = x => Math.acos(Math.max(-1, Math.min(1, x))) / D;
const atan2D = (y, x) => Math.atan2(y, x) / D;
const wrap360 = x => ((x % 360) + 360) % 360;
const wrap180 = x => { x = wrap360(x); return x > 180 ? x - 360 : x; };

/* How many decimals the student writes down for each kind of number.
   0.0001 deg is 11 m on the ground; 0.000001 (a unit-vector component) is 6 m. */
export const DP = { deg: 4, comp: 6, hour: 6, arcmin: 2, km: 1 };

/* A tape of steps. In replica mode every value is rounded as written. */
function tape(round) {
  const steps = [];
  const put = (id, value, dp, formula, extra = {}) => {
    const v = round && dp != null ? +value.toFixed(dp) : value;
    steps.push({ id, value: v, dp, formula, ...extra });
    return v;
  };
  return { steps, put };
}

/* Julian Date at 0h UT of a calendar date, Meeus ch. 7. B = -13 for every
   date from 1900-03-01 to 2100-02-28, so it is written in as a constant. */
export function jd0(Y, M, Dd) {
  if (M <= 2) { Y -= 1; M += 12; }
  return Math.floor(365.25 * (Y + 4716)) + Math.floor(30.6001 * (M + 1)) + Dd - 1537.5;
}

/* The time block shared by both methods: JD0, n, UT1 hours, GMST. */
function timeSteps(t, inp) {
  const d = new Date(inp.utcMs);
  const Y = d.getUTCFullYear(), M = d.getUTCMonth() + 1, Dd = d.getUTCDate();
  const secs = d.getUTCSeconds() + d.getUTCMilliseconds() / 1000;
  let y = Y, m = M; if (m <= 2) { y -= 1; m += 12; }
  const J = t.put('jd0', jd0(Y, M, Dd), 1, 'JD0 = INT(365.25(Y+4716)) + INT(30.6001(M+1)) + D - 1537.5',
    { given: { Y, M, D: Dd, Yc: y, Mc: m } });
  const n = t.put('n', J - 2451545.0, 1, 'n = JD0 - 2451545.0');
  const H = t.put('ut1h', d.getUTCHours() + d.getUTCMinutes() / 60 + (secs + inp.dut1) / 3600, DP.hour,
    'H = h + m/60 + (s + DUT1)/3600', { given: { h: d.getUTCHours(), m: d.getUTCMinutes(), s: +secs.toFixed(3), dut1: inp.dut1 } });
  const g = t.put('gmstRaw', 100.46061837 + 0.98564736629 * n + 15.04106864 * H, DP.deg,
    'GMST = 100.46061837 + 0.98564736629 n + 15.04106864 H');
  const G = t.put('gmst', wrap360(g), DP.deg, 'GMST - 360 x INT(GMST/360)');
  return G;
}

/* Bennett's refraction (arcmin) for an apparent altitude h' in degrees,
   scaled for pressure and temperature. */
function refrStep(t, k, hApp, P, T) {
  const r = t.put(`r${k}`, 1 / tanD(hApp + 7.31 / (hApp + 4.4)) * (P / 1010) * (283 / (273 + T)), DP.arcmin,
    "R = 1/tan(h' + 7.31/(h' + 4.4)) x (P/1010) x (283/(273+T))   [arcmin]");
  return t.put(`h${k}`, hApp - r / 60, DP.deg, "h = h' - R/60");
}

/* A star's direction in Earth-fixed axes: its ground point is at latitude
   delta and longitude L = alpha' - GMST. */
function starVec(t, k, s, G) {
  const L = t.put(`L${k}`, wrap180(s.alphaP - G), DP.deg, "L = alpha' - GMST   (between -180 and 180)");
  const x = t.put(`x${k}`, cosD(s.delta) * cosD(L), DP.comp, 'x = cos(delta) cos(L)');
  const y = t.put(`y${k}`, cosD(s.delta) * sinD(L), DP.comp, 'y = cos(delta) sin(L)');
  const z = t.put(`z${k}`, sinD(s.delta), DP.comp, 'z = sin(delta)');
  return [x, y, z];
}

/* ------------------------------------------------------------ two stars
   The zenith Z is a unit vector with Z.S1 = sin h1 and Z.S2 = sin h2.
   Write Z = a S1 + b S2 + c (S1 x S2) and solve:
     a = (sin h1 - s sin h2)/(1 - s^2),  b = (sin h2 - s sin h1)/(1 - s^2),
     c^2 = (1 - a^2 - b^2 - 2ab s)/(1 - s^2),   s = S1.S2.
   c > 0 when star 2 is on your LEFT as you face star 1 (its azimuth is
   between A1 - 180 and A1); otherwise c < 0. */
export function twoStar(inp, { round = true } = {}) {
  const t = tape(round);
  const P = inp.P ?? 1010, T = inp.T ?? 25;
  const G = timeSteps(t, inp);
  const [s1, s2] = inp.stars;
  const h1 = refrStep(t, 1, s1.hApp, P, T), h2 = refrStep(t, 2, s2.hApp, P, T);
  const S1 = starVec(t, 1, s1, G), S2 = starVec(t, 2, s2, G);
  const s = t.put('s', S1[0] * S2[0] + S1[1] * S2[1] + S1[2] * S2[2], DP.comp, 's = x1 x2 + y1 y2 + z1 z2');
  const q1 = t.put('sh1', sinD(h1), DP.comp, 'sin h1'), q2 = t.put('sh2', sinD(h2), DP.comp, 'sin h2');
  const k = t.put('k', 1 - s * s, DP.comp, 'k = 1 - s^2');
  const a = t.put('a', (q1 - s * q2) / k, DP.comp, 'a = (sin h1 - s sin h2)/k');
  const b = t.put('b', (q2 - s * q1) / k, DP.comp, 'b = (sin h2 - s sin h1)/k');
  const N = [
    t.put('Nx', S1[1] * S2[2] - S1[2] * S2[1], DP.comp, 'Nx = y1 z2 - z1 y2'),
    t.put('Ny', S1[2] * S2[0] - S1[0] * S2[2], DP.comp, 'Ny = z1 x2 - x1 z2'),
    t.put('Nz', S1[0] * S2[1] - S1[1] * S2[0], DP.comp, 'Nz = x1 y2 - y1 x2'),
  ];
  const c2 = t.put('c2', (1 - a * a - b * b - 2 * a * b * s) / k, DP.comp, 'c^2 = (1 - a^2 - b^2 - 2ab s)/k');
  const sign = inp.leftOf ? 1 : -1;
  const c = t.put('c', sign * Math.sqrt(Math.max(0, c2)), DP.comp, inp.leftOf ? 'c = +sqrt(c^2)' : 'c = -sqrt(c^2)', { sign });
  const Z = [0, 1, 2].map(i => t.put(['Zx', 'Zy', 'Zz'][i], a * S1[i] + b * S2[i] + c * N[i], DP.comp, `Z${'xyz'[i]} = a ${'xyz'[i]}1 + b ${'xyz'[i]}2 + c N${'xyz'[i]}`));
  const r = t.put('rxy', Math.hypot(Z[0], Z[1]), DP.comp, 'r = sqrt(Zx^2 + Zy^2)   [Pol(Zx, Zy)]');
  const lon = t.put('lon', atan2D(Z[1], Z[0]), DP.deg, 'lon = angle of (Zx, Zy)   [Pol(Zx, Zy) gives it]');
  const lat = t.put('lat', Math.atan(Z[2] / r) / D, DP.deg, 'lat = tan^-1(Zz / r)');
  return { lat, lon, steps: t.steps, inconsistent: c2 < 0 };
}

/* ------------------------------------------------------------ Polaris + one star
   Latitude from Polaris:
     lat = h - p cos(LHA) + (p^2/2) sin^2(LHA) tan(h) [p in radians for the
     last term; written below in degrees as p^2 x 0.0087266],
   with p = 90 - delta and LHA = GMST + lon - alpha'. The longitude it needs
   comes from the second star, so the two are done twice; the second pass
   fixes the error of the first guess. */
export function polarisPlusStar(inp, { round = true, lonGuess = 100, passes = 2 } = {}) {
  const t = tape(round);
  const P = inp.P ?? 1010, T = inp.T ?? 25;
  const G = timeSteps(t, inp);
  const [pol, s2] = inp.stars;
  const hp = refrStep(t, 1, pol.hApp, P, T), h2 = refrStep(t, 2, s2.hApp, P, T);
  const p = t.put('p', 90 - pol.delta, DP.deg, 'p = 90 - delta(Polaris)');
  let lon = t.put('lon0', lonGuess, DP.deg, 'first guess of longitude'), lat;
  for (let k = 1; k <= passes; k++) {
    const lha = t.put(`LHAp${k}`, wrap360(G + lon - pol.alphaP), DP.deg, "LHA = GMST + lon - alpha'(Polaris)");
    lat = t.put(`lat${k}`, hp - p * cosD(lha) + p * p * 0.0087266 * sinD(lha) ** 2 * tanD(hp), DP.deg,
      'lat = h - p cos(LHA) + 0.0087266 p^2 sin^2(LHA) tan(h)');
    const cl = t.put(`cosLHA${k}`, (sinD(h2) - sinD(lat) * sinD(s2.delta)) / (cosD(lat) * cosD(s2.delta)), DP.comp,
      'cos(LHA2) = (sin h2 - sin(lat) sin(delta2)) / (cos(lat) cos(delta2))');
    const ac = t.put(`acos${k}`, acosD(cl), DP.deg, 'cos^-1');
    const lha2 = t.put(`LHA2_${k}`, s2.east ? 360 - ac : ac, DP.deg, s2.east ? 'star is EAST: LHA2 = 360 - cos^-1(...)' : 'star is WEST: LHA2 = cos^-1(...)');
    lon = t.put(`lon${k}`, wrap180(lha2 - G + s2.alphaP), DP.deg, "lon = LHA2 - GMST + alpha'2   (between -180 and 180)");
  }
  return { lat, lon, steps: t.steps };
}

/* ------------------------------------------------------------ destination
   Haversine on a sphere of radius 6371.0 km and the starting bearing. */
export function destination(from, to, { round = true } = {}) {
  const t = tape(round);
  const dphi = t.put('dphi', to.lat - from.lat, DP.deg, 'dlat = lat2 - lat1');
  const dl = t.put('dlon', wrap180(to.lon - from.lon), DP.deg, 'dlon = lon2 - lon1');
  const a = t.put('hav', sinD(dphi / 2) ** 2 + cosD(from.lat) * cosD(to.lat) * sinD(dl / 2) ** 2, 9,
    'a = sin^2(dlat/2) + cos(lat1) cos(lat2) sin^2(dlon/2)');
  const km = t.put('km', 2 * 6371.0 * asinD(Math.sqrt(a)) * D, DP.km, 'd = 2 x 6371.0 x sin^-1(sqrt(a))   [radians mode, or x pi/180]');
  const y = t.put('by', sinD(dl) * cosD(to.lat), DP.comp, 'y = sin(dlon) cos(lat2)');
  const x = t.put('bx', cosD(from.lat) * sinD(to.lat) - sinD(from.lat) * cosD(to.lat) * cosD(dl), DP.comp,
    'x = cos(lat1) sin(lat2) - sin(lat1) cos(lat2) cos(dlon)');
  const brg = t.put('brg', wrap360(atan2D(y, x)), 1, 'bearing = angle of (x, y)   [Pol(x, y); add 360 if negative]');
  return { km, bearing: brg, steps: t.steps };
}

/* ------------------------------------------------------------ the table the app gives
   From the app's solution (zenith known), make the numbers a student needs
   for two stars: alpha', delta, and the apparent altitude the camera saw. */
export function tableFor(vecs, lat, lon, ctx, weather = {}) {
  const rc = A.refco(weather.P ?? 1010, weather.T ?? 25, 0.6);
  const fr = A.enu(lat, lon, ctx);
  return vecs.map(v => {
    const [ra, dec] = A.v2radec(v);
    const [h, az] = A.altAz(v, fr);
    const hApp = h + A.refractionFromTrue(h, rc);
    return { alphaP: +wrap360((ra - ctx.eqeq) / D).toFixed(DP.deg), delta: +(dec / D).toFixed(DP.deg),
      hApp: +(hApp / D).toFixed(DP.deg), azDeg: az / D, east: Math.sin(az) > 0 };
  });
}

/* Which two stars to give the student: both 25-75 deg up, as close to 90 deg
   apart in azimuth as possible, brighter is better (easier to recognise).
   The position error from an altitude error dh is about dh / sin(dAz). */
export function pickPair(cands) {
  const ok = cands.filter(c => c.altDeg >= 25 && c.altDeg <= 75);
  let best = null;
  for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) {
    const dA = Math.abs(Math.sin((ok[i].azDeg - ok[j].azDeg) * D));
    const score = dA - 0.03 * (ok[i].mag + ok[j].mag);
    if (dA > 0.5 && (!best || score > best.score)) best = { score, pair: [ok[i], ok[j]], sinDaz: dA };
  }
  if (!best) return null;
  const [p, q] = best.pair;
  // c's sign: star 2 left of star 1 when sin(A1 - A2) > 0
  return { ...best, leftOf: Math.sin((p.azDeg - q.azDeg) * D) > 0 };
}
