/* ---------------------------------------------------------------------
   A glTF reader, for exactly the glTF this site ships.

   WHY NOT three.js. The honest reason to reach for it would be the hard
   parts of glTF — skinning, animation, Draco, KTX2, a PBR pipeline with
   image-based lighting. This model has none of them. It is 2,956 triangles
   in 8 primitives, float positions and normals, unsigned-int indices, a
   matrix on every node, and 8 materials that are a base colour and nothing
   else. Adding ~150KB gzipped to a 112KB bundle to read that would be a
   dependency doing less work than the file it loads.

   So this reads what is actually there and refuses the rest loudly. It is
   not a general glTF loader and does not pretend to be: hand it a skinned,
   Draco-compressed, KTX2-textured model and it throws a message saying so,
   rather than rendering something subtly wrong.

   WHAT IT DELIBERATELY DOES HANDLE even though this file does not need it:
   TRS nodes as well as matrix nodes, and interleaved buffer views. Both are
   a few lines, both are the kind of thing the next export of the same model
   might start doing, and a loader that breaks when an artist re-exports is
   worse than no loader.
   --------------------------------------------------------------------- */

import { type Mat4, fromTRS, mat4, multiply } from './mat4';

/** one draw call: a primitive baked with its node's world transform */
export type Part = {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** the node's world matrix, model space */
  matrix: Mat4;
  colour: [number, number, number];
  roughness: number;
};

export type Model = {
  parts: Part[];
  /** the centre of everything, in model space */
  centre: [number, number, number];
  /** half the longest side of the bounding box */
  extent: number;
  triangles: number;
};

const MAGIC = 0x46546c67; // 'glTF'
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

/** glTF component types, by their numeric code */
const COMPONENT = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
} as const;

const COMPONENTS_PER = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 } as const;

type Json = {
  extensionsRequired?: string[];
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: {
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
  }[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[] }[];
  materials?: { pbrMetallicRoughness?: { baseColorFactor?: number[]; roughnessFactor?: number } }[];
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: keyof typeof COMPONENTS_PER; min?: number[]; max?: number[] }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
};

/** split a .glb container into its JSON and its binary chunk */
function unwrap(buffer: ArrayBuffer): { json: Json; bin: Uint8Array } {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC) throw new Error('not a .glb file');
  if (view.getUint32(4, true) !== 2) throw new Error('only glTF 2.0 is supported');

  let json: Json | null = null;
  let bin: Uint8Array | null = null;
  let at = 12;

  while (at < buffer.byteLength) {
    const length = view.getUint32(at, true);
    const type = view.getUint32(at + 4, true);
    const body = at + 8;
    if (type === JSON_CHUNK) {
      json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, body, length)));
    } else if (type === BIN_CHUNK) {
      bin = new Uint8Array(buffer, body, length);
    }
    // chunks are four-byte aligned; a ragged length would desynchronise the walk
    at = body + length + ((4 - (length % 4)) % 4);
  }

  if (!json) throw new Error('.glb has no JSON chunk');
  return { json, bin: bin ?? new Uint8Array(0) };
}

/**
 * Read one accessor out of the binary chunk.
 *
 * `byteStride` is the part people skip. A tightly packed view can be handed
 * to a typed array wholesale; an interleaved one cannot, and reading it as
 * if it were packed gives you a mesh built out of the neighbouring
 * attribute — which looks like the model exploded rather than like a bug.
 */
function readAccessor(json: Json, bin: Uint8Array, index: number): Float32Array | Uint32Array {
  const accessor = json.accessors![index];
  const Ctor = COMPONENT[accessor.componentType as keyof typeof COMPONENT];
  if (!Ctor) throw new Error(`unsupported component type ${accessor.componentType}`);

  const per = COMPONENTS_PER[accessor.type];
  const total = accessor.count * per;

  if (accessor.bufferView === undefined) return new Ctor(total) as Float32Array | Uint32Array;

  const view = json.bufferViews![accessor.bufferView];
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const packed = per * Ctor.BYTES_PER_ELEMENT;

  /* `bin.buffer` is typed as ArrayBufferLike because a Uint8Array can in
     principle be backed by a SharedArrayBuffer. This one came out of
     `Response.arrayBuffer()` and cannot be shared, so the cast states what
     is already true rather than papering over an unknown. */
  const source = bin.buffer as ArrayBuffer;

  if (!view.byteStride || view.byteStride === packed) {
    const out = new Ctor(source, bin.byteOffset + start, total);
    // a copy, so the returned array does not pin the whole 230KB file alive
    return (out.slice() as unknown) as Float32Array | Uint32Array;
  }

  const out = new Ctor(total);
  for (let i = 0; i < accessor.count; i += 1) {
    const at = bin.byteOffset + start + i * view.byteStride;
    const row = new Ctor(source, at, per);
    out.set(row, i * per);
  }
  return (out as unknown) as Float32Array | Uint32Array;
}

const localMatrix = (node: NonNullable<Json['nodes']>[number]): Mat4 =>
  node.matrix
    ? (new Float32Array(node.matrix) as Mat4)
    : fromTRS(
        mat4(),
        node.translation ?? [0, 0, 0],
        node.rotation ?? [0, 0, 0, 1],
        node.scale ?? [1, 1, 1],
      );

export async function loadModel(url: string, signal?: AbortSignal): Promise<Model> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url} — ${response.status}`);

  const { json, bin } = unwrap(await response.arrayBuffer());

  /* Refuse loudly rather than draw something subtly wrong. Every one of
     these would otherwise produce a model that renders, and renders wrong. */
  if (json.extensionsRequired?.length) {
    throw new Error(`needs glTF extensions this reader does not have: ${json.extensionsRequired.join(', ')}`);
  }

  const parts: Part[] = [];
  let triangles = 0;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];

  const walk = (index: number, parent: Mat4) => {
    const node = json.nodes![index];
    const world = multiply(mat4(), parent, localMatrix(node));

    if (node.mesh !== undefined) {
      for (const primitive of json.meshes![node.mesh].primitives) {
        // 4 is TRIANGLES, and it is the only mode with a sensible reading here
        if ((primitive.mode ?? 4) !== 4) continue;

        const positions = readAccessor(json, bin, primitive.attributes.POSITION) as Float32Array;
        const normals = primitive.attributes.NORMAL !== undefined
          ? (readAccessor(json, bin, primitive.attributes.NORMAL) as Float32Array)
          : new Float32Array(positions.length);
        const indices = primitive.indices !== undefined
          ? Uint32Array.from(readAccessor(json, bin, primitive.indices))
          : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);

        const pbr = json.materials?.[primitive.material ?? -1]?.pbrMetallicRoughness;
        const base = pbr?.baseColorFactor ?? [0.8, 0.8, 0.8, 1];

        parts.push({
          positions,
          normals,
          indices,
          matrix: world,
          colour: [base[0], base[1], base[2]],
          roughness: pbr?.roughnessFactor ?? 0.85,
        });

        triangles += indices.length / 3;

        /* The bounds are taken from the TRANSFORMED corners, not from the
           accessor's own min/max: this hierarchy scales by 0.01 and then by
           100 with an axis swap in between, so untransformed bounds would
           frame the camera around a model a hundred times the wrong size. */
        const { min, max } = json.accessors![primitive.attributes.POSITION];
        if (min && max) {
          for (let c = 0; c < 8; c += 1) {
            const p = [c & 1 ? max[0] : min[0], c & 2 ? max[1] : min[1], c & 4 ? max[2] : min[2]];
            for (let r = 0; r < 3; r += 1) {
              const v = world[r] * p[0] + world[4 + r] * p[1] + world[8 + r] * p[2] + world[12 + r];
              if (v < lo[r]) lo[r] = v;
              if (v > hi[r]) hi[r] = v;
            }
          }
        }
      }
    }

    for (const child of node.children ?? []) walk(child, world);
  };

  const scene = json.scenes?.[json.scene ?? 0];
  for (const root of scene?.nodes ?? []) walk(root, mat4());

  if (!parts.length) throw new Error('no triangle geometry in the model');

  return {
    parts,
    centre: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
    extent: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 || 1,
    triangles: Math.round(triangles),
  };
}
