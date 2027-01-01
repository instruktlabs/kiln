/**
 * What changes across one triangle in the CPU views: vertex colours, and the cut-out of an
 * alpha-masked base-colour texture. Everything else about a surface is one flat colour there;
 * texture colours are not sampled.
 *
 * Duck-typed like the rest of the rasterizer, because scenes come from other module realms.
 */
import { decodePngAlpha } from './png';

export interface VertexValues {
  array: ArrayLike<number>;
  itemSize: number;
  count: number;
  getX?(index: number): number;
  getY?(index: number): number;
  getZ?(index: number): number;
  getW?(index: number): number;
}

interface MaskTexture {
  userData?: { encoded?: { mime?: string; bytes?: Uint8Array } };
  image?: { data?: ArrayLike<number>; width?: number; height?: number } | null;
  channel?: number;
  wrapS?: number;
  wrapT?: number;
  magFilter?: number;
  flipY?: boolean;
  matrix?: { elements: ArrayLike<number> };
  matrixAutoUpdate?: boolean;
  updateMatrix?(): void;
}

export interface DetailedMaterial {
  vertexColors?: boolean;
  /** Blended, in glTF terms: what lies behind shows through. */
  transparent?: boolean;
  /** Above zero on a masked surface, which shows only where alpha reaches it. */
  alphaTest?: number;
  map?: MaskTexture | null;
}

interface MaskPixels {
  alpha: Uint8Array;
  width: number;
  height: number;
}

interface AlphaMask extends MaskPixels {
  texture: MaskTexture;
  uv: VertexValues;
}

/** How one mesh looks with one of its materials, when that is more than a flat colour. */
export interface SurfaceDetail {
  /** Linear RGB or RGBA factors per vertex. */
  color: VertexValues | null;
  /** Whether vertex alpha counts: on a masked or blended surface, never on an opaque one. */
  vertexAlpha: boolean;
  /** Whether vertex alpha lets what lies behind show through, so the surface is drawn after it. */
  blended: boolean;
  cutoff: number;
  mask: AlphaMask | null;
}

/** Masks by their image bytes, so every shot of a loaded scene decodes each one once. */
const decodedMasks = new WeakMap<object, MaskPixels | null>();

/** The alpha of a texture, or null when it has none or is an image the CPU views cannot read. */
function readMask(texture: MaskTexture): MaskPixels | null {
  const { data, width, height } = texture.image ?? {};
  if (data && width && height) {
    // Only 8-bit RGBA pixels: what a program paints, and what the exporter writes.
    if (data.length !== width * height * 4) return null;
    if ((data as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT !== 1) return null;
    const alpha = new Uint8Array(width * height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]!;
    return { alpha, width, height };
  }
  const { mime, bytes } = texture.userData?.encoded ?? {};
  if (mime !== 'image/png' || !bytes) return null;
  const known = decodedMasks.get(bytes);
  if (known !== undefined) return known;
  let pixels: MaskPixels | null = null;
  try {
    const { alpha, width: columns, height: rows } = decodePngAlpha(bytes);
    if (alpha) pixels = { alpha, width: columns, height: rows };
  } catch {
    // The surface stays whole. The GLB loaders already name its texture as not sampled.
  }
  decodedMasks.set(bytes, pixels);
  return pixels;
}

function alphaMask(
  geometry: { getAttribute(name: string): VertexValues | undefined },
  texture: MaskTexture,
): AlphaMask | null {
  const uv = geometry.getAttribute(texture.channel ? `uv${texture.channel}` : 'uv');
  const pixels = uv ? readMask(texture) : null;
  if (!uv || !pixels) return null;
  // three.js composes the matrix from offset, repeat and rotation when it draws.
  if (texture.matrixAutoUpdate) texture.updateMatrix?.();
  return { ...pixels, texture, uv };
}

/** The detail of a mesh drawn with a material, or null when it is one flat colour. */
export function surfaceDetail(
  geometry: { getAttribute(name: string): VertexValues | undefined },
  material: DetailedMaterial,
): SurfaceDetail | null {
  const painted = material.vertexColors === true ? geometry.getAttribute('color') : undefined;
  const color = painted && painted.itemSize >= 3 ? painted : null;
  const cutoff = Math.max(0, material.alphaTest ?? 0);
  const mask = cutoff > 0 && material.map ? alphaMask(geometry, material.map) : null;
  if (!color && !mask) return null;
  const vertexAlpha = color?.itemSize === 4 && (cutoff > 0 || material.transparent === true);
  return { color, vertexAlpha, blended: vertexAlpha && cutoff === 0, cutoff, mask };
}

/** Component 0 to 3 of a vertex. The reader of an integer attribute gives its decoded value. */
function component(values: VertexValues, vertex: number, index: number): number {
  const stored = () => values.array[vertex * values.itemSize + index]!;
  if (index === 0) return values.getX ? values.getX(vertex) : stored();
  if (index === 1) return values.getY ? values.getY(vertex) : stored();
  if (index === 2) return values.getZ ? values.getZ(vertex) : stored();
  return values.getW ? values.getW(vertex) : stored();
}

// three.js constants, kept numeric as in `face-policy.ts`.
const REPEAT_WRAPPING = 1000;
const MIRRORED_REPEAT_WRAPPING = 1002;
const NEAREST_FILTER = 1003;

/** The texel that a whole-number position means under a wrapping mode. */
function wrapped(at: number, size: number, wrapping: number | undefined): number {
  if (wrapping === REPEAT_WRAPPING) return ((at % size) + size) % size;
  if (wrapping === MIRRORED_REPEAT_WRAPPING) {
    const period = size * 2;
    const place = ((at % period) + period) % period;
    return place < size ? place : period - 1 - place;
  }
  return Math.min(Math.max(at, 0), size - 1);
}

function texelAlpha(mask: AlphaMask, x: number, y: number): number {
  const { alpha, width, height, texture } = mask;
  return alpha[wrapped(y, height, texture.wrapT) * width + wrapped(x, width, texture.wrapS)]! / 255;
}

/** The mask at a texture coordinate, filtered as its sampler magnifies it. */
function sampleMask(mask: AlphaMask, u: number, v: number): number {
  const { width, height, texture } = mask;
  const m = texture.matrix?.elements;
  const s = m ? m[0]! * u + m[3]! * v + m[6]! : u;
  const down = m ? m[1]! * u + m[4]! * v + m[7]! : v;
  const t = texture.flipY ? 1 - down : down;
  if (texture.magFilter === NEAREST_FILTER)
    return texelAlpha(mask, Math.floor(s * width), Math.floor(t * height));
  const x = s * width - 0.5;
  const y = t * height - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const upper = texelAlpha(mask, x0, y0) * (1 - fx) + texelAlpha(mask, x0 + 1, y0) * fx;
  const lower = texelAlpha(mask, x0, y0 + 1) * (1 - fx) + texelAlpha(mask, x0 + 1, y0 + 1) * fx;
  return upper * (1 - fy) + lower * fy;
}

/** Numbers kept per corner: linear red, green and blue, alpha, and the mask coordinate. */
const CORNER = 6;

/**
 * Reads one triangle at a time: `start` it, then ask `at` for each pixel. One instance serves a
 * whole raster, so a pixel allocates nothing.
 */
export class SurfaceSampler {
  red = 1;
  green = 1;
  blue = 1;
  /** How much of a blended surface covers this point; 1 on every other surface. */
  alpha = 1;
  private detail: SurfaceDetail | null = null;
  private readonly corners = new Float64Array(3 * CORNER);

  /** `a`, `b` and `c` are the triangle's vertex indices. */
  start(detail: SurfaceDetail, a: number, b: number, c: number): void {
    this.detail = detail;
    this.readCorner(0, a);
    this.readCorner(1, b);
    this.readCorner(2, c);
  }

  private readCorner(slot: number, vertex: number): void {
    const { color, mask, vertexAlpha } = this.detail!;
    const o = slot * CORNER;
    for (let i = 0; i < 3; i++) this.corners[o + i] = color ? component(color, vertex, i) : 1;
    this.corners[o + 3] = color && vertexAlpha ? component(color, vertex, 3) : 1;
    this.corners[o + 4] = mask ? component(mask.uv, vertex, 0) : 0;
    this.corners[o + 5] = mask ? component(mask.uv, vertex, 1) : 0;
  }

  private mixed(i: number, wa: number, wb: number, wc: number): number {
    const q = this.corners;
    return wa * q[i]! + wb * q[CORNER + i]! + wc * q[2 * CORNER + i]!;
  }

  /** Read the point at these corner weights; false where nothing of the surface shows. */
  at(wa: number, wb: number, wc: number): boolean {
    const { mask, cutoff, vertexAlpha } = this.detail!;
    this.red = this.mixed(0, wa, wb, wc);
    this.green = this.mixed(1, wa, wb, wc);
    this.blue = this.mixed(2, wa, wb, wc);
    let alpha = vertexAlpha ? this.mixed(3, wa, wb, wc) : 1;
    if (mask) alpha *= sampleMask(mask, this.mixed(4, wa, wb, wc), this.mixed(5, wa, wb, wc));
    this.alpha = cutoff > 0 ? 1 : Math.min(alpha, 1);
    return cutoff > 0 ? alpha >= cutoff : alpha > 0;
  }
}
