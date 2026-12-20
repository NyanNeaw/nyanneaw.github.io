// Practice / test cases for T8 (TESTS.md): N SIMULATED two-star cases at
// random places in Thailand and random nights 2000-2050, with the given
// values a student copies and a separate answer key (hand method, rounded,
// and the app's least-squares answer from the same numbers).
//   node hand_cases.mjs N SEED  ->  ../results/hand_cases.md
import fs from 'node:fs';
import * as A from '../../public/star-nav/js/astro.js';
import { solveAltitudes } from '../../public/star-nav/js/locate.js';
import { twoStar, tableFor, pickPair } from '../../public/star-nav/js/hand.js';
import { rng } from '../../public/star-nav/js/synth.js';
import { starLabel } from '../../public/star-nav/js/catalog.js';
import { catalog, eop } from './lib.mjs';

const [N = 10, SEED = 5] = process.argv.slice(2).map(Number);
const r = rng(SEED * 31 + 3);
const bright = catalog.stars.filter(s => s[6] <= 2.0 && s[8]);
const w = { P: 1010, T: 27 };
const km = (a, b) => A.geodesicKm(a.lat * A.D2R, a.lon * A.D2R, b.lat * A.D2R, b.lon * A.D2R);
const iso = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UT';
const given = [], key = [];
let n = 0;
while (n < N) {
  const lat = (6 + 14 * r()) * A.D2R, lon = (98 + 7 * r()) * A.D2R;
  const day = Date.UTC(2000, 0, 1) + Math.floor(r() * 18627) * 86400e3;
  const utcMs = day + Math.round((12 + 10 * r()) * 3600) * 1000;   // 19:00-05:00 Thai time
  const ctx = A.makeContext(utcMs, eop), fr = A.enu(lat, lon, ctx);
  if (A.altAz(ctx.sunTrue, fr)[0] > -12 * A.D2R) continue;   // nautical night only
  const cands = bright.map(s => { const v = A.starApparent(s, ctx); const [h, az] = A.altAz(v, fr); return { v, altDeg: h * A.R2D, azDeg: az * A.R2D, mag: s[6], name: starLabel(s) }; });
  const pick = pickPair(cands);
  if (!pick) continue;
  n++;
  const dut1 = +ctx.dut1.toFixed(2);
  const tab = tableFor(pick.pair.map(c => c.v), lat, lon, ctx, w);
  const inp = { utcMs, dut1, ...w, leftOf: pick.leftOf, stars: tab };
  const hand = twoStar(inp, { round: true });
  const app = solveAltitudes(tab.map((t, k) => ({ hObs: t.hApp * A.D2R, v: pick.pair[k].v, ctx, sigma: 1 })), w);
  const truth = { lat: lat * A.R2D, lon: lon * A.R2D };
  const appAns = [app.best, ...app.others].map(s => ({ lat: s.lat * A.R2D, lon: s.lon * A.R2D })).sort((a, b) => km(a, truth) - km(b, truth))[0];
  const f = (x, d) => x.toFixed(d);
  given.push(`### ข้อ ${n}\n\n- เวลา (UTC): ${iso(utcMs)}, DUT1 = ${dut1} s, P = ${w.P} hPa, T = ${w.T} °C\n- ดาว 2 อยู่ทาง${pick.leftOf ? 'ซ้าย' : 'ขวา'}ของดาว 1 เมื่อหันหน้าไปหาดาว 1\n\n| ดาว | α′ (°) | δ (°) | h′ วัดได้ (°) |\n|---|---|---|---|\n` +
    tab.map((t, k) => `| ${k + 1}. ${pick.pair[k].name} | ${f(t.alphaP, 4)} | ${f(t.delta, 4)} | ${f(t.hApp, 4)} |`).join('\n') + '\n');
  key.push(`| ${n} | ${f(hand.lat, 4)}, ${f(hand.lon, 4)} | ${f(appAns.lat, 4)}, ${f(appAns.lon, 4)} | ${(km(hand, appAns) * 1000).toFixed(0)} m |`);
}
const md = `# โจทย์ฝึก: หาตำแหน่งจากดาว 2 ดวง (จำลอง)\n\n` +
  `**จำลอง (SIMULATED):** มุมเงยคำนวณจากตำแหน่งสุ่มในประเทศไทย ไม่ได้วัดจริง ใช้กับการทดสอบ T8 ใน TESTS.md และวิธีใน MATH_TH.md หัวข้อ 3\n\n` +
  `สร้างด้วย \`node star-nav-lab/sim/hand_cases.mjs ${N} ${SEED}\`\n\n` + given.join('\n') +
  `\n---\n\n## เฉลย (แยกหน้าก่อนแจก)\n\n| ข้อ | คิดมือ (ปัดตามกติกา) lat, lon | แอป lat, lon | ห่างกัน |\n|---|---|---|---|\n` + key.join('\n') + '\n';
fs.writeFileSync(new URL('../results/hand_cases.md', import.meta.url), md);
console.log(key.join('\n'));
