// The stars the app named in the two attached photos: their airless
// altitude and azimuth from Loei at the stated times, by the app engine.
import fs from 'node:fs';
import * as A from '../../public/star-nav/js/astro.js';
const root = new URL('../../public/star-nav/data/', import.meta.url);
const stars = JSON.parse(fs.readFileSync(new URL('stars.json', root))).stars;
const eop = JSON.parse(fs.readFileSync(new URL('eop.json', root)));
const photos = JSON.parse(fs.readFileSync(new URL('../results/photos_solved.json', import.meta.url)));
const times = { '1000025151.jpg': Date.UTC(2025, 8, 16, 14, 21), '1000025150.jpg': Date.UTC(2025, 8, 16, 14, 28) };
const byHip = new Map(stars.map(s => [s[0], s]));
const out = [];
for (const ph of photos) {
  const ctx = A.makeContext(times[ph.photo], eop), fr = A.enu(17.49 * A.D2R, 101.72 * A.D2R, ctx);
  for (const st of ph.stars) {
    const s = byHip.get(st.hip), [h, az] = A.altAz(A.starApparent(s, ctx), fr);
    out.push({ photo: ph.photo, utcMs: times[ph.photo], hip: s[0], name: st.name, ra: s[1], dec: s[2], pmra: s[3], pmdec: s[4], plx: s[5], altDeg: h * A.R2D, azDeg: az * A.R2D });
  }
}
process.stdout.write(JSON.stringify(out));
