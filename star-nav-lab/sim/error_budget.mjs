// Goal 1: position error on a stand and in the hand. SIMULATED.
// The trial itself lives in public/star-nav/js/budget.js (the in-app
// simulator runs the same code). This script runs many and saves the stats.
//   node error_budget.mjs SCENARIO N SEED [key=value ...] -> ../results/budget_<SCENARIO>[_tag].json
import { BASE, SCEN, runTrial, dovSampler } from '../../public/star-nav/js/budget.js';
import { rng } from '../../public/star-nav/js/synth.js';
import { catalog, eop, save, pct } from './lib.mjs';
import fs from 'node:fs';

const [name = 'stand', N = 100, SEED = 1, ...kv] = process.argv.slice(2);
const P = { ...BASE, ...SCEN[name] };
for (const s of kv) { const [k, v] = s.split('='); P[k] = isNaN(+v) ? v : +v; }
const tag = kv.length ? '_' + kv.join('_').replace(/[^\w.-]/g, '') : '';
const r = rng(+SEED * 9973 + 1);
const dov = JSON.parse(fs.readFileSync(new URL('../../public/star-nav/data/dov_sim.json', import.meta.url)));
const dovSample = dovSampler(P, r, dov);
catalog.index;
const trials = [];
for (let n = 0; n < +N; n++) trials.push(runTrial(P, r, n, { catalog, eop, dovSample }));
const ok = trials.filter(t => t.m != null);
const m = ok.map(t => t.m), m0 = ok.map(t => t.mNoDov);
const out = {
  scenario: name, simulated: true, note: 'SIMULATED: synthetic star fields and sensor errors with the stated parameters; not a measurement on an iPhone',
  params: P, n: trials.length, solved: ok.length,
  medianM: pct(m, 0.5), p68M: pct(m, 0.68), p90M: pct(m, 0.9), p99M: pct(m, 0.99),
  sensorOnly: { medianM: pct(m0, 0.5), p90M: pct(m0, 0.9) },
  under100m: m.filter(x => x < 100).length / m.length, under5km: m.filter(x => x < 5000).length / m.length,
  trials,
};
save(`budget_${name}${tag}.json`, out);
console.log(name + tag, JSON.stringify({ n: out.n, solved: out.solved, medianM: +out.medianM.toFixed(1), p90M: +out.p90M.toFixed(1), sensorOnlyMedian: +out.sensorOnly.medianM.toFixed(1), under100m: out.under100m, under5km: out.under5km }));
