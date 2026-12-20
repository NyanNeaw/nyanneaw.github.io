/* Read what a JPEG says about itself: when it was taken, the lens, and, in
   photos straight from an iPhone, the gravity reading Apple stores in its
   MakerNote (tag 0x0008, "AccelerationVector" in ExifTool's naming: x, y, z
   in g, x to the phone's left, y toward its bottom, z into the screen, as
   seen from the front). Many apps and messengers strip all of this. */

export function readExif(buf) {
  const v = new DataView(buf);
  if (v.getUint16(0) !== 0xffd8) return null;
  let p = 2;
  while (p + 4 < v.byteLength) {
    const mark = v.getUint16(p), len = v.getUint16(p + 2);
    if (mark === 0xffe1 && v.getUint32(p + 4) === 0x45786966) return parseTiff(v, p + 10);
    if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) break;
    p += 2 + len;
  }
  return null;
}

function parseTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le), i32 = o => v.getInt32(o, le);
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  const readIfd = (off, base, l16 = u16, l32 = u32, li32 = i32) => {
    const out = {};
    if (off <= 0 || base + off + 2 > v.byteLength) return out;
    const n = l16(base + off);
    for (let k = 0; k < n; k++) {
      const e = base + off + 2 + 12 * k;
      if (e + 12 > v.byteLength) break;
      const tag = l16(e), type = l16(e + 2), cnt = l32(e + 4);
      const sz = (SIZE[type] || 1) * cnt;
      const at = sz <= 4 ? e + 8 : base + l32(e + 8);
      if (at + sz > v.byteLength) continue;
      let val;
      if (type === 2) { val = ''; for (let i = 0; i < cnt; i++) { const c = v.getUint8(at + i); if (c) val += String.fromCharCode(c); } }
      else if (type === 3) val = cnt === 1 ? l16(at) : Array.from({ length: cnt }, (_, i) => l16(at + 2 * i));
      else if (type === 4) val = cnt === 1 ? l32(at) : Array.from({ length: cnt }, (_, i) => l32(at + 4 * i));
      else if (type === 5) val = Array.from({ length: cnt }, (_, i) => l32(at + 8 * i) / l32(at + 8 * i + 4));
      else if (type === 10) val = Array.from({ length: cnt }, (_, i) => li32(at + 8 * i) / li32(at + 8 * i + 4));
      else if (type === 7) val = { offset: at, length: cnt };
      else val = l32(e + 8);
      if (Array.isArray(val) && val.length === 1) val = val[0];
      out[tag] = val;
    }
    return out;
  };
  const ifd0 = readIfd(u32(t + 4), t);
  const exif = ifd0[0x8769] ? readIfd(ifd0[0x8769], t) : {};
  const out = {
    make: ifd0[0x010f], model: ifd0[0x0110], orientation: ifd0[0x0112] || 1,
    dateTimeOriginal: exif[0x9003], offsetTimeOriginal: exif[0x9011], subSec: exif[0x9291],
    exposure: exif[0x829a], focal35: exif[0xa405], focalMm: exif[0x920a],
  };
  // Apple MakerNote: "Apple iOS\0", version, "MM", then an IFD at +14 whose
  // offsets count from the start of the MakerNote; always big-endian
  const mn = exif[0x927c];
  if (mn && mn.length > 16 && String.fromCharCode(...Array.from({ length: 9 }, (_, i) => v.getUint8(mn.offset + i))) === 'Apple iOS') {
    const b16 = o => v.getUint16(o, false), b32 = o => v.getUint32(o, false), bi32 = o => v.getInt32(o, false);
    const ap = readIfd(14, mn.offset, b16, b32, bi32);
    if (Array.isArray(ap[0x0008]) && ap[0x0008].length === 3) out.appleAccel = ap[0x0008];
  }
  // when it was taken, as UTC milliseconds, if the offset is known
  if (out.dateTimeOriginal) {
    const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(out.dateTimeOriginal);
    if (m) {
      const local = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + (out.subSec ? +('0.' + String(out.subSec).replace(/\D/g, '')) * 1000 : 0);
      out.localMs = local;
      const o = /^([+-])(\d\d):(\d\d)/.exec(out.offsetTimeOriginal || '');
      if (o) out.utcMs = local - (o[1] === '-' ? -1 : 1) * (o[2] * 3600000 + o[3] * 60000);
    }
  }
  return out;
}

/* "up" in the W3C device frame (x right, y up, z out of the screen) from
   Apple's vector. Apple's axes are the negatives of the W3C ones. If the
   stored vector is the accelerometer reading (it points UP at rest, which is
   what ExifTool's sample values suggest), up = -appleAccel in W3C axes'
   terms. UNVERIFIED on a real iPhone: TESTS.md, test T3, settles the sign. */
export function upFromAppleAccel(a, sign = 1) {
  const u = [-a[0] * sign, -a[1] * sign, -a[2] * sign];
  const l = Math.hypot(...u);
  return l > 0.5 && l < 1.5 ? u.map(x => x / l) : null;
}

/* The picture as displayed is turned by the EXIF orientation; "up" is in the
   phone's own axes. Return the "up" a phone held UPRIGHT would have reported
   for the same picture axes, so the solver can treat every photo as portrait.
   6 = held upright (iPhone's usual), 1 = top of the phone to the left,
   3 = top to the right, 8 = upside down. UNVERIFIED on a real iPhone (T3). */
export function orientUp(u, orientation) {
  if (!u) return u;
  if (orientation === 1) return [-u[1], u[0], u[2]];
  if (orientation === 3) return [u[1], -u[0], u[2]];
  if (orientation === 8) return [-u[0], -u[1], u[2]];
  return u;
}
