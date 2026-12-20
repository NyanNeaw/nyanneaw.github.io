// Closes the one loophole in MATH_TH.md section 1 ("no position without tilt").
// The star pattern in a photo depends on where "up" is only through
// refraction (stars are lifted toward the zenith by about 58" tan z) and
// diurnal aberration (0.3"). So in principle a photo alone says where the
// zenith is. How well? Fisher information for photo 1's real star layout
// (95 matched stars, results/photos_solved.json): unknowns are the camera's
// rotation (3), focal length, radial distortion k1 and the zenith (2).
// Output: 1-sigma of the zenith direction, in degrees and km on the ground.
//   node zenith_from_refraction.mjs
import fs from 'node:fs';
const P = JSON.parse(fs.readFileSync(new URL('../results/photos_solved.json', import.meta.url)))[0];
const D = Math.PI / 180, AS = D / 3600;
const [W, H] = P.size, f0 = P.fPx, cx = W / 2, cy = H / 2;
const norm = v => { const n = Math.hypot(...v); return v.map(x => x / n); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// true directions in the camera frame from the measured pixels (pinhole, good enough for a layout)
const W0 = P.stars.map(s => norm([(s.x - cx) / f0, (s.y - cy) / f0, 1]));
// the zenith in the camera frame: least squares of w . Z = sin(alt)
const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bv = [0, 0, 0];
P.stars.forEach((s, i) => { for (let r = 0; r < 3; r++) { bv[r] += W0[i][r] * Math.sin(s.altLoeiDeg * D); for (let c = 0; c < 3; c++) A[r][c] += W0[i][r] * W0[i][c]; } });
const solve3 = (M, y) => { const m = M.map((r, i) => [...r, y[i]]); for (let i = 0; i < 3; i++) { let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k; [m[i], m[p]] = [m[p], m[i]]; for (let k = 0; k < 3; k++) if (k !== i) { const t = m[k][i] / m[i][i]; for (let c = i; c < 4; c++) m[k][c] -= t * m[i][c]; } } return m.map((r, i) => r[3] / r[i]); };
const Z0 = norm(solve3(A, bv));
const ROT = (v, a) => { // small rotation by vector a
  const [x, y, z] = v; return norm([x + a[1] * z - a[2] * y, y + a[2] * x - a[0] * z, z + a[0] * y - a[1] * x]); };
// pixels predicted from parameters p = [ax, ay, az, df, k1, zx, zy]
const ex = norm([1, 0, -Z0[0] / Z0[2]]), ey = norm([Z0[1] * ex[2] - Z0[2] * ex[1], Z0[2] * ex[0] - Z0[0] * ex[2], Z0[0] * ex[1] - Z0[1] * ex[0]]);
function pix(p) {
  const Z = norm(Z0.map((z, i) => z + p[5] * ex[i] + p[6] * ey[i]));
  const out = [];
  for (const w0 of W0) {
    const w = ROT(w0, [p[0], p[1], p[2]]);
    const cz = dot(w, Z), zd = Math.acos(Math.min(1, cz));
    const R = 58.3 * AS * Math.tan(zd);                     // lift toward the zenith
    const t = norm(Z.map((zc, i) => zc - cz * w[i]));       // tangent toward the zenith
    const wa = norm(w.map((x, i) => x + R * t[i]));
    const u = wa[0] / wa[2], v = wa[1] / wa[2], r2 = u * u + v * v, d = 1 + p[4] * r2, f = f0 * (1 + p[3]);
    out.push(cx + f * u * d, cy + f * v * d);
  }
  return out;
}
const p0 = [0, 0, 0, 0, 0, 0, 0], y0 = pix(p0), h = [1e-6, 1e-6, 1e-6, 1e-6, 1e-6, 1e-3, 1e-3];
const J = p0.map((_, j) => { const p = [...p0]; p[j] += h[j]; const y = pix(p); return y.map((v, i) => (v - y0[i]) / h[j]); });
const F = J.map(a => J.map(b => a.reduce((s, x, i) => s + x * b[i], 0)));
// invert the 7x7 Fisher matrix (Gauss-Jordan)
const n = F.length, M = F.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i]; for (let c = 0; c < 2 * n; c++) M[i][c] /= d; for (let k = 0; k < n; k++) if (k !== i) { const t = M[k][i]; for (let c = 0; c < 2 * n; c++) M[k][c] -= t * M[i][c]; } }
const C = M.map(r => r.slice(n));
const out = { photo: P.photo, stars: W0.length, zenithFromAxisDeg: +(Math.acos(Z0[2]) / D).toFixed(2), rows: [] };
for (const sigPx of [0.84, 0.15, 0.05]) {
  const sz = Math.sqrt((C[5][5] + C[6][6]) / 2) * sigPx;
  out.rows.push({ centroidSigmaPx: sigPx, zenithSigmaDeg: +(sz / D).toFixed(1), groundSigmaKm: Math.round(sz * 6371) });
}
console.log(JSON.stringify(out, null, 1));
fs.writeFileSync(new URL('../results/zenith_from_refraction.json', import.meta.url), JSON.stringify({ note: 'Fisher-information bound from photo 1 real star layout; refraction model 58.3" tan z; unknowns: rotation, focal length, k1, zenith', ...out }, null, 1));
