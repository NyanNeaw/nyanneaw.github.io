/**
 * scene.js - the plane herd.
 *
 * PHASE 4. The architecture, stated plainly:
 *
 *   The DOM does the layout and catches the clicks. It paints nothing.
 *   One canvas paints everything. A plane is claimed by `data-id`, reads
 *   its element's rect every frame, and damps toward it.
 *
 * Which means there are no transitions in this file, and there is no
 * transition code anywhere else either. When the route changes, CSS moves
 * an element; the plane notices its rect has moved and follows. Featured to
 * Full is not animated - the same plane is simply somewhere else now, and
 * takes a moment to get there. The Featured/Full change and a project
 * opening are the same mechanism, and neither one is choreographed.
 *
 * CSS keeps every size, every corner radius and every colour. This reads
 * them back out - `getBoundingClientRect` for the box, `border-radius` for
 * the corner - so the stylesheet stays the one place layout is decided,
 * exactly as it was through phases 1 to 3.
 *
 * If WebGL is missing the whole file declines to start and the CSS pipeline
 * from phases 2 to 4 paints instead, unchanged.
 */

import { subscribe, damp } from '../../core/ticker.js';
import { VERT, FRAG, POST_VERT, POST_FRAG } from './shaders.js';

/* how many segments a plane is cut into. The bow is only as smooth as this,
   and 24x14 is where more stops being visible. */
const COLS = 24;
const ROWS = 14;

/* how fast a plane catches up with its element */
const FOLLOW = 9;

/* a plane is settled when every edge is within this many px of its rect */
const REST = 0.4;

/* How far past the window a plane still counts as visible, in screen widths.
   The warp pulls the edges of the screen inward, so a plane just outside it
   can still bend into view; anything past this cannot. */
const CULL = 0.3;

const DPR_CAP = 2;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error('shader: ' + log);
  }
  return shader;
}

function link(gl, vert, frag) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('link: ' + gl.getProgramInfoLog(program));
  }
  return program;
}

/** one subdivided quad, built once and drawn for every plane */
function grid(gl) {
  const verts = [];
  const index = [];
  for (let y = 0; y <= ROWS; y++) {
    for (let x = 0; x <= COLS; x++) {
      verts.push(x / COLS - 0.5, y / ROWS - 0.5);
    }
  }
  const w = COLS + 1;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const a = y * w + x;
      index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return { vao, count: index.length };
}

export function createScene({ warp, onDrawn } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'gl';
  canvas.setAttribute('aria-hidden', 'true');

  const gl =
    canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    }) || null;

  /* no WebGL, no scene. The caller keeps the CSS pipeline. */
  if (!gl) return null;

  let program;
  try {
    program = link(gl, VERT, FRAG);
  } catch (err) {
    console.warn('[gl] ' + err.message);
    return null;
  }

  const geo = grid(gl);

  /* --- the lensing pass -------------------------------------------------
     A second program that runs over the finished scene. It only exists so
     the hole has something to bend: a plane cannot distort what is behind
     it while it is being drawn, so the scene goes to a texture first and
     the hole reads that.

     It goes to a MULTISAMPLED buffer and is resolved down, rather than
     being drawn straight into the texture. The window's own framebuffer is
     multisampled - that is what `antialias: true` above asks for - and an
     ordinary texture is not, so drawing into one would quietly drop the
     antialiasing off every panel edge for as long as the hole is open.
     That is not a small thing: it puts a change of edge quality on screen
     at the exact moment the hole opens, which is a seam in the one
     transition that is supposed not to have any. One renderbuffer and one
     blit keep the two paths pixel-identical where the lens is doing
     nothing, which is the whole of the frame at the start of the move.
     -------------------------------------------------------------------- */

  let post = null;
  const P = {};
  /* single-sampled, holds the resolved picture the hole reads */
  let fbo = null;
  let fboTex = null;
  /* multisampled, what the scene is actually drawn into */
  let msFbo = null;
  let msBuf = null;
  let samples = 0;
  let blank = null;

  try {
    post = link(gl, POST_VERT, POST_FRAG);
    for (const n of [
      'uScene', 'uRes', 'uHole', 'uAmount', 'uMode',
      'uShadow', 'uMass', 'uSpread', 'uPhoton', 'uGlow', 'uLean', 'uPhase',
      'uDist', 'uBack', 'uFocal', 'uSpin', 'uReach', 'uRing', 'uSteps',
    ]) {
      P[n] = gl.getUniformLocation(post, n);
    }
    blank = gl.createVertexArray();
    fbo = gl.createFramebuffer();
    fboTex = gl.createTexture();

    /* Four is where more stops being visible on an edge this soft, and it
       is what the browser gives the window anyway. Zero means the driver
       has no multisampling to offer, and the scene is drawn straight into
       the texture - the hole still works, its edges are simply the ones an
       unantialiased buffer produces. */
    samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
    if (samples > 1) {
      msFbo = gl.createFramebuffer();
      msBuf = gl.createRenderbuffer();
    } else {
      samples = 0;
    }
  } catch (err) {
    console.warn('[gl] lensing unavailable: ' + err.message);
    post = null;
  }

  /* every uniform looked up once, never per frame */
  const U = {};
  for (const name of [
    'uViewport', 'uRect', 'uRadius', 'uDist', 'uSpan', 'uBow', 'uFan', 'uBarrel', 'uZoom', 'uTwist',
    'uCursor', 'uLens', 'uLensSize', 'uFlat', 'uTex', 'uCorner', 'uChroma',
    'uDim', 'uAlpha', 'uTint', 'uHasTex', 'uTexAr', 'uMode', 'uCell', 'uTravel',
  ]) {
    U[name] = gl.getUniformLocation(program, name);
  }

  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  /* --- planes --------------------------------------------------------- */

  const planes = new Map();

  /* The rail repeats the eight pieces three times so it can loop, so three
     planes want the same artwork. They share one upload - keyed by source,
     because that is what actually identifies a texture. */
  const textures = new Map();

  /* and the shape each one arrived in, keyed the same way. The frames are
     all one shape now and the artworks are not, so the fragment stage has
     to know which way the mismatch runs before it can crop rather than
     squeeze. */
  const textureAr = new Map();

  /* Video-backed textures, kept apart because they are not finished when
     they are made - they have to be re-uploaded every frame for as long as
     they are playing. Keyed by source, so the rail's three copies of a
     piece cost one upload per frame between them, not three. */
  const videos = new Map();
  let release = null;
  let running = false;
  let width = 0;
  let height = 0;
  let dpr = 1;

  const view = {
    cursor: [0, 0],
    lens: 0,
    twist: 0,
    chroma: 0,
    flat: 0,
    travel: 0,
    /* centre in uv, radius in uv-height units, and how open it is */
    /* A real Schwarzschild trace: the camera stands `dist` Schwarzschild
       radii off the hole and every pixel's ray is integrated. `dist` is
       therefore the size dial - closer means the shadow subtends more of
       the window - and `steps` is the accuracy dial. */
    hole: {
      x: 0.5, y: 0.5, amount: 0,

      /* 0 = the analytic lens, which is what runs.
         1 = the Schwarzschild tracer below it - correct, verified, and far
             too expensive to put on a page. */
      mode: 0,

      /* Every length is in units where 1.0 is half the window's height, so
         the hole is the same size on any shaped screen.

         shadow  the horizon. The record sits inside it, so this is also the
                 measure the profile column is set to.
         mass    how hard light is bent going past. At 0.03 the gallery
                 visibly wraps the shadow without any panel's straight edge
                 being dragged far enough out of true to read as a fault.
         spread  where the bend has finished. Past the corners of a 16:9
                 window, so the effect has no edge anywhere on screen. */
      shadow: 0.25,
      mass: 0.03,
      spread: 1.15,

      /* the light. photon is the thin ring of grazing rays, glow the broad
         flare it throws out into the gallery, lean how much brighter one
         side of it is - and phase which side, which the pointer drives. */
      photon: 1.15,
      glow: 0.26,
      lean: 0.3,
      phase: 0,

      /* the tracer's dials, unused at mode 0 */
      dist: 5.2, back: 22, focal: 1,
      spin: 2, reach: 0.46, ring: 0.5,
      steps: 500,
    },
  };

  function texture(source, moving = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    /* A still can afford mipmaps once. Rebuilding a mip chain sixty times
       a second cannot be afforded at all, so a moving texture is filtered
       linearly and left at one level. */
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER,
      moving ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    /* NOTHING IS FLIPPED HERE, STILL OR MOVING.

       This used to flip stills and not videos, on the reasoning that a 2D
       canvas hands over top-down rows and a video does not. The video half
       was measured and is right. The still half was not, and it was wrong:
       this project's UVs already put v=0 at the top of the plane, so the
       flip was inverting every still that went through it.

       It went unseen for the whole life of the old artwork because that
       artwork was eight abstract SVGs of horizontal bars, which look very
       nearly the same upside down. The first real screenshot to land on a
       plane showed it immediately — a phone UI is not symmetrical.

       Measured the same way the video was, on the Teto Relay screenshot,
       whose header makes its top band brighter than its bottom:

         source           top 42   bottom 33
         rendered, flip   top 23   bottom 56   <- inverted
         rendered, no flip top 44  bottom 25   <- follows the source */
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (!moving) gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  /** a video has a frame worth uploading */
  const frameReady = (el) => el.readyState >= 2 && el.videoWidth > 0;

  /** is anything still moving of its own accord? */
  function anyPlaying() {
    for (const { el } of videos.values()) {
      if (!el.paused && !el.ended && frameReady(el)) return true;
    }
    return false;
  }

  /** re-upload every playing video, once per frame, before anything draws */
  function pumpVideo() {
    if (!videos.size) return;
    /* see texture(): a video frame is already the right way up */
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    for (const entry of videos.values()) {
      if (!frameReady(entry.el)) continue;
      gl.bindTexture(gl.TEXTURE_2D, entry.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, entry.el);
    }
  }

  /**
   * An SVG has no pixels until something draws it. This gives each one a
   * fixed raster so the texture size does not depend on how large the
   * element happened to be when it first appeared.
   */
  function rasterise(img, wide) {
    const ratio = img.naturalWidth / img.naturalHeight || 1.5;
    const c = document.createElement('canvas');
    c.width = wide;
    c.height = Math.max(1, Math.round(wide / ratio));
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  /**
   * The vertex warp, in JS.
   *
   * The captions stay real text in the DOM - they have to, they are the
   * record - but a caption pinned to a flat rect under a turned panel reads
   * as a bug, because it is one. This runs the same projection the shader
   * runs so the DOM can be moved to wherever the warp actually put its
   * plane. It is the one piece of maths in the project that exists twice,
   * and the two copies have to agree line for line.
   *
   * `rect` is the plane the point belongs to. It matters because a panel is
   * turned as a whole now: the angle comes from the PANEL'S middle, not from
   * the point's own position, and without the rect there is no way to know
   * which panel a caption is sitting under. Left out, the point is treated
   * as its own middle, which is the wrapped mapping.
   */
  function project(cssX, cssY, rect) {
    const nx = (cssX / width) * 2 - 1;
    const ny = 1 - (cssY / height) * 2;

    const midX = rect ? rect[0] + rect[2] / 2 : cssX;
    const mid = (midX / width) * 2 - 1;

    const clamp = (a) => Math.max(-1.45, Math.min(1.45, a));
    const shear = view.twist * ny;
    const aVertex = clamp(nx * warp.span + shear);
    const aPanel = clamp(mid * warp.span + shear);
    const angle = aPanel + (aVertex - aPanel) * warp.bow;

    const slide = (nx - mid) * (1 - warp.bow) * warp.radius * warp.span;

    const focal = warp.dist - warp.radius;
    const depth = Math.max(
      0.0001,
      warp.dist - warp.radius * Math.cos(angle) + slide * Math.sin(angle)
    );

    const edge =
      (warp.radius * Math.sin(warp.span) * focal) /
      Math.max(0.0001, warp.dist - warp.radius * Math.cos(warp.span));

    /* the arc is divided by `fan`, the panel's own width is not - see the
       note in the vertex shader, which this has to match exactly */
    const fan = warp.radius * warp.span + (edge - warp.radius * warp.span) * warp.fan;

    let x =
      ((warp.radius * Math.sin(angle)) / Math.max(0.0001, fan) +
        (slide * Math.cos(angle)) /
          Math.max(0.0001, warp.radius * warp.span)) *
      (focal / depth);
    let y = (ny * focal) / depth;

    x *= warp.zoom;
    y *= warp.zoom;

    const b = 1 + warp.barrel * (x * x + y * y);
    x *= b;
    y *= b;

    const dx = x - view.cursor[0];
    const dy = y - view.cursor[1];
    const fall = Math.exp(-(dx * dx + dy * dy) / Math.max(0.0001, warp.lensSize));
    x += dx * view.lens * fall;
    y += dy * view.lens * fall;

    return [((x + 1) / 2) * width, ((1 - y) / 2) * height];
  }

  return {
    canvas,
    gl,
    project,

    /** a plane claims the element carrying this id */
    claim(id, el, img, mode = 0) {
      let plane = planes.get(id);
      if (!plane) {
        plane = {
          id,
          el,
          tex: null,
          rect: null,
          target: [0, 0, 0, 0],
          current: [0, 0, 0, 0],
          corner: 0,
          mode: 0,
          zoom: 1,
          visible: false,
          seen: false,
          texAr: 0,
          alpha: 0,
          targetAlpha: 1,
          dim: 0,
          settled: false,
        };
        planes.set(id, plane);
      }
      plane.el = el;
      plane.mode = mode;
      /* The ground skips the cylinder entirely, so it needs no scaling to
         compensate for a squeeze it never receives. */
      plane.zoom = 1;

      if (img && !plane.tex) {
        const key = img.getAttribute('src');
        const moving = img.tagName === 'VIDEO';

        const ready = () => {
          try {
            if (!textures.has(key)) {
              const source = moving ? img : rasterise(img, 1024);
              const tex = texture(source, moving);
              textures.set(key, tex);
              textureAr.set(
                key,
                moving
                  ? source.videoWidth / source.videoHeight
                  : source.width / source.height
              );
              if (moving) videos.set(key, { el: img, tex });
            }
            plane.tex = textures.get(key);
            plane.texAr = textureAr.get(key) || 0;
          } catch (err) {
            console.warn('[gl] texture ' + id + ': ' + err.message);
          }
        };

        if (textures.has(key)) {
          plane.tex = textures.get(key);
          plane.texAr = textureAr.get(key) || 0;
        }
        else if (moving) {
          /* a video is never "complete"; it is ready once it has a frame */
          if (frameReady(img)) ready();
          else img.addEventListener('loadeddata', ready, { once: true });
        } else if (img.complete && img.naturalWidth) ready();
        else img.addEventListener('load', ready, { once: true });
      }
      return plane;
    },

    release(id) {
      const plane = planes.get(id);
      if (plane) plane.targetAlpha = 0;
    },

    /**
     * The rail has wrapped. Every element in it has just moved by `dx` in
     * one step, and the point of the wrap is that nobody notices - so the
     * planes move with them, keeping every bit of their damping state
     * including how far behind they currently are.
     *
     * Without this the seam is where the herd catches up: the planes run
     * about ninety pixels behind the DOM at scrolling speed, the pieces
     * arriving from the next copy start with no lag at all, and the whole
     * composition jumps forward by that much. It is the one visible thing
     * left in a loop that is otherwise exact.
     */
    shift(dx) {
      for (const plane of planes.values()) {
        plane.current[0] += dx;
        plane.target[0] += dx;
      }
    },

    get planes() {
      return planes;
    },
    get textures() {
      return textures;
    },
    get videos() {
      return videos;
    },

    set view(next) {
      /* the hole is a nested record, so a partial update must merge into
         it rather than replace it wholesale */
      if (next.hole) {
        Object.assign(view.hole, next.hole);
        next = { ...next };
        delete next.hole;
      }
      Object.assign(view, next);
    },

    get view() {
      return view;
    },

    /* the warp's dials, live. The scene reads this object every frame, so
       changing a number on it is visible on the next one - which is how the
       arc was tuned, against measurements rather than against taste. */
    get warp() {
      return warp;
    },

    get lensingAvailable() {
      return Boolean(post);
    },

    resize() {
      /* A minimised window, a hidden tab or a collapsed pane all report a
         viewport of zero. Sizing the drawing buffer from that gives a
         framebuffer with a zero-size attachment, which is incomplete - so
         every clear and every draw after it fails, and the scene is simply
         gone when the window comes back. Keep the last good size instead. */
      if (innerWidth < 2 || innerHeight < 2) return;

      dpr = Math.min(DPR_CAP, devicePixelRatio || 1);
      width = innerWidth;
      height = innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);

      if (!post) return;

      /* the scene texture follows the drawing buffer exactly, or the
         lensing samples a picture of the wrong size */
      gl.bindTexture(gl.TEXTURE_2D, fboTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0,
        gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D, fboTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);

      /* and the multisampled buffer the scene is drawn into, same size */
      if (samples) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, msBuf);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8,
          canvas.width, canvas.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, msFbo);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
          gl.RENDERBUFFER, msBuf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      }
    },

    /**
     * One pass. Every rect is read first and every draw happens after, so
     * the frame contains exactly one layout read and no interleaving.
     */
    draw() {
      /* Self-healing rather than event-driven. A browser zoom changes the
         viewport and the device pixel ratio together, and if the resize
         event is missed - or arrives before the layout has settled - the
         drawing buffer keeps its old size and the whole scene is rendered
         at the wrong scale, which looks exactly like everything vanishing.
         Four property reads a frame is a cheap way to never be wrong. */
      if (
        innerWidth > 1 &&
        innerHeight > 1 &&
        (!width ||
          width !== innerWidth ||
          height !== innerHeight ||
          dpr !== Math.min(DPR_CAP, devicePixelRatio || 1))
      ) {
        this.resize();
      }

      /* nothing to draw into */
      if (!width || !height) return false;

      /* every playing video hands over its current frame first */
      pumpVideo();

      let moving = false;

      /* read */
      for (const plane of planes.values()) {
        const el = plane.el;
        if (!el || !el.isConnected) {
          plane.targetAlpha = 0;
          continue;
        }
        const r = el.getBoundingClientRect();
        const laidOut = r.width > 0 && r.height > 0;

        /* There is no depth buffer here, so a plane that is not on screen
           is not merely wasted - drawn last it would paint straight over
           the composition. */
        const margin = width * CULL;
        plane.visible =
          laidOut && r.right > -margin && r.left < width + margin;

        plane.targetAlpha = laidOut ? 1 : 0;
        if (laidOut) {
          plane.target[0] = r.left;
          plane.target[1] = r.top;
          plane.target[2] = r.width;
          plane.target[3] = r.height;

          /* A plane whose element has teleported has no history worth
             honouring: damping in from wherever it was would slide it
             across the composition from nowhere.

             But that is a statement about DISTANCE, not about visibility.
             Asking "was it off screen last frame?" catches the wrap, which
             is exactly the case that must NOT be caught: there, every
             element moves a copy width at once and `shift` above has
             already moved the planes with them, so a piece arriving from
             the next copy is precisely where the piece it replaces was -
             including the pixels it is legitimately lagging by. Snapping it
             to its rect there is what put a lurch in the seam.

             A screen away is the honest test. It still catches a real
             teleport - a composition change, a resize - and it cannot fire
             on a plane that is already where it belongs. */
          const stranded =
            Math.abs(plane.current[0] - r.left) > width ||
            Math.abs(plane.current[1] - r.top) > height;
          if (!plane.rect || stranded) {
            plane.current = plane.target.slice();
            plane.alpha = plane.visible ? 1 : 0;
            plane.rect = true;
          }
          /* CSS still owns the corner, so it is read back rather than
             guessed at - the shader rounds to whatever the stylesheet says */
          plane.corner =
            parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;

          plane.seen = plane.visible;
        } else {
          plane.seen = false;
        }
      }

      /* settle */
      const dt = 1 / 60;
      for (const plane of planes.values()) {
        for (let i = 0; i < 4; i++) {
          plane.current[i] = damp(plane.current[i], plane.target[i], FOLLOW, dt);
          if (Math.abs(plane.current[i] - plane.target[i]) > REST) moving = true;
        }
        plane.alpha = damp(plane.alpha, plane.targetAlpha, FOLLOW, dt);
        if (Math.abs(plane.alpha - plane.targetAlpha) > 0.004) moving = true;
      }

      /* Painter's order: furthest from the middle of the window first, so
         the plane the reader is actually looking at ends up on top. With no
         depth test, this ordering IS the occlusion. */
      const order = [...planes.values()]
        .filter((p) => p.visible && p.alpha > 0.004)
        .sort((a, b) => {
          const ca = Math.abs(a.current[0] + a.current[2] / 2 - width / 2);
          const cb = Math.abs(b.current[0] + b.current[2] / 2 - width / 2);
          return cb - ca;
        });

      /* When the hole is open the scene is drawn into a texture first, so
         the lensing pass has a picture to bend. Closed, it goes straight to
         the window and the second pass never runs at all.

         The threshold is where the pass is switched on, so it is also the
         size of the step taken at that moment - whatever the lens is
         displacing at that amount appears all at once. The deflection runs
         at roughly a quarter of a uv-height per unit of amount, which at
         the 0.002 this used to be was a jump of about two thirds of a
         pixel: enough to see on a straight edge, and the one thing this
         transition is not allowed to have is a moment where something
         happens. A fifth of that is a seventh of a pixel, and costs two
         more frames of a pass that is three texture lookups. */
      const lensing = post && view.hole.amount > 0.0004;
      gl.bindFramebuffer(gl.FRAMEBUFFER,
        lensing ? (samples ? msFbo : fbo) : null);

      /* draw */
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindVertexArray(geo.vao);

      gl.uniform2f(U.uViewport, width, height);
      gl.uniform1f(U.uRadius, warp.radius);
      gl.uniform1f(U.uDist, warp.dist);
      gl.uniform1f(U.uSpan, warp.span);
      gl.uniform1f(U.uBow, warp.bow);
      gl.uniform1f(U.uFan, warp.fan);
      gl.uniform1f(U.uBarrel, warp.barrel);

      gl.uniform1f(U.uTwist, view.twist);
      gl.uniform2f(U.uCursor, view.cursor[0], view.cursor[1]);
      gl.uniform1f(U.uLens, view.lens);
      gl.uniform1f(U.uLensSize, warp.lensSize);
      gl.uniform1f(U.uFlat, view.flat);
      gl.uniform1f(U.uChroma, view.chroma);
      gl.uniform1i(U.uTex, 0);

      gl.activeTexture(gl.TEXTURE0);

      for (const plane of order) {
        gl.uniform4f(
          U.uRect,
          plane.current[0], plane.current[1], plane.current[2], plane.current[3]
        );
        gl.uniform1f(U.uCorner, plane.corner);
        gl.uniform1f(U.uDim, plane.dim);
        gl.uniform1f(U.uAlpha, plane.alpha);
        gl.uniform1f(U.uHasTex, plane.tex ? 1 : 0);
        gl.uniform1f(U.uTexAr, plane.texAr || 0);
        gl.uniform1f(U.uMode, plane.mode || 0);
        gl.uniform1f(U.uZoom, warp.zoom * (plane.zoom || 1));
        gl.uniform1f(U.uCell, warp.cell);
        gl.uniform1f(U.uTravel, view.travel);
        gl.uniform3f(U.uTint, plane.mode ? 0.94 : 0.06, plane.mode ? 0.93 : 0.06,
          plane.mode ? 0.89 : 0.07);

        if (plane.tex) gl.bindTexture(gl.TEXTURE_2D, plane.tex);

        gl.drawElements(gl.TRIANGLES, geo.count, gl.UNSIGNED_SHORT, 0);
      }

      gl.bindVertexArray(null);

      if (lensing) {
        /* resolve the multisampled scene down to the texture the hole
           reads. A resolve blit has to be NEAREST and rectangle-for-
           rectangle; anything else is an error, not a rescale. */
        if (samples) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFbo);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
          gl.blitFramebuffer(
            0, 0, canvas.width, canvas.height,
            0, 0, canvas.width, canvas.height,
            gl.COLOR_BUFFER_BIT, gl.NEAREST
          );
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(post);
        gl.bindVertexArray(blank);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, fboTex);
        gl.uniform1i(P.uScene, 0);

        gl.uniform2f(P.uRes, canvas.width, canvas.height);
        gl.uniform2f(P.uHole, view.hole.x, view.hole.y);
        gl.uniform1f(P.uAmount, view.hole.amount);
        gl.uniform1f(P.uMode, view.hole.mode);
        gl.uniform1f(P.uShadow, view.hole.shadow);
        gl.uniform1f(P.uMass, view.hole.mass);
        gl.uniform1f(P.uSpread, view.hole.spread);
        gl.uniform1f(P.uPhoton, view.hole.photon);
        gl.uniform1f(P.uGlow, view.hole.glow);
        gl.uniform1f(P.uLean, view.hole.lean);
        gl.uniform1f(P.uPhase, view.hole.phase);
        gl.uniform1f(P.uDist, view.hole.dist);
        gl.uniform1f(P.uBack, view.hole.back);
        gl.uniform1f(P.uFocal, view.hole.focal);
        gl.uniform1f(P.uSpin, view.hole.spin);
        gl.uniform1f(P.uReach, view.hole.reach);
        gl.uniform1f(P.uRing, view.hole.ring);
        gl.uniform1i(P.uSteps, view.hole.steps);

        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
      }

      if (onDrawn) onDrawn(order, project);
      return moving;
    },

    /** run only while something is actually moving */
    wake() {
      if (release || !running) return;
      release = subscribe(() => {
        const moving = this.draw();
        /* A playing video is not "movement" by any of the tests below - no
           plane is travelling, no lens is open - so without this the loop
           would let go and the video would freeze on screen while the
           element itself carried on playing. */
        if (
          !moving &&
          !anyPlaying() &&
          view.lens < 0.001 &&
          Math.abs(view.twist) < 0.001 &&
          view.hole.amount < 0.0004
        ) {
          release();
          release = null;
        }
      });
    },

    start() {
      running = true;
      this.resize();
    },

    stop() {
      running = false;
      if (release) {
        release();
        release = null;
      }
    },

    get running() {
      return running;
    },
  };
}
