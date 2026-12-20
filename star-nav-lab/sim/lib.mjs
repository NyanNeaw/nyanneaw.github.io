// Shared loader for the lab scripts.
import fs from 'node:fs';
import { prepareCatalog } from '../../public/star-nav/js/catalog.js';
const root = new URL('../../public/star-nav/data/', import.meta.url);
export const catalog = prepareCatalog(JSON.parse(fs.readFileSync(new URL('stars.json', root))));
export const eop = JSON.parse(fs.readFileSync(new URL('eop.json', root)));
export const save = (name, obj) => fs.writeFileSync(new URL('../results/' + name, import.meta.url), JSON.stringify(obj, null, 1));
export const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
