# Star Nav: results, goal by goal

**How to read this.** Every number is labelled by where it comes from:
- **REAL**: measured on your two photos, or on published data (catalogues, gravity model, Astropy).
- **SIMULATED**: made by code from synthetic skies and modelled sensors. These numbers say what the method can do *if* the
  sensor numbers are right. They are not measurements on an iPhone.
- **NOT MEASURED**: needs a real iPhone or real people. The test to run is in [TESTS.md](TESTS.md).

The app is in `public/star-nav/` (served at `/star-nav/`). The evidence is in `star-nav-lab/`.
Proofs and worked examples in Thai are in [MATH_TH.md](MATH_TH.md), and the choices made along the way are in [DECISIONS.md](DECISIONS.md).

## Summary

| # | Goal | Status | Main evidence |
|---|---|---|---|
| 1a | Median < 100 m on a stand | **Thailand: reached in simulation, with a thin margin, if the iPhone's sensor drift is ≤ ~25 µg (unmeasured). Elsewhere on land: not reached, and proven impossible without a gravity model.** | SIMULATED median 96.5 m in Thailand (95% CI 92–99 m) and 85 m at Loei; 221 m on world land. Theorem 2 in MATH_TH. T2, T4 |
| 1b | Median < 5 km handheld | **Reached in simulation** | SIMULATED median 3.54 km at Loei, 3.23 km on world land. T5 |
| 2 | 99.9% correct ID in < 1 s with half the sky covered | **Reached in simulation for the 1× camera; iPhone speed NOT MEASURED.** It counts frames the app answers, and it declines 15% of frames (too few stars) | SIMULATED 8,473 answered, 3 wrong = 99.965% (95% lower bound 99.908%), slowest 0.755 s (Node). T6 |
| 3 | Anywhere on Earth, any night 2000–2050 | **Reached wherever there is a night, with two limits:** no stars in polar summer (proven); stand accuracy needs DUT1 typed in after Dec 2027 | Astropy check 2000–2050; ID and hand checks over the whole globe |
| 4 | First-time user answers in < 60 s | **NOT MEASURED** (needs people) | Estimate 40–45 s from the steps. T7 |
| 5 | Student within 1 km by hand in 10 min | **Arithmetic: reached (max 0.18 km in 2,000 cases). Time: NOT MEASURED** | `hand_check.json`. T8 |

**Your photos (REAL).** Both were opened as files and solved from their pixels:
- Photo 1: 95 stars, 0.84 px fit.
- Photo 2: 7 stars.

Neither carries a tilt, so neither can give a position. MATH_TH section 1 proves that the stars alone don't fix a position. The only effect
that could (refraction) pins "up" to no better than about 9° on a phone, roughly 1,000 km.
Assuming the camera pointed straight up would put you 488 km and 1,628 km off. Every star position in photo 1 agrees with Astropy to 0.085″ or better.

---

## Goal 1: accuracy

### What decides it

The position comes from the direction of "up" (gravity) measured against the stars: 1° of error in "up" is 111 km on the ground,
and 1″ is 31 m (MATH_TH 2.2). The phone's accelerometer has a fixed bias of up to about 15 mg (0.9°, about 100 km).
The app removes it by turning the phone between shots and solving for the bias together with the position (MATH_TH 2.5, Theorem 3).
After that, four things are left:

1. **Bias drift between shots ("wander").** Nobody publishes this for an iPhone. The simulation assumes 20 µg and sweeps 5–80 µg.
2. **Clock error.** 1 s is 464·cos φ m (MATH_TH 2.3). The simulation uses 0.1 s, a phone synced to network time.
3. **Gravity versus the map (deflection of the vertical).** This is a hard limit with no sensor fix (Theorem 2). The median over world land is 179 m.
   The app corrects it inside Thailand with a 3′ GGMplus grid, leaving 10 m.
4. **Handheld only: hand sway and pointing jitter.**

### Results (SIMULATED)

Each row comes from `star-nav-lab/sim/error_budget.mjs`; the full trial lists are in `results/budget_*.json`.
Protocols:
- **Stand:** tripod pan head, 8 shots of 60 s, turning 180° each time.
- **Handheld:** 4 shots of 3 s, turning 90°.

| Scenario | Trials | Median | 95% CI of median | p90 | Share under goal |
|---|---|---|---|---|---|
| Stand, Loei, gravity grid on | 1000 | **85 m** | 81–89 m | 159 m | 61% < 100 m |
| Stand, random places in Thailand, grid on | 1000 | **96.5 m** | 92–99 m | 186 m | 54% < 100 m |
| Stand, Loei, no gravity correction | 200 | 117 m | 107–129 m | 200 m | 38% < 100 m |
| Stand, random world land (no grid outside Thailand) | 200 | **221 m** | 184–251 m | 412 m | 19% < 100 m |
| Stand, same, sensor error only (gravity limit removed) | 200 | 77 m | — | 134 m | — |
| Stand, one shot only | 200 | 112 km | — | 217 km | 0% |
| Handheld, Loei | 300 | **3.54 km** | 3.35–3.81 km | 6.37 km | 76% < 5 km |
| Handheld, random world land | 300 | **3.23 km** | 2.96–3.48 km | 5.60 km | 84% < 5 km |
| Handheld, after the IERS table ends (DUT1 ±0.5 s) | 300 | 3.57 km | — | 6.38 km | 76% |
| Handheld, one shot only | 300 | 118 km | — | 215 km | 0% |

**What the stand result depends on** (Loei, grid on; 150 trials each):

| Changed | Median |
|---|---|
| bias wander 5 / 10 / **20** / 40 / 80 µg | 59 / 63 / **85** / 126 / 234 m |
| clock error 0.02 / **0.1** / 0.5 s | 73 / **85** / 150 m |
| noise density 70 / **150** / 300 µg/√Hz | 72 / **85** / 98 m |
| fixed bias **15** / 40 mg | **85** / 83 m (removed by turning, as Theorem 3 says) |

**Handheld depends on:**

| Changed | Median |
|---|---|
| hand sway 300 / **700** / 1500 µg | 1.69 / **3.54** / 6.36 km |
| 8 shots instead of 4 | 2.15 km |

### Verdict

- **Stand, in Thailand:** reached in simulation, but only just. The median is 96.5 m (CI 92–99 m) over random Thai places, and 85 m at Loei.
  It needs the iPhone's bias wander to be about 25 µg or less, and the clock within about 0.1 s.
  Whether a real iPhone is that stable is unknown. T2 measures the drift (3 hours on a table) and T4 measures the stand accuracy itself.
- **Stand, elsewhere on land: not reached.** The median is 221 m. Theorem 2 shows why: with a perfect sensor, the gap between gravity and
  the map alone has a median of 179 m over world land (GGMplus), so a 100 m median is impossible without a gravity model.
  What is missing is a world grid. At 5′ spacing it would leave a 12 m median at about 7 MB (`results/dov_residual.json`).
  Building it needs the whole 74 GB GGMplus set, and it was not built here.
- **Handheld: reached in simulation.** The median is 3.2–3.6 km. The largest unknown is how much a hand sways during a 3 s hold.
  At 1,500 µg the median would be 6.4 km. T5 measures it.
- **One shot is never enough.** The fixed bias gives about 110 km, so the app asks for 4 shots (handheld) or 8 (stand) and says why.

### Gravity data (REAL, from GGMplus)

`build/build_dov_grid.py` builds `public/star-nav/data/dov_th.bin` from 12 GGMplus tiles, covering 5–21 N and 97–106 E in 3′ cells (230 kB).
`check/dov_residual.py` measures what different grid spacings leave behind:

| | Median | p90 | Under 100 m |
|---|---|---|---|
| World land, no correction | 5.81″ (179 m) | 13.7″ | 21% |
| Thailand, no correction | 7.18″ (222 m) | — | 9% |
| Thailand, with the 3′ grid | 0.33″ (10 m) | 3.3″ | 90% |
| Loei | 2.0″ N, −2.0″ E (89 m) | | after the grid: 0.2″ |

The remaining tail is short-wavelength mountain signal. Even 1.2′ blocks only bring p90 to 1.5″.

---

## Goal 2: star identification

`sim/bench_id.mjs` makes star lists the way a phone photo would show them:
- a random place on the whole globe and a random time 2000–2050;
- the camera pointed anywhere 20–90° up, at any roll;
- field of view 70–86° (the iPhone 1× lens), with lens distortion;
- faintest star 3.0–5.5 mag, 0.4 px position noise, 0.3 mag brightness noise;
- 10% of stars dropped, 0–6 fake specks (hot pixels, planes);
- **half of the frame masked** along a random line (trees, a roof, cloud);
- stars closer than 2 px merged.

The app's solver then runs with a **0.75 s limit** (DECISIONS D11b). All numbers are SIMULATED star lists, not photographs.

**What counts.** A frame is **wrong** if *any* star the app names is not that star. A frame the app declines ("not enough stars") is
**not answered**, not wrong. Both are reported, so declining too often can't hide.

### Main result: 1× camera, half the sky covered (seeds 31–34, 10,000 frames)

| | |
|---|---|
| Frames answered | 8,473 of 10,000 (84.7%) |
| Frames with any wrong name | **3** → **99.965% correct** (95% lower bound 99.908%, Poisson) |
| Stars named | 270,450, of which 3 wrong |
| Time per frame | median 4.2 ms, p99 425 ms, **max 755 ms**, 0 over 1 s (Node 22, one core of a 4-vCPU cloud machine) |

The 3 wrong frames each had the field right (pointing within 0.06°) and one faint star misnamed. In each, a noise speck sat
exactly where a hidden real star should be.

| Visible catalogue stars | Frames | Answered | Correct |
|---|---|---|---|
| 0–5 | 1,091 | 0 | — |
| 6–9 | 1,274 | 853 | 852 |
| 10–14 | 1,370 | 1,361 | 1,359 |
| 15–24 | 1,857 | 1,856 | 1,856 |
| 25 or more | 4,408 | 4,403 | 4,403 |

Almost every frame that goes unanswered has fewer than 10 visible stars. The solver needs at least 7 matched stars and a false-match
chance under 10⁻⁹ before it names anything.
- **Counting unanswered frames as failures**, the rate is 84.7% overall and 99.8% for frames with 10 or more stars (7,618 of 7,635). Read this way, goal 2 is **not reached**.
- **Where the limit really lies:** with one or two stars, identification is impossible for any method, because a single angle between two stars
  matches many catalogue pairs. For example, 66 pairs of stars brighter than mag 4 are 30° ± 0.05° apart, and 18 pairs are 10° apart. For 3–9 stars, **no limit is proven here**. A different solver might answer more of them; this one chooses to decline rather than guess.

### Other conditions (SIMULATED)

| Scenario | Frames | Answered | Wrong | Max time |
|---|---|---|---|---|
| 1×, whole sky open | 2,000 | 1,945 (97.3%) | 0 | 752 ms |
| Live video frames (720×1280, stars only to 2–4 mag) | 2,000 | 436 (21.8%) | 0 | 302 ms |
| Telephoto (25–40° field), half covered | 2,000 | 483 (24.2%) | 1 (field right, one name wrong) → 99.79% | 798 ms |
| No stars, only 10–70 random specks | 500 | 0 (correctly declined) | 0 | 792 ms |

- **Live video:** few stars show in a video frame, so the camera mode stacks 3 s of frames first. Whether that is enough on an iPhone is T1.
- **Telephoto:** this is **not reached**. The solver is built for wide fields and runs out of time on most telephoto frames.
  The app asks for the 1× lens (DECISIONS D11c).

### Speed on a phone (NOT MEASURED)

- **Chromium with an iPhone user agent** (the in-app speed test, gear → ทดสอบความเร็ว): 200 frames, 169 answered, 169 correct,
  median 3.1 ms, p99 204 ms, max 416 ms. This is the development machine, not an iPhone.
- **Star detection:** before identification, finding the stars in photo 1 took 151 ms (Node).
- **On an iPhone:** T6 runs the same speed test in Safari.

### History of the fixes

The first runs had 11 wrong in 8,394 answered (99.87%). DECISIONS D10 describes each fix and the failure it came from.
The earlier runs are kept in `results/bench_history/`.

---

## Goal 3: anywhere, any night, 2000–2050

**Star positions are right for the whole period (REAL, checked against Astropy 8.0.3).** `check/astropy_check.py` compares
the app's engine (`astro.js`) with Astropy on random stars, places and times from 2000 to 2050. Results are in `results/astropy_check.json`:

| Quantity | Median | p99 | Max |
|---|---|---|---|
| Apparent place (3,000 cases) | 0.010″ | 0.042″ | 0.67″ |
| Altitude, no air | 0.006″ | 0.034″ | 0.15″ |
| Altitude with refraction, 15–90° up | 0.006″ | 0.034″ | 0.15″ |
| Altitude with refraction, 10–15° up | 4.5″ | 10″ | 10″ |
| Altitude with refraction, 5–10° up | 12″ | 26″ | 27″ |
| GAST | 0.003″ | 0.012″ | 0.017″ |
| GMST formula the students use | 0.021″ | 0.063″ | 0.070″ |
| DUT1 interpolation | 0.2 ms | 0.7 ms | 1.1 ms |
| Zenith → latitude/longitude | 0.06 m | 0.33 m | 0.41 m |

- Azimuth × cos(altitude) has a median of 0.22″ and a maximum of 31″. The large values are all near the zenith, where Astropy and the app
  put the polar-motion step in different places. Position comes from altitudes, so this does not affect it (last row).
- Below 15° up, the two refraction models differ. Neither is exact there, because real air differs from both. The hand method's star picker
  uses only stars 25–75° up.

**Your photo 1's stars (REAL).** For the 102 catalogue stars in the frame, the app's altitude and azimuth from Loei at 21:21 agree with Astropy
to a median of 0.038″ and a maximum of 0.085″. The largest altitude difference is 0.016″ (`results/photo_stars_astropy.json`).

**Everywhere on the globe.** Every simulation draws places uniformly over the whole sphere, or over |lat| < 85° for the hand method,
and times uniformly over 2000–2050. Nothing needs Polaris. The southern sky works the same way.

**Limits that no method can beat** (MATH_TH section 7):
- **No night, no stars.** Above 66.56° latitude around the June solstice (or below −66.56° in December), the Sun never sets.
  Above 54.56°, the sky never gets darker than nautical twilight then.
- **Earth's rotation can't be predicted far ahead.** The bundled IERS table is measured to Dec 2026 and predicted to Dec 2027.
  After that, |DUT1| ≤ 0.9 s is all that is known while leap seconds last (to 2035 at the latest). That is up to 420·cos φ m.
  The app says so, and you can type DUT1 in. Handheld results don't change (3.57 km against 3.54 km). On a stand, 100 m after 2027 needs DUT1 typed in.
- **Gravity outside Thailand** limits stand accuracy (goal 1).

---

## Goal 4: a first-time user in under 60 seconds (NOT MEASURED)

This needs people (T7). What the app does to make it likely:
- It opens on the camera mode with one button (เริ่ม).
- The iOS permission prompts appear on the first tap.
- Each shot is a 3-second hold with a ring countdown. After a shot, the app says which way to turn and shows 4 dots for the 4 shots.
- An answer appears after the first shot, with a warning, and gets better with each shot.

Estimate from the steps: 1 tap, 2 permission prompts, then 4 × (3 s hold + about 1 s solve + about 5 s turning), about 40–45 s.
This is an estimate, not a measurement. Test T1 (does Safari's camera see stars at all) comes first. If it fails, this goal fails in camera
mode and depends on Photo mode instead.

---

## Goal 5: a student, by hand, within 1 km in 10 minutes

**Arithmetic (SIMULATED cases, checked by code).** `sim/hand_check.mjs` runs the method in `hand.js`, a step-by-step replica of the
calculator work, rounding every written number as the student is told to. It covers 2,000 random places (|lat| < 85°) and times (2000–2050).
Results are in `results/hand_check.json`:

| Method | Cases | Hand vs app: median | p99 | max | Over 1 km |
|---|---|---|---|---|---|
| Two stars (34 numbers written) | 2000 | 87 m | 153 m | 182 m | 0 |
| Two stars, no rounding | 2000 | 85 m | 147 m | 180 m | 0 |
| Polaris + one star, 2 passes (23 numbers) | 871 | 115 m | 334 m | 402 m | 0 |
| Distance to a destination (haversine vs ellipsoid) | 2000 | 0.05 km | 0.16 km | 0.21 km | 0 |

The app itself lands within 9 m of the true point from the same rounded inputs. The hand-vs-app gap comes from Bennett's refraction formula
(MATH_TH 3.2), not from rounding.

**Time (NOT MEASURED).** T8 gives 10 students the method sheet (MATH_TH section 3) and a case each, and times them.
`sim/hand_cases.mjs` prints ten cases with an answer key (`results/hand_cases.md`). The full worked example in MATH_TH section 6 can be checked line by line.

---

## Your two photos

`sim/solve_photos.mjs` processes both from their pixels (`results/photos_solved.json`). Neither photo is in the repository (DECISIONS D3).

| | Photo 1 (1000025151.jpg) | Photo 2 (1000025150.jpg) |
|---|---|---|
| Size | 1440 × 1920 | 1290 × 1720 |
| Points detected | 200 | 49 |
| Stars matched | 95 | 7 |
| Fit | 0.84 px rms | 0.82 px rms |
| Chance of a false match | 10^−226.6 | 10^−11.6 |
| Field of view (diagonal) | 83.0° | 83.4° |
| Centre of the frame | RA 316.34°, Dec +20.28° | RA 315.34°, Dec +32.11° |
| Centre as seen from Loei at that time | 85.6° up, azimuth 50° | 75.4° up, azimuth 3° |
| Planets in frame | none | none |
| Tilt in the file | none | none |
| Error if "straight up" were assumed | 4.39° ≈ 488 km | 14.64° ≈ 1,628 km |

What the files contain (REAL): an EXIF Orientation tag and nothing else, with no capture time and no Apple MakerNote. They look re-saved
(37 kB and 15 kB). The times used are the ones you gave.

---

## Screenshots

Taken with Playwright's Chromium at iPhone 15 size (393 × 852, ×3). This is not Safari on a real iPhone.
They are in [`screenshots/`](screenshots/):

| File | What it shows | Data |
|---|---|---|
| ![](screenshots/01-find-camera-light.png) `01-find-camera-light` | First screen, camera mode | — |
| ![](screenshots/02-photo-real-light.png) `02-photo-real-light` | Photo 1, stars named (95 matched) | REAL photo |
| ![](screenshots/02b-photo-real-answer.png) `02b-photo-real-answer` | The answer for photo 1: stars known, no position because the file has no tilt | REAL photo |
| ![](screenshots/03-photo-real-dark.png) `03-photo-real-dark` | Same, dark theme | REAL photo |
| ![](screenshots/04-photo-real-en.png) `04-photo-real-en` | Same, English | REAL photo |
| ![](screenshots/11-photo2-real.png) `11-photo2-real` | Photo 2 (7 stars) | REAL photo |
| ![](screenshots/05-angles-simulated-input.png) `05-angles-simulated-input` | Star angles mode: Altair and Fomalhaut | SIMULATED altitudes (what Loei would see) |
| ![](screenshots/06-destination.png) `06-destination` | Distance and direction to Bangkok | from the simulated input above |
| ![](screenshots/07-hand-two-star.png) `07-hand-two-star` | By hand, two stars, step by step with a check box per step | SIMULATED example |
| ![](screenshots/08-hand-polaris.png) `08-hand-polaris` | By hand, Polaris + one star | SIMULATED example |
| ![](screenshots/09-hand-dark.png) `09-hand-dark` | By hand, dark theme | SIMULATED example |
| ![](screenshots/10-simulator-handheld.png) `10-simulator-handheld` | Accuracy simulator, handheld | SIMULATED |

The images are narrow previews. Open a file for full size. The date fields show Chromium's own format. Safari on an iPhone draws its own.

---

## What is still missing

| Missing | Why it matters | How to get it |
|---|---|---|
| iPhone accelerometer drift (Allan deviation at 60 s) | Decides goal 1 on a stand | T2: 3 h on a table with the in-app sensor log, then `check/allan.py` |
| Whether Safari's live camera sees stars | Camera mode, goal 4 | T1 |
| Apple MakerNote tilt sign and axes | Photo mode with a tilt | T3 |
| Real stand and handheld accuracy | Goal 1 | T4, T5 |
| Solver speed on an iPhone | Goal 2, under 1 s | T6, in-app speed test |
| First-time user time | Goal 4 | T7 |
| Student time by hand | Goal 5 | T8 |
| World gravity grid | Stand accuracy outside Thailand | Build a 5′ grid from all GGMplus tiles (about 74 GB to download, about 7 MB to ship) |

## Reproduce

See [README.md](README.md).
