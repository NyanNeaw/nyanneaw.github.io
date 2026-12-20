# Decision log

The brief said not to ask questions. These are the choices made without asking.
For each one: what was chosen, why, and what it costs. Later entries refer to earlier ones by number.

## Scope and honesty

**D1. Two folders.** The app is in `public/star-nav/`. Vite copies `public/` unchanged, so it is served at
`/star-nav/` on GitHub Pages. It has no build step and no dependencies. The evidence (simulations,
checks, results, docs) is in `star-nav-lab/`, which is never deployed. No existing file in the site was changed.

**D2. "Simulated" is said every time.** Every number made from synthetic skies or simulated sensors carries the word SIMULATED.
This applies in the results JSON (`"simulated": true` or a `note`), in the docs and in the app. The simulator page has a fixed banner,
and the hand-method example is titled "ตัวอย่าง (ข้อมูลจำลอง)". The only real-world inputs are the two photos you sent,
the published catalogues and models, and Astropy.

**D3. Your photos are not committed.** They are your files, and they show a place. The repository instead holds:
- what was measured from them: `results/photos_solved.json`, which has star positions and fits but no pixels;
- screenshots of the app showing photo 1, as evidence that it runs on a real photo.

The photos were read as files (JPEG, 1440×1920 and 1290×1720). Star positions were measured from the pixels, not guessed.

**D4. The photos alone can't give a position, and the app says so.** Neither file has a tilt. As the brief says, "no tilt saved":
their EXIF holds only an Orientation tag, with no capture time and no Apple MakerNote. They look re-saved (37 kB and 15 kB),
so the times used are the ones you gave. Without the direction of "up",
the set of stars fixes only where the camera pointed in the sky, not where on Earth it stood. MATH_TH.md section 1 proves this.
The app identifies the stars and then asks for the tilt. It does not invent a tilt. The report shows what
assuming "pointed straight up" would have cost: 488 km for photo 1 and 1,628 km for photo 2.

## Astronomy

**D5. Full IAU 2006/2000B, not a textbook shortcut.** A stand needs 0.1″-class star positions: 100 m is 3.2″.
The full model does this in about 1 ms. Each step was checked against Astropy (REPORT.md, "Astropy check").

**D6. Catalogue: HYG v4.1, Hipparcos stars to V = 6.0 (5,041 stars).** It is small enough to ship (378 kB),
and it has proper motions and parallaxes for 2000–2050. Licence CC BY-SA 4.0, credited in the app's settings
under "ที่มาของข้อมูล".

**D7. Earth orientation: the IERS finals2000A table is shipped (5-day steps, 2000 to Dec 2027).**
It was last measured at MJD 61377 (Dec 2026); after that it is the IERS prediction. Past the table's end the app warns,
and it lets you type DUT1 yourself. DUT1 stays within ±0.9 s while leap seconds exist. That is up to 420 m·cos φ, so it
matters on a stand (`budget_hand_after2027.json` shows it doesn't matter handheld). Leap seconds stop by 2035
(CGPM 2022, Resolution 4), after which |DUT1| may grow past 0.9 s.

**D8. Refraction: ERFA's refco model** with the pressure and temperature you set (default 1010 hPa, 25 °C).
Below 15° up, any refraction model is uncertain (by up to 27″ at 5–10° against Astropy's model, and more because real air
differs from the model). So the hand method's star picker only takes stars 25–75° up, and the camera is aimed 60–70° up.
The hand method uses
Bennett's formula instead, because it fits on a calculator. Its ≈3% difference is the main reason the hand answer is
about 90 m from the app's (D20).

## Finding the stars (goal 2)

**D9. A home-made plate solver instead of astrometry.net.** astrometry.net's index files are hundreds of MB, and it is C code.
The solver here is in plain JavaScript, using the same core idea.
1. Hash triangles of bright image stars.
2. Look up catalogue triangles of the same shape.
3. Fit a rotation (Kabsch).
4. Check every other star.
5. Accept only if the match is too good to be chance: at least 7 matched stars, and the binomial log-odds must be > 9, meaning fewer than one false lock in a billion.

**D10. Benchmark fixes that came from the failures** (REPORT.md, goal 2, shows the history):
- **Rescue a fit with the wrong scale.** If a fit explains less than half the stars, retry with the focal length ×0.94…×1.10 and keep the result that matches more stars.
- **Score k−2, not k.** The 3 stars of the seed triangle can't count as evidence for it. Counting them caused the one real false lock found (seed 22, frame 1842, 7 matches).
- **Don't name a "star" that is too faint for this photo.** A match more than 0.75 mag fainter than the second-faintest matched star is kept for the fit but left unnamed. Every wrong label left in 10,000 frames was this case: a speck of noise exactly where a real faint star is hidden.

**D11. What counts as correct.** In each frame, every star the app *names* must be that star.
Two stars closer than 130″ are one blob on a phone and count as either. A frame where the app says "not enough stars" counts as
not answered, not wrong. Accuracy is wrong answers divided by answered frames. The answer rate is reported next to it, so
refusing too often can't hide. "Half the sky covered" means half the frame is masked, split by a random line through the frame.

**D11b. Time limit: 0.75 s for the solver.** Goal 2 says under 1 s. On photo 1, star detection took 0.15 s (Node).
The solver stops after 0.75 s, which leaves room for detection. A frame it can't solve in time counts as "not answered".
The camera mode and the in-app speed test use the same 0.75 s. An earlier limit of 0.95 s let one frame without stars finish at 1.003 s,
which is why it was lowered. The runs made at 0.95 s are kept in `results/bench_history/`. Photo mode allows 4 s, because a picked photo is
not a live view. Goal 2 is measured at 0.75 s.

**D11c. Only the 1× lens.** The solver is tuned for the main camera's 70–86° field. On telephoto fields (25–40°), most frames
run out of time, and the app tells you to use the 1× lens. REPORT.md, goal 2, shows the telephoto numbers anyway.

## Position (goal 1)

**D12. The session solve estimates the tilt sensor's error rather than trusting it.** The unknowns are latitude,
longitude, the phone-to-camera rotation (3) and an accelerometer bias (3). Turning the phone between shots
makes a fixed bias show up as a circle, so it can be separated from the position (MATH_TH.md section 2.4). An early version
modelled the bias as a rotation, which is wrong when the roll changes between shots. That gave a 2.7 km median on the stand.
Modelling it as an additive vector in the accelerometer's own axes fixed it.

**D13. The stand protocol is 8 shots of 60 s, turning 180° each time.** A real tripod's pan axis keeps the roll. A 60 s
average beats down white noise. The 180° turn makes the bias reverse. Handheld is 4 shots of 3 s, turning 90°.

**D14. Simulated sensor numbers.** They come from consumer MEMS datasheets:
- noise 150 µg/√Hz;
- fixed bias up to 15 mg;
- clock 0.1 s;
- for handheld, about 700 µg of hand sway per shot and 4° pointing jitter.

The one number nobody publishes for an iPhone is how much the bias wanders from one minute to the next. The simulation uses 20 µg and
reports a sweep from 5 to 80 µg, because the stand result depends on it. Test T2 measures it.

**D15. Gravity correction (deflection of the vertical) for Thailand only.** Stars and a level give the direction of local
gravity. Maps use the ellipsoid. The angle between the two is typically 5.8″ (179 m) over land (GGMplus). That alone makes a
100 m median on a stand impossible without a gravity model (MATH_TH.md section 2.3). The app ships a 3′ grid from GGMplus
(Hirt et al. 2013) for 5–21 N, 97–106 E. It is 230 kB and leaves a median residual of 10 m. A world grid at 5′ would be about 7 MB, and building it needs
the full 74 GB GGMplus download, so it was left out. Outside Thailand the app says so: "may be about 200 m further off".

**D16. Polaris is a choice, not a requirement.** The general solver works from any stars. That covers the southern sky and
nights when Polaris is behind something. Polaris is used where it helps the person: the default first row in Star angles mode, and
the second hand method (latitude almost straight from its altitude).

**D17. Planets and the Moon are not in the catalogue.** A planet is just an unmatched bright dot, and the solver ignores it.
The fit is only accepted if the rest is too good to be chance (D9), so a planet can't cause a false match. It only costs a matched star.
The app does not label planets. `astro.js` has a low-precision planet ephemeris (arcminutes, checked against Astropy), which the lab
used to confirm that no planet was in your photos.

## Camera, photo and sensors (iPhone)

**D18. Live camera via `getUserMedia`, stacking frames.** Safari doesn't give a web page long exposures. The app asks for the
largest environment camera stream (ideally 3840×2160) and averages 3 s of frames to lift faint stars. Whether that
shows enough stars on a real iPhone is unknown, as the brief says. Test T1 settles it. If it fails, Photo mode
and Star angles mode don't need the live camera.

**D19. Tilt from a photo's own metadata (Apple MakerNote tag 0x0008) is unverified.** ExifTool documents this tag as
"AccelerationVector". Its sign convention and axes here are a reasoned guess, not a measurement. Test T3 checks them,
and it is a one-line fix if wrong. Neither of your photos has the tag, which is the same finding as D4.

## Hand method (goal 5)

**D20. Two-star closed form as the main method.** It needs only a calculator, no iteration and no tables beyond what the app
prints. The steps are 34 numbers written down. The rounding rules are fixed and stated:
- 4 decimals for degrees;
- 6 for vector components and hours;
- 2 for refraction in arcmin.

They were chosen so rounding costs under 0.2 km. The student uses GMST (one formula), so the app prints α′ = apparent RA − equation
of the equinoxes; this hides nutation from the student without losing accuracy.

**D21. The sign rule for the two mirror answers** ("is star 2 on your left as you face star 1?") replaces asking the
student to choose between two solutions. The app prints the answer to that question with the table.

## Interface

**D22. Thai first, English toggle, light by default.** These follow your UI rules (tetouirules):
- one accent colour, taken from the colour of the brightest star the app named in your sky (B−V → temperature → hue);
- dot titles and line icons;
- no emoji;
- springy motion that switches off with reduced-motion;
- the app's own pop-ups instead of `confirm()`.

**D23. Offline.** A service worker caches every file on the first visit (`sw.js`, cache `starnav-1`). There are no network calls after that.
Settings and the language choice are kept in `localStorage`.

**D24. The speed test and sensor log live inside the app** (gear menu). Tests T2 and T6 then need nothing but the phone and the
published page.

## Process

**D25. One branch (`claude/star-nav`) and one PR, not merged**, as asked. The generated data (`stars.json`, `eop.json`, the DOV grid)
is committed, so the site works without running Python. The scripts that make it are in `star-nav-lab/build/`.
