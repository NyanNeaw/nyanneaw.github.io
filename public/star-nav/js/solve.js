/* Which stars are these? (plate solving, "lost in space")

   No prior pointing and no known lens. Works from the shapes of triangles of
   bright stars, which do not change with where the camera points or how far
   it zooms.

   INDEX (built once from the catalogue)
     Brightness tiers (to mag 3, 4, 5). In each tier every star makes
     triangles with pairs of its 8 nearest neighbours in that tier. A triangle
     is filed under its shape: sides s1 <= s2 <= s3 (angles on the sky), key
     (s1/s3, s2/s3). Near-isosceles triangles are skipped because their
     corners cannot be told apart.

   SEARCH (per photo)
     For a few guesses of the focal length, turn the brightest image stars
     into directions, make triangles, look up catalogue triangles of the same
     shape, same handedness and similar size, and rotate the catalogue onto
     the image (Kabsch). A hypothesis has to predict two more of the
     brightest image stars before it is checked in full.

   VERIFY
     Project every catalogue star into the image and count image stars that
     land on one. If the camera pointed somewhere else, each image star would
     hit a catalogue star by chance with probability p = (catalogue stars in
     the frame) x (pi r^2) / (frame area). The chance of k or more chance hits
     among n is the binomial tail; the answer is accepted only if that chance,
     times the number of hypotheses tried, is below 1e-9 (configurable).
     That bound on false identifications is the one quoted for goal 2.

   REFINE
     Gauss-Newton on the rotation, focal length and one radial distortion
     term, on pixel residuals, with re-matching and 3-sigma outlier rejection. */

import { dot, cross, norm, sub, add, scale, mxv, mtxv, transpose, angle, D2R, R2D } from './astro.js';

/* ------------------------------------------------------------ camera model */
// camera frame: X right, Y down, Z forward (out of the lens); right-handed
export function pixelToRay(x, y, cam) {
  let xd = (x - cam.cx) / cam.f, yd = (y - cam.cy) / cam.f;
  if (cam.k1) {                                 // undistort r_d = r_u (1 + k1 r_u^2)
    const rd = Math.hypot(xd, yd);
    if (rd > 0) {
      let ru = rd;
      for (let i = 0; i < 6; i++) ru -= (ru * (1 + cam.k1 * ru * ru) - rd) / (1 + 3 * cam.k1 * ru * ru);
      xd *= ru / rd; yd *= ru / rd;
    }
  }
  return norm([xd, yd, 1]);
}
export function rayToPixel(v, cam) {
  if (v[2] <= 1e-6) return null;
  const xu = v[0] / v[2], yu = v[1] / v[2], f = 1 + (cam.k1 || 0) * (xu * xu + yu * yu);
  return [cam.cx + cam.f * xu * f, cam.cy + cam.f * yu * f];
}

function jacobiTop(S) {
  const a = S.map(r => r.slice()), v = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += a[p][q] * a[p][q];
    if (off < 1e-30) break;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 4; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 4; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
    }
  }
  let best = 0; for (let i = 1; i < 4; i++) if (a[i][i] > a[best][best]) best = i;
  return [v[0][best], v[1][best], v[2][best], v[3][best]];
}

/* Kabsch / Horn: rotation R (3x3) minimising sum w |R a_i - b_i|^2 */
export function kabsch(A, B, W) {
  const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < A.length; i++) {
    const w = W ? W[i] : 1;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) H[r][c] += w * A[i][r] * B[i][c];
  }
  // Horn's quaternion method: largest eigenvector of the 4x4 N matrix
  const [[Sxx, Sxy, Sxz], [Syx, Syy, Syz], [Szx, Szy, Szz]] = H;
  const N = [
    [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
    [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
    [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
    [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz]];
  // largest eigenvector of the symmetric 4x4 N (Jacobi rotations)
  const q = jacobiTop(N);
  const [w, x, y, z] = q;
  return [
    [w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z]];
}
const smallRot = (r, w) => { // R * exp([w]x), first order then re-orthonormalised
  const [a, b, c] = w;
  const E = [[1, -c, b], [c, 1, -a], [-b, a, 1]];
  const M = r.map(row => [0, 1, 2].map(j => row[0] * E[0][j] + row[1] * E[1][j] + row[2] * E[2][j]));
  const x = norm([M[0][0], M[1][0], M[2][0]]);
  let y = [M[0][1], M[1][1], M[2][1]];
  y = norm(sub(y, scale(x, dot(x, y))));
  const z = cross(x, y);
  return [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]];
};

/* ------------------------------------------------------------ sphere lookup */
class SphereGrid {
  constructor(vecs, cell = 0.03) {
    this.vecs = vecs; this.cell = cell; this.map = new Map();
    for (let i = 0; i < vecs.length / 3; i++) {
      const k = this.key(vecs[3 * i], vecs[3 * i + 1], vecs[3 * i + 2]);
      let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(i);
    }
  }
  key(x, y, z) { const c = this.cell; return ((Math.floor(x / c) + 64) * 128 + (Math.floor(y / c) + 64)) * 128 + (Math.floor(z / c) + 64); }
  nearest(v, maxAng, filter) {
    const c = this.cell, bx = Math.floor(v[0] / c), by = Math.floor(v[1] / c), bz = Math.floor(v[2] / c);
    const span = Math.ceil(maxAng / c);
    let best = -1, bd = Math.cos(maxAng);
    for (let dx = -span; dx <= span; dx++) for (let dy = -span; dy <= span; dy++) for (let dz = -span; dz <= span; dz++) {
      const a = this.map.get(((bx + dx + 64) * 128 + (by + dy + 64)) * 128 + (bz + dz + 64));
      if (!a) continue;
      for (const i of a) {
        if (filter && !filter(i)) continue;
        const d = v[0] * this.vecs[3 * i] + v[1] * this.vecs[3 * i + 1] + v[2] * this.vecs[3 * i + 2];
        if (d > bd) { bd = d; best = i; }
      }
    }
    return best;
  }
}

/* ------------------------------------------------------------ index */
const KEY_BINS = 100;
export function buildIndex(vecs, mags, opts = {}) {
  const tiers = opts.tiers || [3.0, 4.0, 5.0];
  const K = opts.neighbours || 8, maxSide = (opts.maxSideDeg || 40) * D2R, minSide = (opts.minSideDeg || 1.0) * D2R;
  const n = mags.length, V = i => [vecs[3 * i], vecs[3 * i + 1], vecs[3 * i + 2]];
  const seen = new Set(), tri = [];
  const cosMax = Math.cos(maxSide);
  for (const lim of tiers) {
    const ids = []; for (let i = 0; i < n; i++) if (mags[i] <= lim) ids.push(i);
    for (const i of ids) {
      const vi = V(i), nb = [];
      for (const j of ids) {
        if (j === i) continue;
        const d = vi[0] * vecs[3 * j] + vi[1] * vecs[3 * j + 1] + vi[2] * vecs[3 * j + 2];
        if (d > cosMax) nb.push([d, j]);
      }
      nb.sort((a, b) => b[0] - a[0]);
      const near = nb.slice(0, K).map(x => x[1]);
      for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) {
        const t = [i, near[a], near[b]].sort((p, q) => p - q), key = t.join(',');
        if (seen.has(key)) continue; seen.add(key);
        const sh = triShape(V(t[0]), V(t[1]), V(t[2]));
        if (!sh || sh.s1 < minSide) continue;
        tri.push({ v: sh.order.map(o => t[o]), k1: sh.k1, k2: sh.k2, s3: sh.s3, hand: sh.hand });
      }
    }
  }
  // file the triangles in a 2-D grid of shape keys
  const buckets = Array.from({ length: KEY_BINS * KEY_BINS }, () => []);
  tri.forEach((t, i) => buckets[Math.min(KEY_BINS - 1, (t.k1 * KEY_BINS) | 0) * KEY_BINS + Math.min(KEY_BINS - 1, (t.k2 * KEY_BINS) | 0)].push(i));
  return { tri, buckets, grid: new SphereGrid(vecs), vecs, mags };
}

/* sides s1<=s2<=s3; order = [vertex opposite s1, opposite s2, opposite s3];
   hand = sign of the triple product in that order */
function triShape(a, b, c, minGap = 0.015) {
  const sa = angle(b, c), sb = angle(a, c), sc = angle(a, b); // side opposite a, b, c
  const s = [[sa, 0], [sb, 1], [sc, 2]].sort((p, q) => p[0] - q[0]);
  if (s[2][0] <= 0) return null;
  const k1 = s[0][0] / s[2][0], k2 = s[1][0] / s[2][0];
  if (k2 - k1 < minGap || 1 - k2 < minGap) return null;     // corners not distinguishable
  const P = [a, b, c], o = s.map(x => x[1]);
  const hand = Math.sign(dot(cross(sub(P[o[1]], P[o[0]]), sub(P[o[2]], P[o[0]])), P[o[0]]));
  return { s1: s[0][0], s2: s[1][0], s3: s[2][0], k1, k2, order: o, hand };
}

/* ------------------------------------------------------------ statistics */
function logBinomTail(n, k, p) { // log10 P(X >= k), X ~ Bin(n, p)
  if (k <= 0) return 0;
  if (p <= 0) return -300;
  let lt = -Infinity;
  const lp = Math.log(p), lq = Math.log1p(-p);
  let lc = 0; for (let i = 1; i <= k; i++) lc += Math.log(n - i + 1) - Math.log(i);
  for (let i = k; i <= n; i++) {
    const term = lc + i * lp + (n - i) * lq;
    lt = Math.max(lt, term) + Math.log1p(Math.exp(-Math.abs(lt - term)));
    lc += Math.log(n - i) - Math.log(i + 1);
    if (term < lt - 40) break;
  }
  return lt / Math.LN10;
}

/* ------------------------------------------------------------ match + fit */
function project(R, cam, sky) { return rayToPixel(mtxv(R, sky), cam); } // R: camera -> sky

function matchAll(img, R, cam, idx, magLim, radius, W, H, used) {
  // project catalogue stars to the frame, then nearest image star for each
  const proj = [];
  const axis = [R[0][2], R[1][2], R[2][2]];
  const halfDiag = Math.atan(Math.hypot(W, H) / 2 / cam.f) + 0.05;
  const cosR = Math.cos(halfDiag);
  for (let i = 0; i < idx.mags.length; i++) {
    if (idx.mags[i] > magLim) continue;
    const v = [idx.vecs[3 * i], idx.vecs[3 * i + 1], idx.vecs[3 * i + 2]];
    if (dot(v, axis) < cosR) continue;
    const p = project(R, cam, v);
    if (!p || p[0] < 0 || p[1] < 0 || p[0] >= W || p[1] >= H) continue;
    if (used && used[i]) continue;
    proj.push([p[0], p[1], i]);
  }
  // bucket the projections
  const cell = Math.max(radius * 2, 8), gx = Math.ceil(W / cell) + 1, g = new Map();
  for (const p of proj) { const k = ((p[1] / cell) | 0) * gx + ((p[0] / cell) | 0); let a = g.get(k); if (!a) g.set(k, a = []); a.push(p); }
  const pairs = [], taken = new Set();
  img.forEach((s, j) => {
    const bx = (s.x / cell) | 0, by = (s.y / cell) | 0; let best = null, bd = radius * radius;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = g.get((by + dy) * gx + bx + dx); if (!a) continue;
      for (const p of a) { const d = (p[0] - s.x) ** 2 + (p[1] - s.y) ** 2; if (d < bd && !taken.has(p[2])) { bd = d; best = p; } }
    }
    if (best) { taken.add(best[2]); pairs.push({ img: j, cat: best[2], d: Math.sqrt(bd) }); }
  });
  return { pairs, nProj: proj.length };
}

function refine(img, pairs, R, cam, idx, iters = 8) {
  let r = R, c = { ...cam };
  const fitK1 = pairs.length >= 12;
  for (let it = 0; it < iters; it++) {
    const npar = fitK1 ? 5 : 4;
    const JTJ = Array.from({ length: npar }, () => new Array(npar).fill(0)), JTr = new Array(npar).fill(0);
    const resid = (rr, cc, p) => {
      const v = [idx.vecs[3 * p.cat], idx.vecs[3 * p.cat + 1], idx.vecs[3 * p.cat + 2]];
      const q = project(rr, cc, v); if (!q) return null;
      return [q[0] - img[p.img].x, q[1] - img[p.img].y];
    };
    const h = 1e-6;
    for (const p of pairs) {
      const r0 = resid(r, c, p); if (!r0) continue;
      const J = [];
      for (let k = 0; k < 3; k++) { const w = [0, 0, 0]; w[k] = h; const q = resid(smallRot(r, w), c, p); J.push([(q[0] - r0[0]) / h, (q[1] - r0[1]) / h]); }
      { const q = resid(r, { ...c, f: c.f * (1 + h) }, p); J.push([(q[0] - r0[0]) / h, (q[1] - r0[1]) / h]); }
      if (fitK1) { const q = resid(r, { ...c, k1: (c.k1 || 0) + h }, p); J.push([(q[0] - r0[0]) / h, (q[1] - r0[1]) / h]); }
      for (let a = 0; a < npar; a++) {
        for (let b = 0; b < npar; b++) JTJ[a][b] += J[a][0] * J[b][0] + J[a][1] * J[b][1];
        JTr[a] += J[a][0] * r0[0] + J[a][1] * r0[1];
      }
    }
    for (let a = 0; a < npar; a++) JTJ[a][a] *= 1 + 1e-9;
    const d = solveLin(JTJ, JTr.map(v => -v));
    if (!d) break;
    r = smallRot(r, [d[0], d[1], d[2]]);
    c = { ...c, f: c.f * (1 + d[3]), k1: fitK1 ? (c.k1 || 0) + d[4] : (c.k1 || 0) };
    if (Math.hypot(d[0], d[1], d[2]) < 1e-10 && Math.abs(d[3]) < 1e-10) break;
  }
  return { R: r, cam: c };
}

export function solveLin(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    if (Math.abs(M[p][i]) < 1e-300) return null;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = i + 1; k < n; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

/* ------------------------------------------------------------ the search */
/* stars: [{x,y,flux}] brightest first; W,H image size.
   opts.fPx: known focal length in pixels (EXIF); opts.fovRangeDeg: [min,max]
   diagonal field of view to search; opts.maxImg: image stars used to search;
   opts.logOddsMin: acceptance threshold (log10 of 1/false-alarm chance). */
export function plateSolve(stars, W, H, idx, opts = {}) {
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
  const cx = opts.cx ?? (W - 1) / 2, cy = opts.cy ?? (H - 1) / 2, diag = Math.hypot(W, H);
  const img = stars.slice(0, opts.maxVerify || 120);
  const nSearch = Math.min(opts.maxImg || 24, img.length);
  const falseAlarm = opts.falseAlarm ?? 1e-9;
  const budgetMs = opts.budgetMs ?? 4000;
  let fs;
  if (opts.fPx) fs = [opts.fPx];
  else {
    const [lo, hi] = opts.fovRangeDeg || [12, 110];
    fs = []; for (let fov = hi; fov >= lo; fov /= 1.22) fs.push(diag / 2 / Math.tan(fov * D2R / 2));
    // most phone photos are 1x main camera (~70-78 deg diagonal): try that first
    fs.sort((a, b) => Math.abs(Math.log(a / (diag / 2 / Math.tan(74 * D2R / 2)))) - Math.abs(Math.log(b / (diag / 2 / Math.tan(74 * D2R / 2)))));
  }
  const fTol = opts.fPx ? 0.12 : 0.16;
  const keyTol = opts.keyTol ?? 0.012;
  let hypotheses = 0, verified = 0, best = null, bestAt = -1;
  const quality = res => { const top = Math.min(30, img.length); return res.pairs.filter(p => p.img < top).length / top; };
  const finish = res => {
    // A poor fit near the right pointing usually has the scale a few per cent
    // off, so only the middle of the picture lines up. Try nearby scales from
    // the same pointing and keep whichever explains the most stars.
    if (res.quality < 0.5 && !opts.noRescue) {
      for (const s of [0.94, 0.96, 0.98, 1.02, 1.04, 1.06, 1.08, 1.1]) {
        const r2 = verify(img, res.R, { ...res.cam, f: res.cam.f * s, k1: 0 }, idx, W, H, opts, hypotheses, falseAlarm);
        if (r2 && r2.pairs.length > res.pairs.length) { r2.quality = quality(r2); res = r2; }
      }
    }
    res.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    res.hypotheses = hypotheses; res.verified = verified;
    return res;
  };

  // image triangles: all among the brightest 10, then near-neighbour ones among the rest
  const triIdx = [];
  const nTop = Math.min(10, nSearch);
  for (let a = 0; a < nTop; a++) for (let b = a + 1; b < nTop; b++) for (let c = b + 1; c < nTop; c++) triIdx.push([a, b, c]);
  for (let a = 0; a < nSearch; a++) {
    const nb = [];
    for (let b = 0; b < nSearch; b++) if (b !== a) nb.push([(img[a].x - img[b].x) ** 2 + (img[a].y - img[b].y) ** 2, b]);
    nb.sort((p, q) => p[0] - q[0]);
    const near = nb.slice(0, 6).map(x => x[1]);
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const t = [a, near[i], near[j]].sort((p, q) => p - q);
      if (t[2] >= nTop) triIdx.push(t);
    }
  }
  const seenT = new Set(); const tris = triIdx.filter(t => { const k = t.join(); if (seenT.has(k)) return false; seenT.add(k); return true; });
  tris.sort((p, q) => (p[0] + p[1] + p[2]) - (q[0] + q[1] + q[2]));

  for (const f of fs) {
    const cam0 = { f, cx, cy, k1: 0 };
    const rays = img.map(s => pixelToRay(s.x, s.y, cam0));
    for (const t of tris) {
      if (((typeof performance !== 'undefined' ? performance : Date).now() - t0) > budgetMs) return best ? finish(best) : { ok: false, reason: 'time', hypotheses, verified, ms: budgetMs };
      const sh = triShape(rays[t[0]], rays[t[1]], rays[t[2]]);
      if (!sh) continue;
      const iv = sh.order.map(o => t[o]);
      const b1 = Math.floor((sh.k1 - keyTol) * KEY_BINS), b2 = Math.floor((sh.k1 + keyTol) * KEY_BINS);
      const c1 = Math.floor((sh.k2 - keyTol) * KEY_BINS), c2 = Math.floor((sh.k2 + keyTol) * KEY_BINS);
      for (let bx = Math.max(0, b1); bx <= Math.min(KEY_BINS - 1, b2); bx++) for (let by = Math.max(0, c1); by <= Math.min(KEY_BINS - 1, c2); by++) {
        for (const ti of idx.buckets[bx * KEY_BINS + by]) {
          const ct = idx.tri[ti];
          if (ct.hand !== sh.hand) continue;
          if (Math.abs(ct.k1 - sh.k1) > keyTol || Math.abs(ct.k2 - sh.k2) > keyTol) continue;
          const sc = sh.s3 / ct.s3;                     // angular scale error = focal length error
          if (sc < 1 / (1 + fTol) || sc > 1 + fTol) continue;
          hypotheses++;
          const camH = { ...cam0, f: f * sc };
          const A = iv.map(i => pixelToRay(img[i].x, img[i].y, camH));
          const B = ct.v.map(i => [idx.vecs[3 * i], idx.vecs[3 * i + 1], idx.vecs[3 * i + 2]]);
          const R = kabsch(A, B);                      // camera -> sky
          // two more bright image stars must land on catalogue stars
          let hits = 0, tries = 0;
          const tolAng = Math.max(0.006 * diag / camH.f, 0.004);
          for (let j = 0; j < Math.min(nSearch, img.length) && tries < 10; j++) {
            if (iv.includes(j)) continue; tries++;
            const v = mxv(R, pixelToRay(img[j].x, img[j].y, camH));
            if (idx.grid.nearest(v, tolAng, i => idx.mags[i] <= 5.5) >= 0) hits++;
            if (hits >= 2) break;
          }
          if (hits < Math.min(2, Math.max(0, img.length - 3))) continue;
          verified++;
          const res = verify(img, R, camH, idx, W, H, opts, hypotheses, falseAlarm);
          if (res) {
            // A right answer explains most of the bright stars. One that
            // explains few is a poor fit that happened to pass: keep it, but
            // look a little longer for a better one.
            res.quality = quality(res);
            if (!best || res.pairs.length > best.pairs.length) best = res;
            if (res.quality >= 0.5 || verified - bestAt > 60) return finish(best);
            if (bestAt < 0) bestAt = verified;
          }
          if (best && ((typeof performance !== 'undefined' ? performance : Date).now() - t0) > budgetMs * 0.8) return finish(best);
        }
      }
    }
  }
  if (best) return finish(best);
  return { ok: false, reason: 'nomatch', hypotheses, verified, ms: (typeof performance !== 'undefined' ? performance : Date).now() - t0 };
}

function verify(img, R0, cam0, idx, W, H, opts, hypotheses, falseAlarm) {
  const diag = Math.hypot(W, H);
  // coarse: bright catalogue, wide radius; fit; then fainter and tighter
  let R = R0, cam = cam0, pairs = [];
  const steps = [[4.5, 0.012 * diag], [5.5, 0.006 * diag], [opts.magLimit ?? 6.0, Math.max(0.0025 * diag, 3)], [opts.magLimit ?? 6.0, Math.max(0.0015 * diag, 2.5)]];
  let nProj = 0, radius = 0;
  for (const [ml, rad] of steps) {
    const m = matchAll(img, R, cam, idx, ml, rad, W, H);
    pairs = m.pairs; nProj = m.nProj; radius = rad;
    if (pairs.length < 4) return null;
    const fit = refine(img, pairs, R, cam, idx, 6);
    R = fit.R; cam = fit.cam;
    if (!(cam.f > 0.05 * diag && cam.f < 20 * diag) || Math.abs(cam.k1) > 0.15) return null;
  }
  // how faint does this picture go? fit a zero point to the matched stars and
  // read off the catalogue magnitude of the faintest image star; matching to
  // fainter catalogue stars would only invite chance hits
  let magLim = opts.magLimit ?? 6.0;
  if (pairs.length >= 6) {
    const d = pairs.map(p => -2.5 * Math.log10(Math.max(img[p.img].flux, 1e-9)) - idx.mags[p.cat]).sort((a, b) => a - b);
    const zp = d[d.length >> 1];
    const faintest = Math.max(...img.map(s => -2.5 * Math.log10(Math.max(s.flux, 1e-9)))) - zp;
    magLim = Math.min(magLim, Math.max(faintest + 0.7, 3.0));
  }
  // final matching: shrink the radius to 3.5 sigma of the fit's own scatter,
  // re-match, refit, until it settles (a true match falls outside 3.5 sigma
  // 0.2% of the time)
  let m, sig = Infinity;
  for (let pass = 0; pass < 4; pass++) {
    const comp = [];
    for (const p of pairs) { const q = project(R, cam, [idx.vecs[3 * p.cat], idx.vecs[3 * p.cat + 1], idx.vecs[3 * p.cat + 2]]); if (q) comp.push(Math.abs(q[0] - img[p.img].x), Math.abs(q[1] - img[p.img].y)); }
    comp.sort((a, b) => a - b);
    sig = 1.4826 * comp[comp.length >> 1];
    const nr = Math.min(radius, Math.max(3.5 * sig, 1.2));
    m = matchAll(img, R, cam, idx, magLim, nr, W, H);
    if (m.pairs.length < 5) return null;
    pairs = m.pairs; nProj = m.nProj;
    const fit = refine(img, pairs, R, cam, idx, 6); R = fit.R; cam = fit.cam;
    if (Math.abs(nr - radius) < 0.05 * radius && pass > 0) { radius = nr; break; }
    radius = nr;
  }
  // brightness check: image magnitude -2.5 log10(flux) should follow the
  // catalogue magnitude with one zero point; a match more than 1.5 mag off
  // is a speck or a planet that happened to land on a faint star
  if (pairs.length >= 8) {
    const d = pairs.map(p => -2.5 * Math.log10(Math.max(img[p.img].flux, 1e-9)) - idx.mags[p.cat]).sort((a, b) => a - b);
    const zp = d[d.length >> 1];
    const mad = 1.4826 * d.map(v => Math.abs(v - zp)).sort((a, b) => a - b)[d.length >> 1];
    const tol = Math.max(1.5, 3 * mad);
    pairs = pairs.filter(p => Math.abs(-2.5 * Math.log10(Math.max(img[p.img].flux, 1e-9)) - idx.mags[p.cat] - zp) < tol);
  }
  // significance against chance
  const n = img.length, k = pairs.length;
  const p = Math.min(0.5, nProj * Math.PI * radius * radius / (W * H));
  // The fit has five free numbers (three for the turn, focal length, lens
  // bend), enough to pull about two chance stars into line. So two matches
  // are scored as already spent; with one, a 15-star frame locked onto the
  // wrong sky once in about 8,500 simulated frames.
  const logP = logBinomTail(n, k - (opts.spent ?? 2), p);
  const logOdds = -(logP + Math.log10(Math.max(1, hypotheses)));
  if (k < (opts.minMatches ?? 7) || logOdds < -Math.log10(falseAlarm)) return null;
  // A match is ambiguous when another catalogue star, no more than 1.5 mag
  // fainter than the picture's limit, lands within 2.5 match radii: one blob
  // on a phone sensor cannot say which of the two it is. Ambiguous matches
  // are named as both and left out of the fit.
  {
    const amb = matchAmbiguity(img, pairs, R, cam, idx, magLim + 1.5, Math.max(2.5 * radius, 2.5), W, H);
    pairs = pairs.map((p, i) => ({ ...p, ambiguous: amb[i] }));
  }
  // A star is NAMED only when it sits within 2.5 sigma of its predicted spot
  // and, once there are enough stars for a zero point, within 1 mag of its
  // predicted brightness. The rest still count toward the significance test
  // but are not named and not used in the position fit.
  {
    const comp = [];
    const rr = pairs.map(p => { const q = project(R, cam, [idx.vecs[3 * p.cat], idx.vecs[3 * p.cat + 1], idx.vecs[3 * p.cat + 2]]); comp.push(Math.abs(q[0] - img[p.img].x), Math.abs(q[1] - img[p.img].y)); return Math.hypot(q[0] - img[p.img].x, q[1] - img[p.img].y); });
    comp.sort((a, b) => a - b);
    const sg = Math.max(1.4826 * comp[comp.length >> 1], 0.15);
    let zp = null;
    if (pairs.length >= 5) { const d = pairs.map(p => -2.5 * Math.log10(Math.max(img[p.img].flux, 1e-9)) - idx.mags[p.cat]).sort((a, b) => a - b); zp = d[d.length >> 1]; }
    // a match much fainter than every other match is more likely a speck that
    // landed on a star too faint for this picture than that star itself
    const ms = pairs.map(p => idx.mags[p.cat]).sort((a, b) => b - a);
    const gapLim = pairs.length >= 5 ? ms[1] + 0.75 : Infinity;
    pairs = pairs.map((p, i) => ({ ...p, confirmed: !p.ambiguous && rr[i] < 2.5 * sg && idx.mags[p.cat] <= gapLim && (zp == null || Math.abs(-2.5 * Math.log10(Math.max(img[p.img].flux, 1e-9)) - idx.mags[p.cat] - zp) < 1.0) }));
  }
  const res = pairs.map(p => { const q = project(R, cam, [idx.vecs[3 * p.cat], idx.vecs[3 * p.cat + 1], idx.vecs[3 * p.cat + 2]]); return [q[0] - img[p.img].x, q[1] - img[p.img].y]; });
  const rms = Math.sqrt(res.reduce((a, r) => a + r[0] * r[0] + r[1] * r[1], 0) / res.length / 2);
  return { ok: true, R, cam, pairs: pairs.map((p, i) => ({ ...p, dx: res[i][0], dy: res[i][1] })), rmsPx: rms, logOdds, nProj, matchRadius: radius, nImg: n };
}

function matchAmbiguity(img, pairs, R, cam, idx, magLim, rad, W, H) {
  const axis = [R[0][2], R[1][2], R[2][2]], cosR = Math.cos(Math.atan(Math.hypot(W, H) / 2 / cam.f) + 0.05);
  const proj = [];
  for (let i = 0; i < idx.mags.length; i++) {
    if (idx.mags[i] > magLim) continue;
    const v = [idx.vecs[3 * i], idx.vecs[3 * i + 1], idx.vecs[3 * i + 2]];
    if (dot(v, axis) < cosR) continue;
    const q = project(R, cam, v); if (q) proj.push([q[0], q[1], i]);
  }
  return pairs.map(p => { const s = img[p.img]; return proj.some(q => q[2] !== p.cat && (q[0] - s.x) ** 2 + (q[1] - s.y) ** 2 < rad * rad); });
}

/* Refit the rotation (focal length and distortion fixed) to new catalogue
   vectors for the same matched stars: used after refraction and diurnal
   aberration are applied for the estimated zenith. */
export function refitRotation(img, pairs, R, cam, vecsFor) {
  const idxLike = { vecs: vecsFor };
  let r = R;
  for (let it = 0; it < 4; it++) {
    const fit = refine(img, pairs, r, cam, idxLike, 4);
    r = fit.R;
  }
  return r;
}

/* Fit only the rotation with fixed camera parameters, for the final pass. */
export function refineRotationOnly(img, pairs, R, cam, vecs) {
  let r = R;
  for (let it = 0; it < 6; it++) {
    const JTJ = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], JTr = [0, 0, 0], h = 1e-7;
    for (const p of pairs) {
      const v = [vecs[3 * p.cat], vecs[3 * p.cat + 1], vecs[3 * p.cat + 2]];
      const q0 = project(r, cam, v); if (!q0) continue;
      const r0 = [q0[0] - img[p.img].x, q0[1] - img[p.img].y];
      const J = [0, 1, 2].map(k => { const w = [0, 0, 0]; w[k] = h; const q = project(smallRot(r, w), cam, v); return [(q[0] - q0[0]) / h, (q[1] - q0[1]) / h]; });
      for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) JTJ[a][b] += J[a][0] * J[b][0] + J[a][1] * J[b][1]; JTr[a] -= J[a][0] * r0[0] + J[a][1] * r0[1]; }
    }
    const d = solveLin(JTJ, JTr); if (!d) break;
    r = smallRot(r, d);
    if (Math.hypot(...d) < 1e-12) break;
  }
  return r;
}

/* Covariance of the camera's pointing from the fit (radians^2), for the
   error estimate: sigma_px^2 (J^T J)^-1 for the three rotation angles. */
export function rotationCovariance(img, pairs, R, cam, vecs, sigmaPx) {
  const JTJ = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], h = 1e-7;
  for (const p of pairs) {
    const v = [vecs[3 * p.cat], vecs[3 * p.cat + 1], vecs[3 * p.cat + 2]];
    const q0 = project(R, cam, v); if (!q0) continue;
    const J = [0, 1, 2].map(k => { const w = [0, 0, 0]; w[k] = h; const q = project(smallRot(R, w), cam, v); return [(q[0] - q0[0]) / h, (q[1] - q0[1]) / h]; });
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) JTJ[a][b] += J[a][0] * J[b][0] + J[a][1] * J[b][1];
  }
  const inv = [0, 1, 2].map(i => solveLin(JTJ, [0, 1, 2].map(j => (i === j ? 1 : 0))));
  return inv.map(r => r.map(v => v * sigmaPx * sigmaPx));
}
export { smallRot, SphereGrid, logBinomTail, verify, refine };
