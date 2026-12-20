// Identify the stars in the two attached photos (no EXIF: unknown lens, no tilt).
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import * as A from '../../public/star-nav/js/astro.js';
import { detectStars, luminance } from '../../public/star-nav/js/detect.js';
import { buildIndex, plateSolve } from '../../public/star-nav/js/solve.js';
const root = new URL('../../public/star-nav/data/', import.meta.url);
const stars = JSON.parse(fs.readFileSync(new URL('stars.json', root))).stars;
const eop = JSON.parse(fs.readFileSync(new URL('eop.json', root)));
const photos = [
  { file: process.argv[2], name: '1000025151.jpg', utc: Date.UTC(2025, 8, 16, 14, 21) },
  { file: process.argv[3], name: '1000025150.jpg', utc: Date.UTC(2025, 8, 16, 14, 28) },
];
const LOEI = [17.49 * A.D2R, 101.72 * A.D2R];
const out = [];
for (const ph of photos) {
  const ctx = A.makeContext(ph.utc, eop);
  const vecs = A.apparentCatalog(stars, ctx);
  const idx = buildIndex(vecs, stars.map(s => s[6]));
  const [w, h] = execSync(`python3 -c "from PIL import Image; im=Image.open('${ph.file}'); print(*im.size)"`).toString().trim().split(' ').map(Number);
  const raw = execSync(`python3 -c "import sys;from PIL import Image; sys.stdout.buffer.write(Image.open('${ph.file}').convert('RGBA').tobytes())"`, { maxBuffer: 1 << 28 });
  const t0 = performance.now();
  const det = detectStars(luminance(raw, w, h), w, h, { sigma: 5 });
  const t1 = performance.now();
  const r = plateSolve(det.stars, w, h, idx, { budgetMs: 20000 });
  if (r.ok) r.pairs = r.pairs.filter(p => p.confirmed);
  const t2 = performance.now();
  const rec = { photo: ph.name, size: [w, h], detected: det.stars.length, detectMs: +(t1 - t0).toFixed(0), solveMs: +(t2 - t1).toFixed(0), ok: r.ok, hypotheses: r.hypotheses };
  if (r.ok) {
    const axis = [r.R[0][2], r.R[1][2], r.R[2][2]];
    const [ra, dec] = A.v2radec(axis);
    const fr = A.enu(LOEI[0], LOEI[1], ctx);
    const [alt, az] = A.altAz(axis, fr);
    // the camera's "up" in the picture (-Y) gives the roll
    const fovDiag = 2 * Math.atan(Math.hypot(w, h) / 2 / r.cam.f) * A.R2D;
    Object.assign(rec, {
      matched: r.pairs.length, rmsPx: +r.rmsPx.toFixed(2), log10Odds: +r.logOdds.toFixed(1), fPx: +r.cam.f.toFixed(1), k1: +r.cam.k1.toFixed(4), fovDiagDeg: +fovDiag.toFixed(2),
      centre: { raDeg: +(ra * A.R2D).toFixed(4), decDeg: +(dec * A.R2D).toFixed(4) },
      centreSeenFromLoei: { altDeg: +(alt * A.R2D).toFixed(2), azDeg: +(az * A.R2D).toFixed(2) },
      stars: r.pairs.map(p => { const s = stars[p.cat]; const fr2 = A.altAz([vecs[3 * p.cat], vecs[3 * p.cat + 1], vecs[3 * p.cat + 2]], fr); return { hip: s[0], name: s[8] || s[9], vmag: s[6], x: +det.stars[p.img].x.toFixed(1), y: +det.stars[p.img].y.toFixed(1), residPx: +Math.hypot(p.dx, p.dy).toFixed(2), altLoeiDeg: +(fr2[0] * A.R2D).toFixed(3), azLoeiDeg: +(fr2[1] * A.R2D).toFixed(3) }; }),
    });
    // planets in the frame
    rec.planetsInFrame = A.planetsApparent(ctx).filter(p => A.dot(p.v, axis) > Math.cos(fovDiag / 2 * A.D2R)).map(p => p.name);
  }
  out.push(rec);
  console.error(ph.name, rec.ok, rec.matched, rec.solveMs, 'ms', rec.fovDiagDeg, rec.centre, rec.centreSeenFromLoei);
}
fs.writeFileSync(new URL('../results/photos_solved.json', import.meta.url), JSON.stringify(out, null, 1));
