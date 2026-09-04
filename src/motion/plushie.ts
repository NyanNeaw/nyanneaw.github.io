/* ---------------------------------------------------------------------
   The plushie — a small WebGL2 stage with one object on it.

   She turns on her own, she leans toward the cursor, you can grab her and
   spin her, and pressing her squashes her the way pressing a plushie does.
   All four are the same damped, self-releasing machinery the rest of the
   site uses; none of them is a separate mode.

   WHAT THE LOOP COSTS WHEN NOBODY IS LOOKING: nothing.

   A spinning object is the one thing on this site that genuinely cannot
   settle, so it is gated on being SEEN instead. The loop runs only while
   she is on screen and the tab is visible, and stops on the frame either
   stops being true. Scrolled past, she is not a paused animation — she is
   not running at all.

   Under reduced motion she does not turn by herself. She is still there,
   still lit, still draggable — a reader who asked for less motion did not
   ask for less content, and turning something with a hand is a motion they
   chose.
   --------------------------------------------------------------------- */

import { subscribe, damp } from './ticker';
import type { Mat4 } from './mat4';
import {
  mat3,
  mat4,
  multiply,
  normalMatrix,
  perspective,
  rotationX,
  rotationY,
  rotationZ,
  scaling,
  translation,
} from './mat4';
import type { Model } from './gltf';

/* --- the vocabulary -------------------------------------------------- */

/** how fast she turns when left alone, radians/second */
const IDLE_SPIN = 0.5;

/** how much a pixel of drag adds to her angular velocity */
const DRAG_GAIN = 0.022;

/** and the ceiling on that, so a violent flick does not strobe her */
const SPIN_MAX = 14;

/** how fast a thrown spin settles back to the idle turn */
const SPIN_LAMBDA = 1.6;

/* and how fast it settles when the reader has asked for less motion.

   A throw is still allowed there — it is a motion they chose, with their
   own hand — but it should come to rest rather than coast for three
   seconds. This is a 0.12s time constant against the usual 0.63s. */
const SPIN_LAMBDA_STILL = 8;

/** how far she tips toward the pointer, radians */
const LEAN_MAX = 0.30;

/** and how quickly — slower than a cursor field, because she has mass */
const LEAN_LAMBDA = 5;

/** a press travels less than this many px before it counts as a press */
const TAP_SLOP = 5;

/** how long a squash takes to ring itself out, in ms */
const SQUASH_MS = 620;

/** how deep the first compression goes */
const SQUASH_DEPTH = 0.26;

/** the camera */
const FOV = (34 * Math.PI) / 180;

/* How much room to leave around her. Measured off her rendered silhouette
   rather than guessed, across a whole revolution rather than at one angle.

   At 1.35 she filled 63% of the stage and the band read as mostly empty. At
   1.18 she filled it well but her tails came within SIX pixels of the edge
   at the widest point of the turn — and a turntable that grazes its own
   frame looks broken on the one frame it does it. This is the value that
   fills the stage with the tails still clear at every angle. */
const FRAMING = 1.26;

/* A few degrees of looking down at her, always.

   Straight-on is an elevation drawing, not a thing on a desk. This is added
   to the cursor lean rather than built into the camera so that both arrive
   in the same matrix and there is only ever one place her tilt comes
   from. */
const TILT = 0.13;

/** device pixel ratio past this buys nothing anyone can see */
const DPR_CAP = 2;

const VERT = `#version 300 es
in vec3 aPos;
in vec3 aNor;
uniform mat4 uProj;
uniform mat4 uModelView;
uniform mat3 uNormal;
out vec3 vN;
out vec3 vV;
void main() {
  vec4 p = uModelView * vec4(aPos, 1.0);
  vN = uNormal * aNor;
  vV = -p.xyz;
  gl_Position = uProj * p;
}`;

/* Fabric, not plastic — and a dark subject on a dark page.

   The whole look rests on WRAPPED diffuse — `dot(N,L) * 0.5 + 0.5` rather
   than `max(dot(N,L), 0)`. A hard terminator is what makes an untextured
   model read as a plastic toy; wrapping it pushes light around the curve
   the way it goes round felt, and nothing on her ever falls to black.

   THREE LIGHTS AND A RIM, and the reason is measurable.

   The first version had one key and a weak fill. Her widest silhouette is
   1.017 units and her narrowest is 0.540 — a ratio of 0.53, which is just a
   chunky plushie seen side-on. But MEASURED OFF THE SCREEN she went from
   343px to 52px, a ratio of 0.15, because turning side-on left most of her
   below the page's own brightness and she read as having gone flat. She had
   not. She had gone dark.

   So: a kicker from behind to catch her when she turns away from the key, a
   higher ambient floor so the near-black materials never sink into the
   ground colour, and a real rim — which is the actual tool for separating a
   dark subject from a dark background, and does most of the work here.

   The check is the ratio: light her properly and the silhouette measured in
   pixels comes back to the 0.53 the geometry says it should be. */
const FRAG = `#version 300 es
precision highp float;
in vec3 vN;
in vec3 vV;
uniform vec3 uColour;
uniform float uRough;
uniform vec3 uRim;
out vec4 frag;

const vec3 KEY  = vec3(-0.499, 0.799, 0.334);
const vec3 FILL = vec3( 0.834, -0.111, 0.540);
const vec3 KICK = vec3( 0.301, 0.361, -0.883);

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(vV);

  float key  = pow(dot(N, KEY) * 0.5 + 0.5, 1.7);
  float fill = (dot(N, FILL) * 0.5 + 0.5) * 0.30;
  float kick = pow(dot(N, KICK) * 0.5 + 0.5, 2.2) * 0.42;
  float sky  = N.y * 0.5 + 0.5;

  vec3 lit = uColour * (key * 1.02 + fill + kick + mix(0.19, 0.32, sky));

  // wide and weak: felt has a sheen, it does not have a highlight
  vec3 H = normalize(KEY + V);
  float spec = pow(max(dot(N, H), 0.0), mix(5.0, 26.0, 1.0 - uRough)) * (1.0 - uRough) * 0.13;

  // and the rim, which is what keeps her edge off the page at every angle
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6);

  frag = vec4(lit + spec + uRim * rim, 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'shader failed to compile');
  }
  return shader;
}

type Drawable = {
  vao: WebGLVertexArrayObject;
  count: number;
  matrix: Mat4;
  colour: [number, number, number];
  roughness: number;
  buffers: WebGLBuffer[];
};

export type Plushie = {
  /** in view, and worth running */
  setActive(value: boolean): void;
  setReduced(value: boolean): void;
  destroy(): void;
  /** for the checks */
  /**
   * Squash her from outside, as a press does from inside.
   *
   * The About section has a knife you can drag onto her, and a knife that
   * lands with no reaction is a knife that missed. Rather than have that
   * code synthesise a pointer event at her — which would also start a drag
   * and spin her — this exposes the one thing it actually wants.
   */
  poke(): void;
  readonly state: { spin: number; velocity: number; leanX: number; leanZ: number; squash: number };
};

export function createPlushie(canvas: HTMLCanvasElement, model: Model): Plushie {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    depth: true,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
  });
  if (!gl) throw new Error('no WebGL2');

  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'program failed to link');
  }

  const loc = {
    proj: gl.getUniformLocation(program, 'uProj'),
    modelView: gl.getUniformLocation(program, 'uModelView'),
    normal: gl.getUniformLocation(program, 'uNormal'),
    colour: gl.getUniformLocation(program, 'uColour'),
    rough: gl.getUniformLocation(program, 'uRough'),
    rim: gl.getUniformLocation(program, 'uRim'),
  };
  const aPos = gl.getAttribLocation(program, 'aPos');
  const aNor = gl.getAttribLocation(program, 'aNor');

  const drawables: Drawable[] = model.parts.map((part) => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);

    const pos = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, pos);
    gl.bufferData(gl.ARRAY_BUFFER, part.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

    const nor = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, nor);
    gl.bufferData(gl.ARRAY_BUFFER, part.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aNor);
    gl.vertexAttribPointer(aNor, 3, gl.FLOAT, false, 0, 0);

    const idx = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, part.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return {
      vao,
      count: part.indices.length,
      matrix: part.matrix,
      colour: part.colour,
      roughness: part.roughness,
      buffers: [pos, nor, idx],
    };
  });

  /* every material in this model is doubleSided, and a plushie's seams are
     the one place that shows */
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);

  /* --- state ---------------------------------------------------------- */

  const state = { spin: 0, velocity: IDLE_SPIN, leanX: 0, leanZ: 0, squash: 1 };
  const target = { velocity: IDLE_SPIN, leanX: 0, leanZ: 0 };

  let active = false;
  let reduced = false;
  let release: (() => void) | null = null;
  let width = 0;
  let height = 0;

  /* Every matrix this loop will ever need, allocated once. See mat4.ts —
     the alternative is nine hundred throwaway arrays a second. */
  const proj = perspective(mat4(), FOV, 1, 0.05, 100);
  const distance = (model.extent / Math.tan(FOV / 2)) * FRAMING;
  const view = translation(mat4(), 0, 0, -distance);
  const centre = translation(mat4(), -model.centre[0], -model.centre[1], -model.centre[2]);
  const scratch = mat4();
  const base = mat4();
  const modelBase = mat4();
  const mv = mat4();
  const nrm = mat3();

  const wake = () => {
    if (!release && active) release = subscribe(frame);
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (w === width && h === height) return;
    width = w;
    height = h;
    canvas.width = w;
    canvas.height = h;
    perspective(proj, FOV, w / h, 0.05, 100);
    draw();
  }

  function draw() {
    if (!width || !height) return;
    gl!.viewport(0, 0, width, height);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.useProgram(program);
    gl!.uniformMatrix4fv(loc.proj, false, proj);
    gl!.uniform3f(loc.rim, 0.34, 0.20, 0.21);

    /* base = tip toward the pointer, then squash, then her own turn, then
       bring her centre to the origin. Built left to right into one matrix,
       which reads as: the spin is innermost so she turns about her own
       axis, and the lean is outermost so the tip stays put in view space
       instead of orbiting around with her. */
    const wide = 1 / Math.sqrt(state.squash);
    rotationZ(base, state.leanZ);
    multiply(base, base, rotationX(scratch, state.leanX + TILT));
    multiply(base, base, scaling(scratch, wide, state.squash, wide));
    multiply(base, base, rotationY(scratch, state.spin));
    multiply(base, base, centre);
    multiply(modelBase, view, base);

    for (const item of drawables) {
      multiply(mv, modelBase, item.matrix);
      gl!.uniformMatrix4fv(loc.modelView, false, mv);
      gl!.uniformMatrix3fv(loc.normal, false, normalMatrix(nrm, mv));
      gl!.uniform3f(loc.colour, item.colour[0], item.colour[1], item.colour[2]);
      gl!.uniform1f(loc.rough, item.roughness);
      gl!.bindVertexArray(item.vao);
      gl!.drawElements(gl!.TRIANGLES, item.count, gl!.UNSIGNED_INT, 0);
    }
    gl!.bindVertexArray(null);
  }

  function frame(dt: number) {
    const settleRate = reduced ? SPIN_LAMBDA_STILL : SPIN_LAMBDA;
    /* The squash lives HERE, in the one loop, rather than in a
       requestAnimationFrame of its own. A second loop is a second clock and
       a second thing to forget to cancel — and this whole file exists to
       have exactly one. */
    if (squashAt !== null) {
      const t = (performance.now() - squashAt) / SQUASH_MS;
      if (t >= 1) {
        state.squash = 1;
        squashAt = null;
      } else {
        // one hard compression, ringing itself out
        state.squash = 1 - SQUASH_DEPTH * Math.exp(-t * 5.5) * Math.cos(t * 22);
      }
    }

    state.velocity = damp(state.velocity, target.velocity, settleRate, dt);
    state.spin += state.velocity * dt;
    state.leanX = damp(state.leanX, target.leanX, LEAN_LAMBDA, dt);
    state.leanZ = damp(state.leanZ, target.leanZ, LEAN_LAMBDA, dt);

    draw();

    /* Under reduced motion there is no idle turn, so there IS something to
       settle to — and once it has settled the loop gives itself up exactly
       like every other field on this site. */
    if (reduced && !dragging && squashAt === null) {
      const still =
        Math.abs(state.velocity) < 0.002 &&
        Math.abs(state.leanX - target.leanX) < 0.0005 &&
        Math.abs(state.leanZ - target.leanZ) < 0.0005;
      if (still && release) {
        release();
        release = null;
      }
    }
  }

  /* --- the hand -------------------------------------------------------- */

  let dragging = false;
  let pointer = -1;
  let lastX = 0;
  let travelled = 0;

  const onDown = (e: PointerEvent) => {
    dragging = true;
    pointer = e.pointerId;
    lastX = e.clientX;
    travelled = 0;
    target.velocity = 0;
    state.velocity = 0;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('is-held');
    wake();
  };

  const onMove = (e: PointerEvent) => {
    if (dragging && e.pointerId === pointer) {
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      travelled += Math.abs(dx);
      /* the turn is written straight onto her position AND into her
         velocity: the first is what makes the drag feel attached to the
         hand, the second is what makes letting go throw her */
      state.spin += dx * DRAG_GAIN * 0.5;
      state.velocity = Math.max(-SPIN_MAX, Math.min(SPIN_MAX, state.velocity + dx * DRAG_GAIN * 8));
      wake();
      return;
    }

    // not dragging: she tips toward wherever the pointer is over her stage
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    target.leanX = Math.max(-1, Math.min(1, ny)) * LEAN_MAX;
    target.leanZ = Math.max(-1, Math.min(1, nx)) * -LEAN_MAX * 0.6;
    wake();
  };

  const settle = () => {
    dragging = false;
    pointer = -1;
    canvas.classList.remove('is-held');
    target.velocity = reduced ? 0 : IDLE_SPIN;
    wake();
  };

  const onUp = (e: PointerEvent) => {
    const wasTap = travelled < TAP_SLOP;
    settle();
    if (wasTap) squash();
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };

  const onLeave = () => {
    if (dragging) return;
    target.leanX = 0;
    target.leanZ = 0;
    wake();
  };

  /**
   * A press squashes her, and she comes back past true before settling.
   *
   * Volume is roughly kept: the horizontal axes take the inverse square
   * root of whatever the vertical one does, which is what stops a squash
   * reading as the model simply getting shorter.
   */
  let squashAt: number | null = null;
  function squash() {
    if (reduced) return;
    squashAt = performance.now();
    wake();
  }

  /**
   * And a keyboard, because she is focusable and a focusable thing that
   * only answers a mouse is a trap rather than a control.
   *
   * The arrows nudge her the way a drag would — into the VELOCITY, not the
   * position, so held keys wind her up and releasing lets her run down to
   * the idle turn exactly like letting go of a drag does. One mechanism,
   * two ways in.
   */
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const push = e.key === 'ArrowLeft' ? -1 : 1;
      state.velocity = Math.max(-SPIN_MAX, Math.min(SPIN_MAX, state.velocity + push * 2.4));
      target.velocity = reduced ? 0 : IDLE_SPIN;
      e.preventDefault();
      wake();
    } else if (e.key === 'Enter' || e.key === ' ') {
      squash();
      e.preventDefault();
    }
  };

  canvas.addEventListener('keydown', onKey);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', settle);
  canvas.addEventListener('pointerleave', onLeave);

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const onVisibility = () => {
    if (document.visibilityState === 'hidden' && release) {
      release();
      release = null;
    } else if (active) {
      wake();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    poke: squash,
    setActive(value: boolean) {
      active = value;
      if (!value && release) {
        release();
        release = null;
      } else if (value) {
        resize();
        wake();
      }
    },
    setReduced(value: boolean) {
      reduced = value;
      target.velocity = value ? 0 : IDLE_SPIN;
      if (value) {
        /* Not just the target — the CURRENT velocity too.

           She is built holding the idle turn, so setting only the target
           left her spinning down over three and a half seconds on a page
           that had asked for no motion at all. A reader with reduced motion
           set should never see her turn by herself, not even briefly. */
        state.velocity = 0;
        state.squash = 1;
        squashAt = null;
      }
      wake();
    },
    destroy() {
      release?.();
      release = null;
      squashAt = null;
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', settle);
      canvas.removeEventListener('pointerleave', onLeave);
      for (const item of drawables) {
        gl.deleteVertexArray(item.vao);
        for (const buffer of item.buffers) gl.deleteBuffer(buffer);
      }
      gl.deleteProgram(program);
      /* a WebGL context is a scarce resource — browsers cap them per page
         and hand back the oldest when you go over, which shows up as some
         other canvas on the site going blank */
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
    state,
  };
}
