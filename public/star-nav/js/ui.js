/* Small UI helpers: line icons, toast, the app's own popup, the accent. */
import { t } from './i18n.js';

export const $ = id => document.getElementById(id);
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const ICONS = {
  camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.6"/>',
  photo: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 16l5-5 4 4 2.5-2.5 5.5 5.5"/><circle cx="15.5" cy="9" r="1.5"/>',
  angle: '<path d="M4 19h16M4 19L17 6"/><path d="M10 19a6 6 0 0 0-1.8-4.3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M9.17 5.16 L10.08 4.85 L10.42 2.53 L13.58 2.53 L13.92 4.85 L14.83 5.16 L15.70 5.59 L17.57 4.18 L19.82 6.43 L18.41 8.30 L18.84 9.17 L19.15 10.08 L21.47 10.42 L21.47 13.58 L19.15 13.92 L18.84 14.83 L18.41 15.70 L19.82 17.57 L17.57 19.82 L15.70 18.41 L14.83 18.84 L13.92 19.15 L13.58 21.47 L10.42 21.47 L10.08 19.15 L9.17 18.84 L8.30 18.41 L6.43 19.82 L4.18 17.57 L5.59 15.70 L5.16 14.83 L4.85 13.92 L2.53 13.58 L2.53 10.42 L4.85 10.08 L5.16 9.17 L5.59 8.30 L4.18 6.43 L6.43 4.18 L8.30 5.59Z"/>',
  moon: '<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  turn: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.2l2.4 2.4 4.6-4.8"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8 7h8M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h3.5"/>',
  chart: '<path d="M4 20V10M9.3 20V5M14.6 20v-8M20 20v-4"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z"/>',
  aim: '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6h.01"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
};
export function icon(name, size = 18) {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}
export function fillIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => { if (!el.querySelector(':scope > svg.ic')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, +(el.dataset.size || 18))); });
}

export function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2800);
}

/* The app's own popup. buttons: [[label, onClick, quiet]] */
export function dialog({ title, text, body, buttons = [], kind = '' }) {
  const wrap = $('dlg'), card = wrap.querySelector('.dialog');
  card.className = 'dialog ' + kind;
  card.innerHTML = `<h2>${title}</h2>${text ? `<p>${text}</p>` : ''}<div class="dbody"></div><div class="dbtns"></div>`;
  if (body) card.querySelector('.dbody').append(body);
  const close = () => { wrap.classList.remove('open'); setTimeout(() => { wrap.hidden = true; }, calm() ? 0 : 200); };
  for (const [label, fn, quiet] of buttons) {
    const b = document.createElement('button'); b.textContent = label; b.className = quiet ? 'ghost' : 'primary';
    b.onclick = () => { close(); fn && fn(); }; card.querySelector('.dbtns').append(b);
  }
  wrap.hidden = false; requestAnimationFrame(() => wrap.classList.add('open'));
  wrap.onclick = e => { if (e.target === wrap) close(); };
  return close;
}
export const ask = (title, text, yes) => new Promise(done => dialog({ title, text, buttons: [[t('cancel'), () => done(false), true], [yes, () => done(true)]] }));

/* ---- the accent is the colour of the guide star ----
   B-V -> temperature (Ballesteros 2012) -> a hue; the star's own pale tint is
   pushed to a full colour so it can mark things, then nudged until text in
   it reads at 4.5:1. */
const lin = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const lum = a => .2126 * lin(a[0]) + .7152 * lin(a[1]) + .0722 * lin(a[2]);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
function readable(a, card, toward) { let k = 0, c = a; while (ratio(c, card) < 4.5 && k < 1) { k += .04; c = a.map((v, i) => v + (toward[i] - v) * k); } return hex(c); }
function hsl(h, s, l) { const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4)]; }
export function starHue(bv) {
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  // hot stars blue (215), the Sun-like gold (42), cool ones orange-red (18)
  if (T >= 7500) return 215; if (T >= 6000) return 215 - (7500 - T) / 1500 * 165; if (T >= 4500) return 50 - (6000 - T) / 1500 * 22; return 22;
}
export function applyStarAccent(bv) {
  const S = document.documentElement.style;
  const h = starHue(bv ?? 0.6), a = hsl(h, 0.72, 0.5);
  S.setProperty('--accent', hex(a));
  S.setProperty('--on-accent', ratio(a, [255, 255, 255]) >= ratio(a, [20, 20, 20]) ? '#fff' : '#141414');
  S.setProperty('--at-l', readable(a, [247, 247, 249], [0, 0, 0]));
  S.setProperty('--at-d', readable(a, [36, 37, 42], [255, 255, 255]));
  S.setProperty('--accent-weak', `rgba(${a.map(Math.round).join(',')},.16)`);
}

export function fmtDeg(x, pos, neg, dp = 4) { return `${Math.abs(x).toFixed(dp)}° ${x >= 0 ? pos : neg}`; }
export function fmtDist(km) { return km < 1 ? `${Math.round(km * 1000)} ม.`.replace(' ม.', document.documentElement.lang === 'th' ? ' ม.' : ' m') : km < 10 ? `${km.toFixed(1)} ${t('km')}` : `${Math.round(km)} ${t('km')}`; }
export function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
