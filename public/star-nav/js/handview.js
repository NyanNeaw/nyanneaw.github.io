/* The "By hand" page: every step of the calculator method, the number to
   write down, and a box to type your own and check it. */
import { twoStar, polarisPlusStar, destination } from './hand.js';
import { t, getLang } from './i18n.js';
import { esc, icon } from './ui.js';
import { geodesicKm, D2R } from './astro.js';

const NAMES = {
  jd0: ['วันจูเลียนตอน 0 นาฬิกา UT', 'Julian Date at 0h UT'], n: ['จำนวนวันจาก J2000', 'Days from J2000'],
  ut1h: ['เวลา UT1 เป็นชั่วโมง', 'UT1 in hours'], gmstRaw: ['เวลาดาราคติกรีนิช (ยังไม่ตัด)', 'Greenwich sidereal time (raw)'],
  gmst: ['ตัดให้อยู่ใน 0–360°', 'Reduced to 0–360°'],
  r1: ['การหักเหของแสง ดาว 1 (ลิปดา)', 'Refraction, star 1 (arcmin)'], r2: ['การหักเหของแสง ดาว 2 (ลิปดา)', 'Refraction, star 2 (arcmin)'],
  h1: ['มุมเงยจริง ดาว 1', 'True altitude, star 1'], h2: ['มุมเงยจริง ดาว 2', 'True altitude, star 2'],
  L1: ['ลองจิจูดจุดใต้ดาว 1', 'Ground-point longitude, star 1'], L2: ['ลองจิจูดจุดใต้ดาว 2', 'Ground-point longitude, star 2'],
  x1: ['เวกเตอร์ดาว 1: x', 'Star 1 vector: x'], y1: ['เวกเตอร์ดาว 1: y', 'Star 1 vector: y'], z1: ['เวกเตอร์ดาว 1: z', 'Star 1 vector: z'],
  x2: ['เวกเตอร์ดาว 2: x', 'Star 2 vector: x'], y2: ['เวกเตอร์ดาว 2: y', 'Star 2 vector: y'], z2: ['เวกเตอร์ดาว 2: z', 'Star 2 vector: z'],
  s: ['ผลคูณจุด S1·S2', 'Dot product S1·S2'], sh1: ['sin h1', 'sin h1'], sh2: ['sin h2', 'sin h2'], k: ['k', 'k'], a: ['a', 'a'], b: ['b', 'b'],
  Nx: ['ผลคูณไขว้ S1×S2: x', 'Cross product S1×S2: x'], Ny: ['ผลคูณไขว้: y', 'Cross product: y'], Nz: ['ผลคูณไขว้: z', 'Cross product: z'],
  c2: ['c²', 'c²'], c: ['c (เครื่องหมายจากทิศดาว)', 'c (sign from where the stars are)'],
  Zx: ['จุดเหนือศีรษะ Z: x', 'Zenith Z: x'], Zy: ['จุดเหนือศีรษะ Z: y', 'Zenith Z: y'], Zz: ['จุดเหนือศีรษะ Z: z', 'Zenith Z: z'],
  rxy: ['r', 'r'], lon: ['ลองจิจูด', 'Longitude'], lat: ['ละติจูด', 'Latitude'],
  p: ['ระยะดาวเหนือจากขั้วฟ้า', 'Polaris’s distance from the pole'], lon0: ['ลองจิจูดที่เดาไว้ก่อน', 'First guess of longitude'],
  dphi: ['ผลต่างละติจูด', 'Latitude difference'], dlon: ['ผลต่างลองจิจูด', 'Longitude difference'], hav: ['a (ฮาเวอร์ไซน์)', 'a (haversine)'],
  km: ['ระยะทาง (กม.)', 'Distance (km)'], by: ['y', 'y'], bx: ['x', 'x'], brg: ['มุมทิศจากทิศเหนือ', 'Bearing from north'],
};
function nameOf(id) {
  const L = getLang() === 'th' ? 0 : 1;
  let m = /^(LHAp|lat|cosLHA|acos|LHA2_|lon)(\d)$/.exec(id);
  if (m && !NAMES[id]) {
    const k = m[2];
    const th = { LHAp: `มุมชั่วโมงดาวเหนือ (รอบ ${k})`, lat: `ละติจูด (รอบ ${k})`, cosLHA: `cos มุมชั่วโมงดาวดวงที่ 2 (รอบ ${k})`, acos: `cos⁻¹ (รอบ ${k})`, LHA2_: `มุมชั่วโมงดาวดวงที่ 2 (รอบ ${k})`, lon: `ลองจิจูด (รอบ ${k})` }[m[1]];
    const en = { LHAp: `Polaris hour angle (pass ${k})`, lat: `Latitude (pass ${k})`, cosLHA: `cos of star 2’s hour angle (pass ${k})`, acos: `cos⁻¹ (pass ${k})`, LHA2_: `Star 2’s hour angle (pass ${k})`, lon: `Longitude (pass ${k})` }[m[1]];
    return L ? en : th;
  }
  return NAMES[id] ? NAMES[id][L] : id;
}
const fmt = (v, dp) => dp == null ? String(v) : v.toFixed(dp);

function givenBlock(inp, method) {
  const d = new Date(inp.utcMs);
  const rows = [
    [t('when') + ' (UT)', `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 19)}`],
    ['DUT1', `${inp.dut1.toFixed(2)} s`], ['P, T', `${inp.P} hPa, ${inp.T} °C`],
  ];
  const stars = method === 'polaris' ? inp.polaris.stars : inp.stars;
  stars.forEach((s, k) => rows.push([`${k + 1}. ${esc(s.name)}`, `α′ ${s.alphaP.toFixed(4)}°, δ ${s.delta.toFixed(4)}°, h′ ${s.hApp.toFixed(4)}°${method === 'polaris' && k === 1 ? (s.east ? (getLang() === 'th' ? ' · อยู่ทางตะวันออก' : ' · in the east') : (getLang() === 'th' ? ' · อยู่ทางตะวันตก' : ' · in the west')) : ''}`]));
  if (method === 'two') rows.push(['c', inp.leftOf ? (getLang() === 'th' ? 'บวก: ดาว 2 อยู่ทางซ้ายเมื่อหันหน้าหาดาว 1' : '+ : star 2 is on your left facing star 1') : (getLang() === 'th' ? 'ลบ: ดาว 2 อยู่ทางขวาเมื่อหันหน้าหาดาว 1' : '− : star 2 is on your right facing star 1')]);
  return `<div class="given"><div class="dt"><span class="dot gold"></span>${t('handGiven')}</div>${rows.map(r => `<div class="kv"><span>${r[0]}</span><b class="mono">${r[1]}</b></div>`).join('')}</div>`;
}

function stepList(steps) {
  return steps.map((s, i) => `
    <li class="step" style="--i:${i}">
      <div class="sn mono">${i + 1}</div>
      <div class="sb">
        <div class="sname">${esc(nameOf(s.id))}</div>
        <div class="sf mono">${esc(s.formula)}</div>
      </div>
      <div class="sv">
        <b class="mono">${fmt(s.value, s.dp)}</b>
        <input class="chk mono" inputmode="decimal" aria-label="${t('handCheck')}" placeholder="${t('handCheck')}" data-v="${s.value}" data-dp="${s.dp ?? 6}">
      </div>
    </li>`).join('');
}

export function renderHand(root, inp, method, dest) {
  if (!inp) { root.innerHTML = `<p class="empty">${t('handNone')}</p>`; return; }
  let res, title;
  if (method === 'polaris') { res = polarisPlusStar({ ...inp, stars: inp.polaris.stars }); }
  else if (method === 'dest') { res = destination(inp.app, dest || { lat: 13.7563, lon: 100.5018 }); }
  else res = twoStar(inp);
  let answer = '';
  if (method !== 'dest') {
    const km = geodesicKm(res.lat * D2R, res.lon * D2R, inp.app.lat * D2R, inp.app.lon * D2R);
    answer = `<div class="handans"><span>${t('handAnswer')}</span><b class="mono">${res.lat.toFixed(4)}°, ${res.lon.toFixed(4)}°</b><em>${t('handVsApp', { d: km < 1 ? Math.round(km * 1000) + (getLang() === 'th' ? ' ม.' : ' m') : km.toFixed(2) + ' ' + t('km') })}</em></div>`;
  } else answer = `<div class="handans"><span>${t('distance')}</span><b class="mono">${res.km.toFixed(1)} ${t('km')} · ${res.bearing.toFixed(1)}°</b></div>`;
  root.innerHTML = (method !== 'dest' ? givenBlock(inp, method) : '') + `<ol class="steps">${stepList(res.steps)}</ol>` + answer;
  root.querySelectorAll('.chk').forEach(el => el.addEventListener('input', () => {
    const want = +el.dataset.v, dp = +el.dataset.dp, got = parseFloat(el.value);
    el.classList.remove('ok', 'off');
    if (!el.value) return;
    const tol = Math.max(1.5 * 10 ** -dp, Math.abs(want) * 1e-9);
    el.classList.add(Math.abs(got - want) <= tol ? 'ok' : 'off');
  }));
}
