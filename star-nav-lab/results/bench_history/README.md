Earlier runs of `sim/bench_id.mjs`, kept as the record of the solver fixes in DECISIONS D10 and the time limit in D11b.
Only each file's summary and its wrongly answered frames are kept.

| Files | Solver | Time limit | Result |
|---|---|---|---|
| main_half 1, 2; no_stars 2, 3 | first version | 0.95 s | first look |
| main_half 11–14 | before the scale rescue and the faint-star rule | 0.95 s | 11 wrong of 8,394 answered (99.87%) |
| main_half 21–24 | rescue and faint-star rule added | 0.95 s | 5 wrong (99.94%), including the one real false lock (seed 22, frame 1842) |
| main_half 31–34, main_full 43, video_half 41, tele_half 42, no_stars 44 | final solver | 0.95 s | 3 wrong of 8,466 in main_half; one no-star frame took 1.003 s, so the limit was lowered to 0.75 s |

The current results, at 0.75 s, are in `results/bench_id_*.json`.
