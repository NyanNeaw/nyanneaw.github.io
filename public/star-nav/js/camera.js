/* Live camera and tilt sensor.
   A shot stacks every video frame for a few seconds (faint stars add up,
   noise averages out) and averages the gravity reading over the same window.
   Whether Safari's live video is sensitive enough to show stars is not known
   until it is tried on a real iPhone under a dark sky: TESTS.md, test T1. */
import { upFromOrientation } from './locate.js';

export class Sky {
  constructor(video) { this.video = video; this.motion = []; this.orient = null; this.stream = null; }

  /* Must run inside a tap: iOS asks for both permissions only then. */
  async start() {
    let motionOk = true;
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      try { motionOk = (await DeviceMotionEvent.requestPermission()) === 'granted'; } catch (e) { motionOk = false; }
      try { if (DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (e) {}
    }
    addEventListener('devicemotion', this._onMotion = e => {
      const g = e.accelerationIncludingGravity; if (!g || g.x == null) return;
      this.motion.push({ t: performance.now(), g: [g.x, g.y, g.z], rr: e.rotationRate ? [e.rotationRate.alpha, e.rotationRate.beta, e.rotationRate.gamma] : null });
      if (this.motion.length > 4000) this.motion.splice(0, 1000);
    });
    addEventListener('deviceorientation', this._onOrient = e => { if (e.beta != null) this.orient = { beta: e.beta, gamma: e.gamma, t: performance.now() }; });
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    this.video.srcObject = this.stream; this.video.muted = true; this.video.playsInline = true;
    await this.video.play();
    return { motionOk };
  }

  stop() {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    removeEventListener('devicemotion', this._onMotion); removeEventListener('deviceorientation', this._onOrient);
    this.stream = null;
  }

  /* Stack frames for `seconds`. Returns the stacked brightness image and
     the phone's "up" (device frame, W3C axes) averaged over the same time. */
  async shoot(seconds, onTick) {
    const v = this.video;
    const scale = Math.min(1, 2016 / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.round(v.videoWidth * scale), h = Math.round(v.videoHeight * scale);
    const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true });
    const sum = new Float32Array(w * h);
    let frames = 0;
    const t0 = performance.now(), m0 = this.motion.length;
    const tStart = t0;
    await new Promise(done => {
      const step = () => {
        const now = performance.now();
        g.drawImage(v, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data;
        for (let i = 0, j = 0; i < sum.length; i++, j += 4) sum[i] += 0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2];
        frames++;
        onTick && onTick(Math.max(0, seconds - (now - t0) / 1000));
        if (now - t0 >= seconds * 1000) return done();
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(step);
      };
      step();
    });
    const tEnd = performance.now();
    for (let i = 0; i < sum.length; i++) sum[i] /= frames;
    // gravity over the same window
    const win = this.motion.slice(m0).filter(s => s.t >= tStart && s.t <= tEnd);
    const up = averageUp(win, this.orient);
    return { lum: sum, w, h, frames, utcMs: Date.now() - (tEnd - tStart) / 2, ...up, samples: win.length };
  }
}

/* The mean gravity reading, its sign checked against the orientation angles
   (iOS WebKit has reported accelerationIncludingGravity with the opposite
   sign to the W3C spec; this works either way). */
export function averageUp(win, orient) {
  if (!win.length) return { upDev: orient ? upFromOrientation(orient.beta, orient.gamma) : null, upSource: orient ? 'orientation' : 'none', moveDeg: null };
  const m = [0, 0, 0];
  for (const s of win) for (let k = 0; k < 3; k++) m[k] += s.g[k] / win.length;
  let l = Math.hypot(...m);
  let u = m.map(x => x / l);
  const ref = orient ? upFromOrientation(orient.beta, orient.gamma) : null;
  if (ref && u[0] * ref[0] + u[1] * ref[1] + u[2] * ref[2] < 0) u = u.map(x => -x);
  // how much the phone moved during the window (spread of the direction)
  let spread = 0;
  for (const s of win) { const n = Math.hypot(...s.g); const c = Math.abs(s.g[0] * m[0] + s.g[1] * m[1] + s.g[2] * m[2]) / (n * l); spread = Math.max(spread, Math.acos(Math.min(1, c))); }
  return { upDev: u, upSource: 'motion', moveDeg: spread * 180 / Math.PI, g: l };
}

/* Altitude of a star sighted along the phone's top edge (device +y). */
export function topEdgeAltitude(orient) {
  if (!orient) return null;
  const u = upFromOrientation(orient.beta, orient.gamma);
  return Math.asin(Math.max(-1, Math.min(1, u[1]))) * 180 / Math.PI;
}
