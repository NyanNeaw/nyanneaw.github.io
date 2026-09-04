/**
 * shaders.js - the warp.
 *
 * PHASE 4. One program draws every plane. The DOM has already decided where
 * everything belongs; a plane arrives here as a flat rectangle in CSS pixels
 * and this is where it stops being flat.
 *
 * The arc is NOT a 3D scene. There is no camera to move and no transform
 * hierarchy - a horizontal position on the screen is read as an ANGLE around
 * a cylinder, and the cylinder is projected back to the screen. What varies
 * is WHOSE horizontal position gets read:
 *
 *   uBow = 0   the PANEL'S middle. Every vertex of a panel therefore stands
 *              at the same angle, and the panel is a rigid rectangle turned
 *              to face along the arc. Its edges stay dead straight, its far
 *              side projects smaller than its near side, and the whole thing
 *              shrinks as it travels round - a real turn, in perspective.
 *
 *   uBow = 1   the VERTEX'S own position, which is what phase 4 shipped: the
 *              panel is wrapped ONTO the cylinder, so it bows, its middle
 *              nearer than its edges and its top and bottom edges arced.
 *
 * The bow is a dial between the two because it is a legibility decision
 * rather than a geometric one. Wrapped hard, a panel curves through enough
 * of the circle that the artwork on it can no longer be read - which is
 * exactly what it was doing. It is set low now: the composition is an arc of
 * screens, and a screen you cannot read is a decoration.
 *
 * The two mappings agree to first order at the middle of a panel, so the
 * dial changes the SHAPE of a piece without changing how large it is
 * printed - the phase 1 art direction survives either setting.
 *
 * Four warps, applied in this order, all in the vertex stage:
 *
 *   1. twist     the angle is sheared by height, so fast scrolling winds
 *                the rail like a ribbon
 *   2. arc       x becomes an angle; project it
 *   3. barrel    the classic lens bulge, strongest away from the middle
 *   4. lens      a local bulge that follows the cursor
 *
 * The fragment stage only ever samples, rounds and shades - all the
 * geometry has happened by then.
 */

export const VERT = `#version 300 es
precision highp float;

in vec2 aGrid;          // -0.5 .. 0.5, a subdivided quad

uniform vec2  uViewport;   // css pixels
uniform vec4  uRect;       // x, y, w, h in css pixels, top-left origin
uniform float uRadius;     // cylinder radius, in ndc-ish units
uniform float uDist;       // how far the eye sits from the cylinder
uniform float uSpan;       // half-angle across the screen
uniform float uBow;        // 0 = a rigid panel on the arc, 1 = wrapped onto it
uniform float uFan;        // how far the arc is stretched back to the window
uniform float uBarrel;
uniform float uZoom;       // pulls the whole warp back to the designed size
uniform float uTwist;
uniform vec2  uCursor;     // ndc
uniform float uLens;
uniform float uLensSize;
uniform float uFlat;       // 1.0 = no warp at all, for the reduced-motion path
uniform float uMode;       // 0 = a piece, 1 = the ground

out vec2  vUv;
out float vDepth;
out float vEdge;

void main() {
  vUv = aGrid + 0.5;

  /* the plane exactly covers its element's rect */
  vec2 px = uRect.xy + (aGrid + 0.5) * uRect.zw;

  /* css pixels -> ndc, y down becomes y up */
  vec2 ndc = vec2(
    px.x / uViewport.x * 2.0 - 1.0,
    1.0 - px.y / uViewport.y * 2.0
  );

  vec2 flatNdc = ndc;

  /* THE GROUND DOES NOT GO ROUND THE CYLINDER.
     Reading x as an angle is right for a piece. Applied to a floor spanning
     the whole window it curls the left and right edges up toward the reader
     and the ground becomes a bowl. A floor already has all the perspective
     it needs - the fragment stage builds it from 1/vUv.y - so here it stays
     flat in screen space and takes only the cursor lens, which is the one
     part of the warp that has to reach it. */
  if (uMode > 0.5) {
    vec2 g = ndc;
    vec2 gd = g - uCursor;
    float gfall = exp(-dot(gd, gd) / max(0.0001, uLensSize));
    g += gd * uLens * gfall;
    vDepth = 1.0;
    vEdge = abs(ndc.x);
    gl_Position = vec4(mix(g, flatNdc, uFlat), 0.0, 1.0);
    return;
  }

  /* focal is the distance from the eye to the FRONT of the arc, so a vertex
     dead centre projects to exactly where it started - the warp has to be an
     identity in the middle of the screen or the whole layout jumps the
     moment WebGL takes over. */
  float focal = uDist - uRadius;

  /* where the far edge of the arc lands. Used below to normalise the whole
     projection back to the width of the window. */
  float edge = uRadius * sin(uSpan) * focal
             / max(0.0001, uDist - uRadius * cos(uSpan));

  /* 1. twist - the angle leans with height while the rail is moving */
  float shear = uTwist * ndc.y;

  /* the panel's own middle, in ndc. This one number is the whole difference
     between a turned rectangle and a wrapped one. */
  float mid = ((uRect.x + uRect.z * 0.5) / uViewport.x) * 2.0 - 1.0;

  /*    The clamp is not cosmetic. Without it a plane far down the rail keeps
        turning, passes 90 degrees, and its cos goes negative - it has folded
        round behind the eye. Past a full turn cos comes back to 1 and the
        plane lands in the MIDDLE of the screen, on top of the composition.
        Culling handles that in JS; this is the guarantee. */
  float aVertex = clamp(ndc.x * uSpan + shear, -1.45, 1.45);
  float aPanel  = clamp(mid    * uSpan + shear, -1.45, 1.45);
  float angle   = mix(aPanel, aVertex, uBow);

  /* 2. the arc. x is an angle, y rides along it, and the whole thing is
        projected.

        Whatever horizontal offset the ANGLE did not account for is carried
        along the panel's own face instead, as a slide off the point where it
        touches the circle. That slide is what keeps a panel a rectangle:
        every vertex of it lies in one flat plane, tangent to the arc, so its
        edges project as straight lines and its near side is simply larger
        than its far one.

        uRadius * uSpan is the rate at which the wrapped mapping turns ndc
        into world width at the middle of the screen. Using it here is what
        makes the two mappings agree about how WIDE a panel is, so the dial
        only ever changes its shape. */
  float slide = (ndc.x - mid) * (1.0 - uBow) * uRadius * uSpan;

  float depth = max(0.0001, uDist - uRadius * cos(angle) + slide * sin(angle));

  /* THE PANEL'S OWN WIDTH is divided by the rate the wrapped mapping runs
     at, which leaves it exactly the shape CSS printed it - foreshortened by
     how far it has turned, and by nothing else.

     THE ARC is divided by uFan, between that same rate and where the far
     edge of the arc lands:

       uFan = 1  the arc is stretched back out to fill the window. The
                 middle is magnified, the edges compressed - the fisheye.
                 It also spreads panel CENTRES about a third further apart
                 than the layout set them while leaving the panels their own
                 size, so every gap in the composition opens up.

       uFan = 0  no stretch, and what ships. Spacing and size are scaled by
                 exactly the same amount, so the rail arrives on screen with
                 the rhythm the stylesheet printed - eight pixels of air
                 stays eight pixels of air. The arc then covers less of the
                 window on its own, and uZoom carries it back out to the
                 edges. Past the SILHOUETTE it would fold, so uZoom has to
                 carry it past that too - see vEdge below.

     Both terms go through the same depth divide, so a panel is still a
     rectangle seen in perspective: straight edges, near side larger than
     far. */
  float fan = mix(uRadius * uSpan, edge, uFan);

  vec2 proj = vec2(
    (uRadius * sin(angle) / max(0.0001, fan)
      + slide * cos(angle) / max(0.0001, uRadius * uSpan)) * focal / depth,
    ndc.y * focal / depth
  );

  /* and uZoom pulls the whole thing back to the size phase 1 art-directed */
  proj *= uZoom;

  /* 3. barrel. Small on purpose now: with a rigid panel this is the one
        step left that can bend a straight edge, and a straight edge is the
        entire point of the rigid panel. */
  float r2 = dot(proj, proj);
  proj *= 1.0 + uBarrel * r2;

  /* 4. the cursor lens. Everything nearby is drawn toward the pointer,
        which reads as the surface leaning into it - the work does not move
        anywhere, the space it sits in does. */
  vec2 d = proj - uCursor;
  float fall = exp(-dot(d, d) / max(0.0001, uLensSize));
  proj += d * uLens * fall;

  /* depth, for shading. 1 face-on, less as a panel turns away. */
  vDepth = cos(angle);

  /* HOW FAR ROUND THE ARC THIS PANEL HAS GONE, where 1 is the silhouette -
     the angle at which the arc turns away from the eye entirely.

     It matters because the projection does not stop there, it FOLDS: past
     the silhouette a panel comes back inward, mirrored, and lands on top of
     the composition. It is a one-pixel sliver by the time it gets there, so
     the fragment stage simply retires it rather than drawing something the
     reader would have to interpret. */
  vEdge = abs(angle) / max(0.0001, acos(clamp(uRadius / uDist, -1.0, 1.0)));

  vec2 finalNdc = mix(proj, flatNdc, uFlat);
  gl_Position = vec4(finalNdc, 0.0, 1.0);
}
`;

export const FRAG = `#version 300 es
precision highp float;

in vec2  vUv;
in float vDepth;
in float vEdge;

uniform sampler2D uTex;
uniform vec4  uRect;
uniform float uCorner;    // css px
uniform float uChroma;
uniform float uDim;
uniform float uAlpha;
uniform vec3  uTint;      // the element's own background, for the plate
uniform float uHasTex;
uniform float uTexAr;     // the artwork's own shape; 0 if it is not known

/* the ground */
uniform float uMode;      // 0 = a piece, 1 = the ground
uniform float uCell;      // grid spacing, in world units
uniform float uTravel;    // how far the ground has slid under the rail

out vec4 frag;

/* rounded rectangle, in the plane's own pixel space, so a radius set in CSS
   lands as the same radius here */
float roundedMask(vec2 uv, vec2 size, float r) {
  vec2 p = (uv - 0.5) * size;
  vec2 q = abs(p) - (size * 0.5 - r);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  return 1.0 - smoothstep(-1.0, 1.0, d);
}

/**
 * One grid line, antialiased by how fast the coordinate is changing across
 * this pixel. Near the horizon a cell is a fraction of a pixel wide, and
 * without this the lines alias into noise long before they fade out.
 */
float gridLine(float v, float cell) {
  float g = fwidth(v);
  float d = abs(fract(v / cell - 0.5) - 0.5) * cell;
  float line = 1.0 - smoothstep(0.0, max(g * 0.8, 1e-5), d);

  /* Once a cell is narrower than the pixel sampling it, the line is
     everywhere and the grid turns into solid haze - which is exactly what
     happens approaching the horizon, where hundreds of cells fall into a
     few pixels. Retiring the line as it reaches that limit is what leaves
     ground receding into distance instead of a grey band. */
  return line * (1.0 - smoothstep(cell * 0.12, cell * 0.55, g));
}

void main() {
  /* ---- the ground -------------------------------------------------------
     Drawn here rather than in CSS, and that is the whole point: a plane in
     the scene goes through the same vertex warp as the pieces, so the
     cursor lens bends the floor exactly as it bends the work standing on
     it. A CSS plane could never do that - it is not in the scene to bend.

     The perspective is one divide. vUv.y is 0 at the horizon and 1 at the
     reader's feet, so 1/vUv.y IS distance, and a grid in that space
     converges on its own. */
  if (uMode > 0.5) {
    float t = max(0.004, vUv.y);
    float depth = 1.0 / t;

    float wx = (vUv.x - 0.5) * depth * 2.4 + uTravel;
    float wz = depth * 0.62;

    float line = max(gridLine(wx, uCell), gridLine(wz, uCell));

    /* Out of nothing at the horizon, and only just softened at the very
       bottom of the window. Retiring the near ground at 0.72 took the most
       legible part of the grid with it - the metre or two right in front of
       the reader, which is the part that says this is a floor at all. */
    float fade = smoothstep(0.0, 0.30, t) * (1.0 - smoothstep(0.96, 1.0, t));

    /* and held well back - the ground is the room the work stands in, not
       a drawing in its own right */
    frag = vec4(uTint, line * fade * uAlpha * 0.5);
    return;
  }

  /* COVER, NOT STRETCH.

     Every piece is printed at the same size, and the artworks are not the
     same shape, so something has to give: either the picture is squeezed
     into the frame or the frame crops it. A portfolio may crop its own
     work; it may not distort it - which is the whole argument the arc was
     rebuilt on, and it does not stop being true because the frame is what
     disagrees this time rather than the warp.

     Whichever way round the mismatch runs, the OVER-long axis is the one
     that loses: sample a narrower slice of it, centred, and the other axis
     is used whole. It is what object-fit: cover does, done where the
     sampling happens - and the CSS fallback, which has no shader, reaches
     the same picture through the real property. */
  vec2 uv = vUv;
  if (uHasTex > 0.5 && uTexAr > 0.0) {
    float boxAr = uRect.z / max(0.0001, uRect.w);
    vec2 keep = uTexAr > boxAr
      ? vec2(boxAr / uTexAr, 1.0)   // wider than the frame: lose the sides
      : vec2(1.0, uTexAr / boxAr);  // taller: lose the top and the bottom
    uv = (vUv - 0.5) * keep + 0.5;
  }

  /* lateral chromatic aberration: the channels separate radially, more the
     further from the middle of the plane, which is what a real lens does */
  vec2 c = uv - 0.5;
  vec3 col;
  if (uHasTex > 0.5) {
    col.r = texture(uTex, uv + c * uChroma).r;
    col.g = texture(uTex, uv).g;
    col.b = texture(uTex, uv - c * uChroma).b;
  } else {
    col = uTint;
  }

  /* Aerial perspective - a plane turned away sits back into the ground.
     Kept gentle: three of the eight artworks are already near-black on a
     near-black ground (mean luma about 27), so the recession has very
     little room before they stop being visible at all. That is a fact
     about the placeholder artwork, not about this shader. */
  float lit = mix(0.5, 1.0, clamp(vDepth, 0.0, 1.0));
  col *= lit * (1.0 - uDim);

  float mask = roundedMask(vUv, uRect.zw, uCorner);

  /* and gone before it can fold back over the composition - see vEdge */
  float turned = 1.0 - smoothstep(0.86, 0.99, vEdge);

  frag = vec4(col, mask * uAlpha * turned);
}
`;

/**
 * The hole.
 *
 * PHASE 4. Everything else in this file deforms a plane. This deforms the
 * PICTURE - it runs over the scene once it is already drawn, which is the
 * only way to bend something that is behind something else.
 *
 * The physics is one line, and it is the only line that matters: a ray
 * passing a mass is deflected by an angle proportional to 1/r. That single
 * falloff is what produces every recognisable feature - the gallery wrapping
 * around the shadow, the ring where rays graze the horizon, and the way the
 * distortion trails off into ordinary space instead of stopping at an edge.
 *
 * There is a real geodesic integrator further down, kept and still verified
 * against b_crit by tools/verify-geodesic.js. It is not what runs: five
 * hundred integration steps per pixel is a slideshow, and the analytic
 * falloff lands the same image for the price of four texture lookups.
 */

export const POST_VERT = `#version 300 es
precision highp float;
out vec2 vUv;

void main() {
  /* one triangle covering the window, built from the vertex index - no
     buffer, no attributes, nothing to upload */
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const POST_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uScene;
uniform vec2  uRes;
uniform vec2  uHole;      // centre, in uv
uniform float uAmount;    // 0..1, how open it is

/* the lens. Every length here is in uv-height units: 1.0 is half the
   window's height, so the hole is the same size on any shaped screen. */
uniform float uShadow;    // the horizon's radius when fully open
uniform float uMass;      // how hard light is bent as it passes
uniform float uSpread;    // how far out the bend is still felt
uniform float uPhoton;    // the thin ring of grazing light
uniform float uGlow;      // and the broad light it throws outward
uniform float uLean;      // how much brighter one side of the ring is
uniform float uPhase;     // and which side

/* the geodesic tracer, kept for uMode = 1 */
uniform float uDist;
uniform float uBack;
uniform float uFocal;
uniform float uSpin;
uniform float uReach;
uniform float uRing;
uniform int   uSteps;
uniform float uMode;      // 0 = the analytic lens, 1 = the traced one

out vec4 frag;

/* the scene came out of a blend, so its colour is premultiplied; the canvas
   multiplies by alpha again on the way to the window */
vec4 unpremultiply(vec4 c) {
  return vec4(c.a > 0.0015 ? c.rgb / c.a : vec3(0.0), c.a);
}

/* Held half a texel inside the picture, which is exactly the point where
   a linear sample stops mixing in whatever is past the edge - no further.
   The flat 0.0015 this used to be was two texel columns on a 1440 window,
   so the outermost two pixels of the frame were reading a sample from two
   pixels in. Nothing bends out there, so it showed up as a band down each
   side of the window that changed the instant the hole opened. */
vec4 sceneAt(vec2 uv) {
  vec2 half_ = 0.5 / uRes;
  return unpremultiply(texture(uScene, clamp(uv, half_, 1.0 - half_)));
}

/* ---------------------------------------------------------------------
   THE LENS

   Run backwards, because that is the direction a shader works in: to find
   what the reader sees at this pixel, look up where that light started.
   Pulling the sample TOWARD the hole is what wraps the gallery around it.

   Two decisions make it seamless, and neither is cosmetic:

   1. 1/r is singular at the middle, and a lookup there would fold the
      picture inside out. r / (r^2 + core^2) is the same 1/r everywhere it
      matters and goes smoothly to zero at the centre, so there is no seam
      anywhere in the frame - which is the whole reason for bending the
      picture rather than compositing a drawing of a hole over it.

   2. It is not cross-faded in. uAmount scales the HORIZON, the MASS and the
      LIGHT together, so at zero this function returns the gallery pixel for
      pixel and there is nothing left to blend. The hole grows out of the
      picture instead of being laid over it, which is the difference between
      an effect that opens and an effect that merely appears.
   --------------------------------------------------------------------- */
vec4 lens(vec2 p, float r, vec2 dir, float aspect, float open) {
  float rs   = uShadow * open;
  float mass = uMass * open;

  /* Softened at the middle, and retired at the far end so the lens has no
     outer edge to notice. Squaring the falloff keeps its slope continuous
     where it lets go, which is what stops a faint ring showing up out there
     in the empty part of the window. */
  float core = max(rs * 0.6, 0.02);
  float fade = 1.0 - smoothstep(uSpread * 0.3, uSpread, r);
  float bend = mass * r / (r * r + core * core) * fade * fade;

  /* dir is measured in height units, so the horizontal has to come back
     through the aspect ratio or the bend is an ellipse */
  vec2 walk = vec2(dir.x / aspect, dir.y);

  /* ONE TAP, ALL THREE CHANNELS.

     There was a channel separation here, on the argument that a clean grey
     bend reads as a smudge and a hint of colour reads as depth. It had to
     go. Gravity does not disperse light in the first place - it is a lens,
     not a prism - and the ground underneath the hole is a grid of one-pixel
     lines, which is the worst possible subject for it: a separation small
     enough to be tasteful on a photograph is still a whole line's width on
     a hairline, so the floor came out speckled in red and blue wherever the
     bend crossed it. A defect that only appears over the finest detail in
     the composition is not a texture, it is a bug. */
  vec4 col = sceneAt(vUv - walk * bend);

  /* THE HORIZON. Antialiased against how fast r changes across this pixel
     rather than against a fixed number, so the edge stays exactly one pixel
     soft at any resolution and on any screen. */
  float px = fwidth(r) * 1.4 + 1e-5;
  float shade = 1.0 - smoothstep(rs - px, rs + px, r);

  /* THE PHOTON RING. Light that grazes the horizon orbits it and comes back
     out, so it piles up into a thin bright circle just outside the shadow.
     It is the one hard-edged thing in the frame, and it is what makes the
     image read as a black hole rather than as a dark circle. */
  float ringR  = rs * 1.035;
  float w      = max(rs * 0.018, px * 1.2);
  float photon = exp(-pow((r - ringR) / w, 2.0));

  /* and the broad light it throws outward - two falloffs, a tight one for
     the flare against the ring and a long one that reaches out into the
     gallery, which is what stops the ring sitting on top of the picture
     like a decal */
  float past = max(0.0, r - ringR);
  float glow = exp(-past / max(0.0001, rs * 0.26))
             + exp(-past / max(0.0001, rs * 1.30)) * 0.34;

  /* One side is brighter than the other. On a real one that is material
     coming toward the camera; here it follows the pointer, which is what
     everything else on the site does. */
  float ang  = atan(p.y, p.x);
  float lean = 1.0 - uLean + uLean * (0.5 + 0.5 * cos(ang - uPhase));

  vec3 hot  = vec3(1.0, 0.95, 0.87);
  vec3 warm = vec3(1.0, 0.62, 0.26);

  vec3 light = (hot * photon * uPhoton + warm * glow * uGlow) * lean * open;

  /* nothing of the gallery survives inside the horizon */
  float baseA = col.a * (1.0 - shade);

  /* Composited in premultiplied space, because that is the only space where
     adding light to a transparent ground means what it says, then handed
     back the way the rest of the pipeline expects it. */
  vec3  pre = col.rgb * baseA + light;
  float a   = clamp(baseA + max(light.r, max(light.g, light.b)), 0.0, 1.0);

  /* the horizon is opaque: it covers the gallery, it does not tint it */
  pre = mix(pre, vec3(0.004, 0.004, 0.006), shade);
  a   = max(a, shade);

  return vec4(a > 0.0015 ? pre / a : vec3(0.0), a);
}

/* ---------------------------------------------------------------------
   THE TRACER - real Schwarzschild geodesics, kept for uMode = 1.
   Verified against b_crit and the photon sphere in tools/verify-geodesic.js.
   --------------------------------------------------------------------- */
vec4 blackHole(vec2 nd, float aspect, vec4 plain) {
  vec3 pos = vec3(0.0, 0.0, uDist);
  vec3 vel = normalize(vec3(nd.x, nd.y, -uFocal));

  vec3 L = cross(pos, vel);
  float h2 = dot(L, L);
  bool captured = false;

  for (int i = 0; i < uSteps; i++) {
    float r2 = dot(pos, pos);
    float rr = sqrt(r2);
    if (rr < 1.0) { captured = true; break; }
    if (pos.z < -uBack) break;
    if (rr > uDist + uBack + 6.0 && dot(pos, vel) > 0.0) break;

    float dt = clamp(rr * 0.03, 0.0025, 0.8);
    vel += (-1.5 * h2 * pos / (r2 * r2 * rr)) * dt;

    float drag = uSpin / (r2 * rr);
    float ca = cos(drag * dt);
    float sa = sin(drag * dt);
    vel.xy = vec2(ca * vel.x - sa * vel.y, sa * vel.x + ca * vel.y);

    pos += vel * dt;
  }

  float b = sqrt(h2);
  float photon = exp(-pow((b - 2.598) / 0.16, 2.0));

  vec4 bent;
  if (captured || vel.z >= 0.0) {
    bent = vec4(0.0, 0.0, 0.0, 1.0);
  } else {
    float t = max((-uBack - pos.z) / vel.z, 0.0);
    vec3 hit = pos + vel * t;
    float scale = (uDist + uBack) / uFocal;
    vec2 uv = uHole + vec2(hit.x / (aspect * scale), hit.y / scale) * 0.5;
    bent = (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)
      ? vec4(0.0) : sceneAt(uv);
  }

  bent.rgb += vec3(0.78, 0.76, 0.72) * photon * uRing;
  bent.a = max(bent.a, photon * uRing);

  float reach = 1.0 - smoothstep(uReach, uReach * 1.75, length(nd));
  return mix(plain, bent, reach);
}

void main() {
  float aspect = uRes.x / uRes.y;

  vec2 p = (vUv - uHole) * vec2(aspect, 1.0);
  float r = length(p);
  vec2 dir = r > 1e-5 ? p / r : vec2(1.0, 0.0);

  if (uMode > 0.5) {
    vec4 plain = sceneAt(vUv);
    vec4 traced = blackHole((vUv - uHole) * 2.0 * vec2(aspect, 1.0), aspect, plain);
    frag = mix(plain, traced, uAmount);
    return;
  }

  /* No cross-fade: uAmount is handed to the physics instead, and at zero
     the lens is an identity. */
  frag = lens(p, r, dir, aspect, uAmount);
}
`;
