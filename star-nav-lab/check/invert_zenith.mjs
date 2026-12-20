// stdin: [{ms, ra, dec}] astropy's apparent (TETE) direction of the zenith -> our lat/lon
import fs from 'node:fs';
import * as A from '../../public/star-nav/js/astro.js';
const eop = JSON.parse(fs.readFileSync(new URL('../../public/star-nav/data/eop.json', import.meta.url)));
const inp = JSON.parse(fs.readFileSync(0, 'utf8'));
console.log(JSON.stringify(inp.map(c => { const ctx = A.makeContext(c.ms, eop); const [la, lo] = A.latLonFromZenith(A.radec2v(c.ra * A.D2R, c.dec * A.D2R), ctx); return { lat: la * A.R2D, lon: lo * A.R2D }; })));
