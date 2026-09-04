/* ---------------------------------------------------------------------
   The small amount of linear algebra one object on a stage needs.

   Column-major, the layout WebGL expects, so a matrix goes straight into
   `uniformMatrix4fv` with `transpose: false` — there is no convention to
   convert and therefore no convention to get wrong.

   EVERY FUNCTION WRITES INTO AN `out` YOU OWN, and that is the only reason
   this file looks like gl-matrix instead of like maths. A render loop that
   allocates a fresh Float32Array for each of five transforms, times sixty
   frames a second, is nine hundred throwaway objects a second handed to the
   garbage collector — which arrives, eventually, in the middle of a spin.
   Allocate once, write forever.

   This is not a matrix library. It is the seven operations one scene needs,
   because pulling in a dependency to multiply eight matrices a frame would
   be doing less work than its own import statement.
   --------------------------------------------------------------------- */

export type Mat4 = Float32Array;
export type Mat3 = Float32Array;

export const mat4 = (): Mat4 =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export const mat3 = (): Mat3 => new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

/**
 * out = a * b. `out` may safely be `a` or `b`.
 *
 * AND THE ONLY REASON THAT IS TRUE is the sixteen locals below.
 *
 * The obvious loop — read b's column, write out's column, repeat — is wrong
 * whenever `out` is `a`: writing column 0 of the result overwrites a[0..3],
 * and column 1 then reads a[0] expecting the original. It does not crash and
 * it does not warn. It quietly returns a matrix that is right in its first
 * column and wrong in the other three.
 *
 * This shipped, with a comment above it claiming it was safe. What it did
 * was collapse the plushie along one axis, which looked so exactly like a
 * flat model that it was measured, believed, and written up as a property
 * of the artwork. Snapshot both inputs first; it is sixteen reads.
 */
export function multiply(out: Mat4, a: Mat4, b: Mat4): Mat4 {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  for (let c = 0; c < 4; c += 1) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4 + 0] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[c * 4 + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[c * 4 + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[c * 4 + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

/** glTF gives a node either a matrix or a translation/rotation/scale triple */
export function fromTRS(out: Mat4, t: number[], r: number[], s: number[]): Mat4 {
  const [x, y, z, w] = r;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const [sx, sy, sz] = s;

  out.set([
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    t[0], t[1], t[2], 1,
  ]);
  return out;
}

export function perspective(out: Mat4, fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  out.set([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
  return out;
}

export function translation(out: Mat4, x: number, y: number, z: number): Mat4 {
  out.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  return out;
}

export function scaling(out: Mat4, x: number, y: number, z: number): Mat4 {
  out.set([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
  return out;
}

export function rotationX(out: Mat4, a: number): Mat4 {
  const c = Math.cos(a), s = Math.sin(a);
  out.set([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  return out;
}

export function rotationY(out: Mat4, a: number): Mat4 {
  const c = Math.cos(a), s = Math.sin(a);
  out.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  return out;
}

export function rotationZ(out: Mat4, a: number): Mat4 {
  const c = Math.cos(a), s = Math.sin(a);
  out.set([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
}

/**
 * The normal matrix: the inverse transpose of the upper-left 3x3.
 *
 * WHY NOT JUST USE THE UPPER-LEFT 3x3. For rotation and uniform scale it
 * would be right, and every matrix in this model's own hierarchy is exactly
 * that. But the plushie SQUASHES when you press her, and a squash is a
 * non-uniform scale — under which a plain 3x3 tilts every normal the wrong
 * way and the lighting slides around on her while she deforms. Fifteen
 * lines to never think about it again.
 */
export function normalMatrix(out: Mat3, m: Mat4): Mat3 {
  const a00 = m[0], a01 = m[1], a02 = m[2];
  const a10 = m[4], a11 = m[5], a12 = m[6];
  const a20 = m[8], a21 = m[9], a22 = m[10];

  const b01 = a22 * a11 - a12 * a21;
  const b11 = -a22 * a10 + a12 * a20;
  const b21 = a21 * a10 - a11 * a20;

  let det = a00 * b01 + a01 * b11 + a02 * b21;
  // a degenerate matrix would put NaN into every normal; hand back identity
  if (!det) {
    out.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    return out;
  }
  det = 1 / det;

  out.set([
    b01 * det, b11 * det, b21 * det,
    (-a22 * a01 + a02 * a21) * det, (a22 * a00 - a02 * a20) * det, (-a21 * a00 + a01 * a20) * det,
    (a12 * a01 - a02 * a11) * det, (-a12 * a00 + a02 * a10) * det, (a11 * a00 - a01 * a10) * det,
  ]);
  return out;
}
