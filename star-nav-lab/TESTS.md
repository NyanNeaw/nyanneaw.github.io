# Star Nav: tests that need a real iPhone or a real person

Everything in `REPORT.md` that comes from code was run in this repository on
synthetic star fields and simulated sensors. Those runs can show what the method
*can* do and where no method can go. They cannot show what an actual iPhone's
camera and accelerometer do, or how long a person takes. These tests can.

Each test says what it settles, what you need, the steps, and what to write
down. Please record the iPhone model, the iOS version and the date. Send the
files (the app saves CSV files) with the results.

Open the app at `https://nyanneaw.github.io/star-nav/`. Open it once with internet,
then turn on airplane mode: the status bar should say "ใช้ได้แบบออฟไลน์" (works offline).

| Test | Settles | Needs | Time |
|---|---|---|---|
| T1 | Does Safari's live camera see stars? | iPhone, dark sky | 15 min |
| T2 | How stable is the iPhone accelerometer? (decides goal 1, stand) | iPhone, a table | 3 h (unattended) |
| T3 | Does a photo straight from the Camera app carry a usable tilt? | iPhone, dark sky, a computer with ExifTool | 20 min |
| T4 | Goal 1, on a stand | iPhone, tripod with a turning head, a known point | 30 min |
| T5 | Goal 1, handheld | iPhone, a known point | 15 min |
| T6 | Goal 2's 1-second limit on a real phone | iPhone | 5 min |
| T7 | Goal 4: a first-time user in under 60 s | iPhone, 10 people who have never used the app | 15 min each |
| T8 | Goal 5: a student by hand in 10 minutes | scientific calculators, 10 students, a stopwatch | 15 min each |

A **known point** is a place whose coordinates you know to better than 10 m, for example from a
survey benchmark, or from the average of 10 minutes of GPS on another phone. Note
that GPS gives *geodetic* (map) coordinates; Star Nav gives what the stars and
gravity say, corrected to geodetic coordinates by its Thailand gravity grid (see
REPORT.md, goal 1).

---

## T1. Does Safari's live camera see stars?

**Why:** the camera mode stacks live video frames. Safari gives a web page
the video stream, not the Camera app's night mode. Video frames have short exposures
and automatic gain. Nobody has measured whether that is enough under a real sky
(the brief says so too). If it is not, the Photo and Star angles modes still work.

**Steps**
1. Dark place, no Moon if possible, phone upright (portrait).
2. Star Nav → หาตำแหน่ง → กล้อง → เริ่ม. Allow the camera and motion.
3. Point at the darkest part of the sky, ~60° up. Press ถ่ายฟ้า and hold still for 3 s.
4. Repeat for 4 directions (turn right 90° each time).

**Record:** for each shot, whether stars were found (the "n ภาพ · m ดวง" line, or the "เจอดาวไม่พอ" note),
the number of stars m, and a screenshot. Also note the sky (city / suburb / dark, Moon up or not).

**Pass:** at least 3 of the 4 shots name 8 or more stars at a suburban or darker sky.
**If it fails:** the camera mode cannot be the main mode on that iPhone. Use Photo mode (T3) or
Star angles mode. Write down the iPhone model. Newer models have more sensitive sensors.

## T2. How stable is the accelerometer? (Allan deviation)

**Why:** on a stand, after the phone is turned between shots, what is left is the
accelerometer's *bias wander*. This is how much its zero drifts between one shot and
the next. The simulation shows that goal 1 on a stand needs the wander to be
about 25 µg or less (REPORT.md, goal 1, table G1-c). No published Allan
deviation for an iPhone accelerometer was found. This test measures it.

**Steps**
1. Put the phone flat, screen up, on a heavy table in a quiet room. Plug in the charger.
2. Settings (gear) → บันทึกเซนเซอร์ → เริ่มบันทึก. Keep the screen on (Auto-Lock: Never).
3. Leave it for **3 hours**. Don't touch the table.
4. Press หยุดและบันทึกไฟล์ and send the CSV.

**Analysis:** `python3 star-nav-lab/check/allan.py starnav-sensor-*.csv` prints the
Allan deviation of x, y and z in µg at τ = 1, 10, 60, 300 and 1000 s, and a verdict.
`python3 star-nav-lab/check/allan.py --selftest` checks the script on made-up white noise:
for 150 µg/√Hz it gets 19.4 µg at 60 s, against 19.4 in theory.

**What it decides:** σ(60 s), the Allan deviation at 60 s, is the spread of one 60-second
shot's tilt from the next shot's. It includes both white noise and wander. The stand simulation uses
white noise of 150 µg/√Hz plus a wander of 20 µg, which is about 24 µg in total, and gets an 87 m median.
With a wander of 40 µg, about 42 µg in total, it gets 126 m.
- σ(60 s) ≤ 25 µg: goal 1 on a stand is expected to pass in Thailand.
- σ(60 s) ≥ 40 µg: goal 1 on a stand is expected to fail.
- In between: run T4.

## T3. Does a Camera-app photo carry its tilt?

**Why:** iPhone photos store a gravity vector in Apple's MakerNote
(ExifTool calls it `AccelerationVector`). If Safari keeps it when you pick a photo, Photo mode
gives a full position from one ordinary night photo. Two things are unverified: its sign
convention and whether Safari's photo picker keeps it.

**Steps**
1. Camera app, Photo mode, night mode on, phone on something steady. Take 3 photos of the sky,
   held upright, then 1 held sideways (landscape).
2. AirDrop the originals to a computer and run `exiftool -a -G1 -AccelerationVector -Orientation IMG_xxxx.HEIC`.
   Write down the values.
3. In Star Nav → รูปถ่าย, pick the same photos (the picker, "Most Compatible").
   Note whether the app asks for tilt ("รูปนี้ไม่มีค่าความเอียง") or gives a position.

**Pass:** the app gives a position within 5 km of the known point for the upright photos.
**If the answer is far off by about twice the camera's tilt:** the sign is inverted. Change
`upFromAppleAccel(a, sign = 1)` to `sign = -1` in `js/exif.js`. For the landscape photo, check the
orientation table in `orientUp`.

## T4. Goal 1 on a stand (median < 100 m)

**Needs:** a tripod with a panning head, a known point in Thailand (inside the gravity grid), and a clear sky.
Set the phone clock automatically while online first (the clock adds 44 m per 0.1 s of error).

**Steps** (one *session*)
1. Mount the phone upright on the tripod, the camera pointing about 70° up. Lock the tilt.
2. Camera mode, เริ่ม. Press ถ่ายฟ้า, then turn **only the pan axis** 180°, press ถ่ายฟ้า again.
   Repeat until 8 shots (4 each way).
3. Write down the answer and the ± value.

Do **10 sessions** on different nights (or at least different hours).

**Record:** each answer and the known point. Compute the distance (the app's ปลายทาง panel
gives it if you type the known point in). **Pass:** the median of the 10 distances is under 100 m.

## T5. Goal 1 handheld (median < 5 km)

**Steps** (one session): hold the phone upright, camera about 65° up, press ถ่ายฟ้า, hold still
3 s; turn right 90°, repeat; 4 shots in total. Write down the answer. **10 sessions**, ideally
by 3 different people. **Pass:** the median distance to the known point is under 5 km.

## T6. Goal 2's one second, on the phone

**Steps:** gear → ทดสอบความเร็ว → เริ่มทดสอบ. It identifies 200 simulated half-covered skies.
It prints `answered/200 · correct x/answered · p50 · p99 · max ms` and the browser's user agent.
**Pass:** max < 1000 ms. (On the development machine in Chromium: median 3.1 ms, p99 204 ms, max 416 ms.)
The star fields are simulated, but the timing is the phone's own.

## T7. Goal 4: a first-time user in under 60 seconds

**Who:** 10 people who have never seen the app, outdoors, at night, with an iPhone
that has not opened the app before (or Safari's site data cleared).

**Script for the tester:** say only "This app finds where you are from the stars. Please find
your position." Do not help. Start the stopwatch when they get the phone with the app open on its
first screen. Stop it when a latitude and longitude appear in คุณอยู่ที่ after **4 shots**.
(A single shot shows an answer too, with a warning. Record both times.)

**Record:** both times, where they hesitated, and every permission prompt they met.
**Pass:** the median of the 4-shot time is under 60 s. **Expected from a dry run of the steps:** 1 tap to start, 2 iOS permission prompts,
4 × (3 s hold + about 1 s solve + about 5 s turning) ≈ 40–45 s. This is an estimate, not a measurement.

## T8. Goal 5: by hand within 1 km in 10 minutes

**Who:** 10 students who know the competition syllabus (trigonometry, vectors), each with a
scientific calculator (Casio fx-991 class), the one-page method sheet (`MATH_TH.md`, section 3) and the
table the app gives (คิดเอง page: วันที่-เวลา, DUT1, P, T, and α′, δ, h′ of two stars).

**Steps:** give each student a different case (the คิดเอง page after a real fix, or
`node star-nav-lab/sim/hand_cases.mjs 10` for ten printed cases). Start the stopwatch, stop
it when they write a latitude and longitude.

**Record:** the time and the answer. Compute the distance to the app's answer (the page shows it).
**Pass:** the median time is ≤ 10 minutes, and the median distance is ≤ 1 km.
The arithmetic alone, done by the replica in `hand.js`, lands within 0.18 km in all 2,000
simulated cases (REPORT.md, goal 5), so any larger miss is a slip in keying or copying.
