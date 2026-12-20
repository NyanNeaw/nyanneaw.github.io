/* Star Nav: the page. */
import { t, setLang, getLang, applyStrings } from './i18n.js';
import { $, icon, fillIcons, toast, dialog, ask, applyStarAccent, esc, calm } from './ui.js';
import { readExif, upFromAppleAccel, orientUp } from './exif.js';
import { Sky, topEdgeAltitude } from './camera.js';
import { upFromOrientation } from './locate.js';
import { renderHand } from './handview.js';
import { geodesicKm, distanceBearing, D2R, R2D } from './astro.js';

/* ------------------------------------------------------------ worker */
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let seq = 0; const pending = new Map();
worker.onmessage = e => {
  const m = e.data, p = pending.get(m.id); if (!p) return;
  if (m.type === 'progress') { p.onProgress && p.onProgress(m); return; }
  pending.delete(m.id);
  if (m.type === 'error') p.reject(Object.assign(new Error(m.message), { detail: m.stack })); else p.resolve(m);
};
const call = (type, payload = {}, onProgress, transfer = []) => new Promise((resolve, reject) => {
  const id = ++seq; pending.set(id, { resolve, reject, onProgress }); worker.postMessage({ id, type, ...payload }, transfer);
});

/* ------------------------------------------------------------ settings */
const S = Object.assign({ P: 1010, T: 25, dut1: null, dov: true, theme: null }, JSON.parse(localStorage.getItem('starnav.settings') || '{}'));
const saveS = () => localStorage.setItem('starnav.settings', JSON.stringify(S));
const weather = () => ({ P: S.P, T: S.T });

/* ------------------------------------------------------------ state line + logo */
function setState(kind, key, vars) {
  const el = $('state'); el.className = 'state ' + (kind || '');
  el.querySelector('span').textContent = t(key, vars); el.querySelector('span').dataset.t = key;
}
function setMark(n) {
  document.querySelectorAll('#mark .pt').forEach((p, i) => p.classList.toggle('on', i < n));
  if (n >= 4 && !calm()) { const m = $('mark'); m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop'); }
}

/* ------------------------------------------------------------ segmented switches */
function seg(el, attr, onPick) {
  const thumb = el.querySelector('.thumb'), btns = [...el.querySelectorAll('button')];
  const place = () => {
    const b = btns.find(x => x.getAttribute('aria-selected') === 'true') || btns[0];
    thumb.style.width = b.offsetWidth + 'px'; thumb.style.transform = `translateX(${b.offsetLeft - 3}px)`;
  };
  btns.forEach(b => b.addEventListener('click', () => {
    btns.forEach(x => x.setAttribute('aria-selected', String(x === b))); place(); onPick(b.dataset[attr]);
  }));
  new ResizeObserver(place).observe(el); document.addEventListener('langchange', () => requestAnimationFrame(place));
  return { place, pick: v => btns.find(b => b.dataset[attr] === v)?.click() };
}

/* ------------------------------------------------------------ pages */
let page = 'find';
document.querySelectorAll('.tabstrip button').forEach(b => b.addEventListener('click', () => {
  page = b.dataset.page;
  document.querySelectorAll('.tabstrip button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('.page').forEach(p => { p.hidden = p.id !== 'page-' + page; });
  if (page === 'hand') showHand();
  location.hash = page === 'find' ? '' : page;
}));

/* ------------------------------------------------------------ find me: modes */
let mode = 'cam';
const modeSeg = seg($('modeSeg'), 'mode', m => {
  mode = m;
  $('camCtl').hidden = m !== 'cam'; $('photoCtl').hidden = m !== 'photo'; $('anglesCtl').hidden = m !== 'angles';
  $('stage').hidden = m === 'angles';
  if (m !== 'cam' && sky.stream) { sky.stop(); $('video').hidden = true; $('startBtn').hidden = false; $('shootBtn').hidden = true; }
  stageMsg(m === 'cam' ? t('camHint') : m === 'photo' ? t('photoEmpty') : '');
  if (m === 'angles' && !$('aRows').children.length) { addAngleRow(11767); addAngleRow(); }
});
function stageMsg(s) { $('stageMsg').textContent = s; $('stageMsg').hidden = !s; }

/* ------------------------------------------------------------ the answer */
let last = null;   // the last position result (for the hand page and destination)
let handInput = null, handIsExample = true;
function showAnswer(a, extra = {}) {
  last = a;
  const ll = $('latlon');
  ll.textContent = `${Math.abs(a.lat).toFixed(4)}° ${a.lat >= 0 ? 'N' : 'S'}, ${Math.abs(a.lon).toFixed(4)}° ${a.lon >= 0 ? 'E' : 'W'}`;
  ll.classList.remove('fresh'); void ll.offsetWidth; ll.classList.add('fresh');
  const sub = [];
  if (a.sigmaKm != null) sub.push(`<span class="acc">${t('plusMinus', { d: dist(a.sigmaKm) })}</span>`);
  if (extra.line) sub.push(esc(extra.line));
  $('ansSub').innerHTML = sub.join(' · ');
  const note = $('ansNote'); note.hidden = !extra.note; note.className = 'note ' + (extra.noteKind || 'warn'); note.innerHTML = extra.note || '';
  setState('ok', 'stDone'); setMark(4);
  updateDest();
}
function dist(km) { return km < 1 ? `${Math.round(km * 1000)} ${getLang() === 'th' ? 'ม.' : 'm'}` : km < 10 ? `${km.toFixed(1)} ${t('km')}` : `${Math.round(km)} ${t('km')}`; }

/* ------------------------------------------------------------ overlay of named stars */
function drawOverlay(res, w, h) {
  const svg = $('overlay'); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  if (!res || !res.matches) { svg.innerHTML = ''; return; }
  const r = Math.max(w, h) / 90, fs = Math.max(w, h) / 55;
  const named = res.matches.filter(m => m.confirmed).sort((a, b) => a.mag - b.mag);
  svg.innerHTML = res.matches.map((m, k) => {
    const label = m.confirmed && (m.proper || m.mag < 3) && named.indexOf(m) < 14;
    return `<g class="appear" style="animation-delay:${Math.min(k, 30) * 25}ms"><circle cx="${m.x}" cy="${m.y}" r="${r}" class="${m.confirmed ? '' : 'dim'}" style="stroke-width:${r / 6}"/>` +
      (label ? `<text x="${m.x + r * 1.4}" y="${m.y + fs * 0.35}" style="font-size:${fs}px;stroke-width:${fs / 4}px">${esc(m.name)}</text>` : '') + '</g>';
  }).join('');
  if (named[0]) applyStarAccent(named[0].bv);
}

/* ------------------------------------------------------------ camera */
const sky = new Sky($('video'));
const SHOTS_FOR_TURN = 4;
let shotCount = 0;
function drawDots() {
  const n = Math.max(SHOTS_FOR_TURN, shotCount);
  $('shotDots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < shotCount ? 'on' : ''}"></i>`).join('');
}
$('startBtn').addEventListener('click', async () => {
  try {
    const r = await sky.start();
    $('video').hidden = false; $('shot').hidden = true; stageMsg('');
    $('startBtn').hidden = true; $('shootBtn').hidden = false;
    if (!r.motionOk) dialog({ title: t('motionDenied'), text: t('motionDeniedText'), buttons: [[t('close')]] });
  } catch (e) {
    dialog({ title: t('camDenied'), text: t('camDeniedText'), buttons: [[t('close')]] });
  }
});
$('shootBtn').addEventListener('click', async () => {
  const btn = $('shootBtn'); btn.disabled = true;
  const ring = $('ring'), rv = $('ringV'); ring.hidden = false;
  const secs = 3;
  setState('busy', 'stHolding');
  try {
    const shot = await sky.shoot(secs, left => { rv.style.strokeDashoffset = String(327 * left / secs); $('ringN').textContent = Math.ceil(left); });
    ring.hidden = true; setState('busy', 'stSolving');
    const res = await call('photo', { lum: shot.lum.buffer, w: shot.w, h: shot.h, utcMs: shot.utcMs, upDev: shot.upDev, weather: weather(), dut1: S.dut1, budgetMs: 750 }, null, [shot.lum.buffer]);
    showSolved(res, shot.w, shot.h, true);
  } catch (e) { fail(e); }
  finally { btn.disabled = false; ring.hidden = true; }
});
$('resetBtn').addEventListener('click', async () => {
  if (shotCount && !(await ask(t('resetQ'), t('resetText', { n: shotCount }), t('reset')))) return;
  await call('reset'); shotCount = 0; drawDots(); $('resetBtn').hidden = true; $('latlon').textContent = '— , —'; $('ansSub').textContent = ''; $('ansNote').hidden = true; setMark(0);
});

function showSolved(res, w, h, live) {
  drawOverlay(res, w, h);
  if (!res.ok) {
    setState('bad', 'stNoStars'); setMark(0);
    if (live) { const n = $('ansNote'); n.hidden = false; n.className = 'note bad'; n.innerHTML = `<b>${t('noStars')}</b><span class="why">${t('noStarsText')}</span>`; }
    return false;
  }
  setMark(Math.min(4, Math.ceil(res.matches.filter(m => m.confirmed).length / 4)));
  if (!res.session) return true;
  if (live) { shotCount = res.session.shots; drawDots(); $('resetBtn').hidden = false; }
  const s = res.session;
  let note = '', kind = 'warn';
  if (!s.turned) note = `${t('oneShotWarn')}${live ? `<span class="why">${t('turnNext')} · ${t('turnLeft', { n: Math.max(1, SHOTS_FOR_TURN - shotCount) })}</span>` : ''}`;
  else if (live && shotCount < SHOTS_FOR_TURN) note = `${t('turnNext')} · ${t('turnLeft', { n: SHOTS_FOR_TURN - shotCount })}`;
  if (s.dov) note += `<span class="why">${t('gravFix', { d: dist(Math.hypot(s.dov.xi, s.dov.eta) * 0.03087) })}</span>`;
  else note += `<span class="why">${t('noGravFix')}</span>`;
  if (res.dut1Known === false) note += `<span class="why">${t('dut1Unknown')}</span>`;
  showAnswer({ lat: s.lat, lon: s.lon, sigmaKm: s.sigmaKm }, { line: t('fromShots', { n: s.shots, m: res.shot.used }), note, noteKind: kind });
  if (res.hand) { handInput = res.hand; handIsExample = false; }
  return true;
}

/* ------------------------------------------------------------ photo */
let photo = null;
$('fileIn').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const buf = await f.arrayBuffer();
  let ex = null; try { ex = readExif(buf); } catch (err) { ex = null; }
  const bmp = await createImageBitmap(new Blob([buf]), { imageOrientation: 'from-image' });
  const sc = Math.min(1, 2016 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * sc), h = Math.round(bmp.height * sc);
  const cv = $('shot'); cv.width = w; cv.height = h; cv.hidden = false; $('video').hidden = true; stageMsg('');
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, w, h);
  drawOverlay(null, w, h);
  photo = { w, h, ex, name: f.name };
  $('photoForm').hidden = false;
  // time: from EXIF if there, else ask
  const tz = ex?.offsetTimeOriginal ? parseTz(ex.offsetTimeOriginal) : 7;
  $('photoTz').value = tz;
  if (ex?.localMs) $('photoTime').value = new Date(ex.localMs).toISOString().slice(0, 19);
  const notes = [];
  if (!ex?.localMs) notes.push(t('noTime'));
  const up = ex?.appleAccel ? orientUp(upFromAppleAccel(ex.appleAccel), ex.orientation) : null;
  photo.up = up;
  $('photoNote').innerHTML = notes.join('<br>'); $('photoNote').hidden = !notes.length;
  if (ex?.localMs) $('solvePhotoBtn').click();
});
function parseTz(s) { const m = /^([+-])(\d\d):(\d\d)/.exec(s); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] + m[3] / 60) : 7; }
function localInputToUtc(val, tzH) { if (!val) return null; const [d, tm] = val.split('T'); const [Y, M, D] = d.split('-').map(Number); const [hh, mm, ss = 0] = tm.split(':').map(Number); return Date.UTC(Y, M - 1, D, hh, mm, ss) - tzH * 3600000; }
$('solvePhotoBtn').addEventListener('click', async () => {
  if (!photo) return;
  const utcMs = localInputToUtc($('photoTime').value, +$('photoTz').value);
  if (utcMs == null) { $('photoTime').focus(); toast(t('noTime')); return; }
  let up = photo.up;
  const b = $('tiltB').value, gm = $('tiltG').value;
  if (b !== '' && gm !== '') up = upFromOrientation(+b, +gm);
  const g = $('shot').getContext('2d'); const d = g.getImageData(0, 0, photo.w, photo.h);
  setState('busy', 'stSolving');
  try {
    await call('reset');
    const res = await call('photo', { rgba: d.data.buffer, w: photo.w, h: photo.h, utcMs, upDev: up, weather: weather(), dut1: S.dut1, budgetMs: 4000 }, null, [d.data.buffer]);
    const ok = showSolved(res, photo.w, photo.h, false);
    $('photoNote').hidden = true;
    $('stage').scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    if (ok && !up) {
      setState('ok', 'stReady');
      const named = res.matches.filter(m => m.confirmed).length;
      $('latlon').textContent = '—';
      $('ansSub').innerHTML = `${esc(t('solvedStars', { m: named, fov: res.fovDeg.toFixed(0) }))} · ${esc(t('centreAt', { ra: res.centre.ra.toFixed(2), dec: res.centre.dec.toFixed(2) }))}`;
      const n = $('ansNote'); n.hidden = false; n.className = 'note warn'; n.innerHTML = `${t('noTilt')}<span class="why">${t('noTiltWhy')}</span>`;
    }
  } catch (e) { fail(e); }
});

/* ------------------------------------------------------------ star angles */
let starList = [];
let orientNow = null;
addEventListener('deviceorientation', e => { if (e.beta != null) orientNow = { beta: e.beta, gamma: e.gamma }; });
function addAngleRow(hip) {
  const row = document.createElement('div'); row.className = 'arow';
  const opts = starList.filter(s => s[4]).sort((a, b) => a[2].localeCompare(b[2])).map(s => `<option value="${s[1]}" ${s[1] === hip ? 'selected' : ''}>${esc(s[2])} (${s[3].toFixed(1)})</option>`).join('');
  row.innerHTML = `<select class="box" aria-label="${t('star')}">${opts}</select><input type="number" step="0.01" inputmode="decimal" placeholder="${t('altitude')}" aria-label="${t('altitude')}">
    <button class="icon" title="${t('measureTip')}" aria-label="${t('measure')}">${icon('aim')}</button><button class="icon" aria-label="trash">${icon('trash')}</button>`;
  const [sel, inp, meas, del] = row.children;
  meas.onclick = async () => {
    if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { try { await DeviceOrientationEvent.requestPermission(); } catch (e) {} }
    setTimeout(() => { const a = topEdgeAltitude(orientNow); if (a != null) inp.value = a.toFixed(2); else toast(t('motionDenied')); }, 150);
  };
  del.onclick = () => row.remove();
  $('aRows').append(row);
}
$('aAdd').addEventListener('click', () => addAngleRow());
$('aNow').addEventListener('click', () => setNow($('aTime')));
function setNow(inp) { const d = new Date(); inp.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19); }
$('aSolve').addEventListener('click', async () => {
  const rows = [...$('aRows').children].map(r => ({ hip: +r.children[0].value, altDeg: parseFloat(r.children[1].value) })).filter(r => Number.isFinite(r.altDeg));
  const v = $('aTime').value; if (!v) setNow($('aTime'));
  const d = new Date($('aTime').value);   // local time of this phone
  try {
    const res = await call('altitudes', { rows, utcMs: d.getTime(), weather: weather(), dut1: S.dut1 });
    if (res.polaris) {
      const p = res.polaris;
      $('latlon').textContent = p.lat != null ? `${p.lat.toFixed(3)}°` : `${p.min.toFixed(2)}° … ${p.max.toFixed(2)}°`;
      $('ansSub').textContent = p.lat != null ? '' : t('polarisRange', { a: p.min.toFixed(2), b: p.max.toFixed(2) });
      const n = $('ansNote'); n.hidden = false; n.className = 'note warn'; n.textContent = t('polarisNeedLon');
      return;
    }
    if (!res.best) { toast(t('anglesHint')); return; }
    const mirror = res.others[0];
    const sig = Math.hypot(res.best.sigmaNkm || 0, res.best.sigmaEkm || 0) / Math.SQRT2;
    showAnswer({ lat: res.best.lat, lon: res.best.lon, sigmaKm: sig },
      { note: mirror ? t('mirror', { p: `${mirror.lat.toFixed(3)}°, ${mirror.lon.toFixed(3)}°` }) : '', noteKind: 'warn' });
    if (res.hand) { handInput = res.hand; handIsExample = false; }
  } catch (e) { fail(e); }
});

/* ------------------------------------------------------------ destination */
const PLACES = [
  ['กรุงเทพฯ', 'Bangkok', 13.7563, 100.5018], ['เชียงใหม่', 'Chiang Mai', 18.7883, 98.9853], ['เลย', 'Loei', 17.4860, 101.7223],
  ['ขอนแก่น', 'Khon Kaen', 16.4419, 102.8360], ['อุดรธานี', 'Udon Thani', 17.4138, 102.7870], ['นครราชสีมา', 'Nakhon Ratchasima', 14.9799, 102.0978],
  ['พิษณุโลก', 'Phitsanulok', 16.8211, 100.2659], ['อุบลราชธานี', 'Ubon Ratchathani', 15.2287, 104.8564], ['สุราษฎร์ธานี', 'Surat Thani', 9.1382, 99.3215],
  ['ภูเก็ต', 'Phuket', 7.8804, 98.3923], ['หาดใหญ่', 'Hat Yai', 7.0086, 100.4747],
];
function fillPlaces() {
  const L = getLang() === 'th' ? 0 : 1, cur = $('destSel').value;
  $('destSel').innerHTML = `<option value="">${t('destTip')}</option>` + PLACES.map((p, i) => `<option value="${i}">${p[L]}</option>`).join('');
  $('destSel').value = cur;
}
$('destSel').addEventListener('change', () => { const p = PLACES[+$('destSel').value]; if (p) { $('destLat').value = p[2]; $('destLon').value = p[3]; } updateDest(); });
['destLat', 'destLon'].forEach(id => $(id).addEventListener('input', updateDest));
function updateDest() {
  const la = parseFloat($('destLat').value), lo = parseFloat($('destLon').value);
  if (!last || !Number.isFinite(la) || !Number.isFinite(lo)) { $('destKm').textContent = '—'; $('destBrg').textContent = ''; return; }
  const km = geodesicKm(last.lat * D2R, last.lon * D2R, la * D2R, lo * D2R);
  const b = distanceBearing(last.lat * D2R, last.lon * D2R, la * D2R, lo * D2R).bearing * R2D;
  const dirs = getLang() === 'th' ? ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'] : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  $('destKm').textContent = dist(km);
  $('destBrg').textContent = `${t('heading')} ${b.toFixed(1)}° (${dirs[Math.round(b / 45) % 8]})`;
  $('destArrow').style.transform = `rotate(${b}deg)`;
}

/* ------------------------------------------------------------ by hand */
let handMethod = 'two';
seg($('handSeg'), 'm', m => { handMethod = m; showHand(); });
async function showHand() {
  if (!handInput) { handInput = await call('example'); handIsExample = true; }
  const src = $('handSrc');
  src.textContent = handIsExample ? t('handExample') : t('handUseLast');
  if (handMethod === 'polaris' && !handInput.polaris) { const ex = await call('example'); renderHand($('handBody'), ex, 'polaris'); src.textContent = t('handExample'); return; }
  const dLat = parseFloat($('destLat').value), dLon = parseFloat($('destLon').value);
  renderHand($('handBody'), handInput, handMethod, Number.isFinite(dLat) && Number.isFinite(dLon) ? { lat: dLat, lon: dLon } : null);
}

/* ------------------------------------------------------------ simulator */
const SIM = {
  stand: { faces: 8, secondsPerShot: 60, biasWander: 20, clockS: 0.1, sway: 0 },
  hand: { faces: 4, secondsPerShot: 3, biasWander: 20, clockS: 0.1, sway: 700 },
};
const SLIDERS = [['faces', 'simShots', 1, 16, 1], ['secondsPerShot', 'simSecs', 1, 300, 1], ['biasWander', 'simWander', 1, 100, 1], ['clockS', 'simClock', 0, 1, 0.01], ['sway', 'simSway', 0, 3000, 50]];
let simKind = 'stand', simVals = { ...SIM.stand };
function drawSliders() {
  $('simSliders').innerHTML = SLIDERS.map(([k, lab, a, b, st]) => `<div class="sl"><label for="sl-${k}">${t(lab)}</label><output id="o-${k}">${simVals[k]}</output>
    <input type="range" id="sl-${k}" min="${a}" max="${b}" step="${st}" value="${simVals[k]}"></div>`).join('');
  SLIDERS.forEach(([k]) => $('sl-' + k).addEventListener('input', e => { simVals[k] = +e.target.value; $('o-' + k).textContent = e.target.value; }));
}
seg($('simSeg'), 's', k => { simKind = k; simVals = { ...SIM[k] }; drawSliders(); });
$('simRun').addEventListener('click', async () => {
  const btn = $('simRun'); btn.disabled = true;
  const N = simKind === 'stand' ? 24 : 40;
  const params = { ...simVals, ...(simKind === 'hand' ? { rollJitter: 4, altJitter: 4, turn: 90, syncDeg: 0.01, centroidPx: 0.35, magLimit: 4, alt: 65 } : { turn: 180 }), dov: $('simGrid').checked ? 'loei-grid' : 'loei' };
  $('simOut').innerHTML = `<div class="bar100"><i id="simBar"></i></div><p class="empty" id="simProg">${t('simRunning', { a: 0, b: N })}</p>`;
  try {
    const res = await call('simulate', { params, n: N, seed: Date.now() % 1000 }, m => { $('simBar').style.width = (100 * m.done / m.of) + '%'; $('simProg').textContent = t('simRunning', { a: m.done, b: m.of }); drawHist(m.trials, true); });
    drawHist(res.trials, false);
  } catch (e) { fail(e); }
  btn.disabled = false;
});
function drawHist(errs, running) {
  if (!errs.length) return;
  const s = [...errs].sort((a, b) => a - b), med = s[s.length >> 1], p90 = s[Math.min(s.length - 1, Math.floor(0.9 * s.length))];
  const lo = Math.log10(Math.max(1, s[0] / 1.5)), hi = Math.log10(s[s.length - 1] * 1.5), nb = 16, bins = new Array(nb).fill(0);
  for (const e of s) bins[Math.min(nb - 1, Math.floor((Math.log10(e) - lo) / (hi - lo) * nb))]++;
  const W = 320, H = 150, mx = Math.max(...bins), bw = W / nb;
  const x = v => (Math.log10(v) - lo) / (hi - lo) * W;
  const ticks = [10, 30, 100, 300, 1000, 3000, 10000, 30000, 100000].filter(v => Math.log10(v) > lo && Math.log10(v) < hi);
  const bar = running ? `<div class="bar100"><i id="simBar" style="width:${$('simBar')?.style.width}"></i></div><p class="empty" id="simProg">${$('simProg')?.textContent || ''}</p>` : '';
  $('simOut').innerHTML = `${bar}<div class="simrow"><div><span>${t('simMedian')}</span><b class="simbig mono">${dist(med / 1000)}</b></div><div><span>${t('simP90')}</span><b class="simbig mono">${dist(p90 / 1000)}</b></div></div>
    <svg class="hist" viewBox="0 0 ${W} ${H + 18}">${bins.map((c, i) => `<rect x="${i * bw + 1}" width="${bw - 2}" y="${H - c / mx * (H - 8)}" height="${c / mx * (H - 8)}" rx="2"/>`).join('')}
    <line x1="${x(med)}" x2="${x(med)}" y1="0" y2="${H}"/>${ticks.map(v => `<text x="${x(v)}" y="${H + 14}" text-anchor="middle">${v >= 1000 ? v / 1000 + ' km' : v + ' m'}</text>`).join('')}</svg>
    <p class="hint">${t('simTrials', { n: s.length })} · ${t('simBanner')}</p>`;
}

/* ------------------------------------------------------------ settings */
$('gearBtn').addEventListener('click', () => {
  const body = $('settingsTpl').content.cloneNode(true).firstElementChild;
  applyStrings(body); fillIcons(body);
  body.querySelector('#sP').value = S.P; body.querySelector('#sT').value = S.T; body.querySelector('#sD').value = S.dut1 ?? '';
  body.querySelector('#sDov').checked = S.dov;
  const lb = body.querySelector('#logBtn'); lb.onclick = () => toggleLog(lb);
  const bb = body.querySelector('#benchBtn'), bo = body.querySelector('#benchOut');
  bb.onclick = async () => {
    bb.disabled = true;
    const r = await call('bench', { n: 200 }, m => { bo.textContent = t('simRunning', { a: m.done, b: m.of }); });
    bo.textContent = `${r.answered}/${r.n} · correct ${r.correct}/${r.answered} · p50 ${r.p50.toFixed(0)} ms · p99 ${r.p99.toFixed(0)} ms · max ${r.max.toFixed(0)} ms\n${r.ua}`;
    bb.disabled = false;
  };
  dialog({ title: t('settings'), body, buttons: [[t('close'), () => {
    S.P = +body.querySelector('#sP').value || 1010; S.T = +body.querySelector('#sT').value || 25;
    const d = body.querySelector('#sD').value; S.dut1 = d === '' ? null : +d; S.dov = body.querySelector('#sDov').checked; saveS(); toast(t('saved'));
  }]] });
});
let log = null;
function toggleLog(btn) {
  if (!log) {
    log = []; const on = e => { const g = e.accelerationIncludingGravity; if (g) log.push([performance.now().toFixed(1), g.x, g.y, g.z, e.rotationRate?.alpha, e.rotationRate?.beta, e.rotationRate?.gamma].join(',')); };
    if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().catch(() => {});
    addEventListener('devicemotion', on); log.on = on; btn.querySelector('span').textContent = t('logStop');
  } else {
    removeEventListener('devicemotion', log.on);
    const blob = new Blob(['t_ms,gx,gy,gz,ra,rb,rg\n' + log.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `starnav-sensor-${Date.now()}.csv`; a.click();
    log = null; btn.querySelector('span').textContent = t('logStart');
  }
}

/* ------------------------------------------------------------ theme, language */
function applyTheme() {
  if (S.theme) document.documentElement.dataset.theme = S.theme; else delete document.documentElement.dataset.theme;
  const dark = S.theme ? S.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  $('themeBtn').innerHTML = icon(dark ? 'sun' : 'moon');
}
$('themeBtn').addEventListener('click', () => {
  const dark = S.theme ? S.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  S.theme = dark ? 'light' : 'dark'; saveS(); applyTheme();
});
$('langBtn').addEventListener('click', () => setLang(getLang() === 'th' ? 'en' : 'th'));
document.addEventListener('langchange', () => { fillPlaces(); drawSliders(); updateDest(); if (page === 'hand') showHand(); stageMsg(mode === 'cam' && !sky.stream ? t('camHint') : mode === 'photo' && !photo ? t('photoEmpty') : ''); });

/* ------------------------------------------------------------ errors */
function fail(e) {
  setState('bad', 'stNoStars');
  const pre = document.createElement('pre'); pre.textContent = (e && (e.detail || e.stack || e.message)) || String(e);
  dialog({ title: t('errTitle'), text: t('errText'), body: pre, kind: 'bad', buttons: [[t('close')]] });
}
addEventListener('error', e => console.error(e.error));

/* ------------------------------------------------------------ status bar */
function tick() {
  const d = new Date();
  $('sbTime').textContent = `UTC ${d.toISOString().slice(11, 19)}`;
}
setInterval(tick, 1000); tick();

/* ------------------------------------------------------------ boot */
applyStrings(); fillIcons(); applyTheme(); applyStarAccent(0.64); drawDots(); fillPlaces(); drawSliders(); setNow($('aTime'));
stageMsg(t('camHint'));
setState('busy', 'stLoading');
call('init').then(async r => {
  setState('ok', 'stReady');
  const end = new Date((r.eopPredEnd - 40587) * 86400000).toISOString().slice(0, 7);
  $('sbEop').textContent = `IERS → ${end}`;
  starList = (await call('starlist')).list;
  if (mode === 'angles' && !$('aRows').children.length) { addAngleRow(11767); addAngleRow(); }
  if (location.hash === '#hand' || location.hash === '#sim') document.querySelector(`.tabstrip [data-page=${location.hash.slice(1)}]`).click();
}).catch(fail);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('sbOff').textContent = t('offlineReady'); }).catch(() => {});
}
window.__starnav = { call, showAnswer };
