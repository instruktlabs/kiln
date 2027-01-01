import { MeshoptDecoder } from 'meshoptimizer';
import { InstancedMesh, LoadingManager, Matrix4, Mesh, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { density, type PaintCost } from './density.js';

// Header only. Avoid decoding every texture to RGBA in the measuring process.
function dimensions(bytes: ArrayBuffer) {
  const v = new DataView(bytes);
  if (v.getUint32(0) === 0x89504e47) return [v.getUint32(16), v.getUint32(20)];
  if (v.getUint16(0) === 0xffd8) {
    for (let i = 2; i + 8 <= v.byteLength && v.getUint8(i) === 255; ) {
      const marker = v.getUint8(i + 1);
      if (marker >= 192 && marker <= 207 && ![196, 200, 204].includes(marker))
        return [v.getUint16(i + 7), v.getUint16(i + 5)];
      if (marker === 218 || marker === 217) break;
      i += v.getUint16(i + 2) + 2;
    }
  }
  if (v.getUint32(8) === 0x57454250) {
    switch (v.getUint32(12)) {
      case 0x56503858:
        return [1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(27, true) & 0xffffff)];
      case 0x5650384c:
        return [1 + (v.getUint32(21, true) & 16383), 1 + ((v.getUint32(21, true) >>> 14) & 16383)];
      case 0x56503820:
        return [v.getUint16(26, true) & 16383, v.getUint16(28, true) & 16383];
    }
  }
  throw Error('Expected PNG, JPEG or WebP for this texture estimate.');
}
function memory([w, h]: number[], mips: boolean) {
  if (!(w && h)) throw Error('An image has no pixels.');
  let bytes = 0;
  for (;;) {
    bytes += w * h * 4;
    if (!mips || (w === 1 && h === 1)) return bytes;
    w = Math.max(1, Math.floor(w / 2));
    h = Math.max(1, Math.floor(h / 2));
  }
}
export async function weigh(bytes: Uint8Array, sibling?: (uri: string) => ArrayBuffer) {
  if (bytes.length < 20 || new DataView(bytes.buffer, bytes.byteOffset).getUint32(0) !== 0x676c5446)
    throw Error('Expected a binary glTF file.');
  const manager = new LoadingManager().setURLModifier(() => {
    throw Error('Weigh a self-contained GLB with embedded buffers and textures.');
  });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const external = new Map<string, number>();
  const allocations = new Map<string, number>();
  loader.register((parser) => ({
    name: 'kiln-header-only',
    async loadTexture(index) {
      const texture = parser.json.textures[index];
      const id = texture.extensions?.EXT_texture_webp?.source ?? texture.source;
      const image = parser.json.images[id];
      let data: ArrayBuffer;
      if (image?.bufferView !== undefined)
        data = await parser.getDependency('bufferView', image.bufferView);
      else {
        if (
          !sibling ||
          typeof image?.uri !== 'string' ||
          !/^[a-z0-9_-][a-z0-9_ .-]*\.(png|webp|jpe?g)$/i.test(image.uri)
        )
          throw Error('Expected a PNG, JPEG or WebP beside the GLB.');
        data = sibling(image.uri);
        external.set(image.uri, data.byteLength);
      }
      const size = dimensions(data);
      const filter = parser.json.samplers?.[texture.sampler]?.minFilter;
      allocations.set(
        (image.uri ?? id) + '/' + texture.sampler,
        memory(size, filter !== 9728 && filter !== 9729),
      );
      const tex = new Texture();
      tex.userData.extent = size;
      return tex;
    },
  }));
  const { scene, parser } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  const use = parser.json.asset?.extras?.use;
  const close = use?.close ?? 1.5;
  if (!Number.isFinite(close) || close <= 0) throw Error('Expected a positive viewing distance.');
  const pixel = (2 * close * Math.tan(Math.PI / 6)) / 1440;
  scene.updateMatrixWorld(true);
  const parts: { name: string; triangles: number; small: number; copies: number; paint?: PaintCost }[] =
    [];
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    matrix = new Matrix4();
  let triangles = 0,
    draws = 0;
  scene.traverseVisible((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const g = mesh.geometry,
      index = g.index,
      n = index?.count ?? g.attributes.position.count;
    if (!n || n % 3) throw Error('Expected complete triangles.');
    const copies = mesh instanceof InstancedMesh ? mesh.count : 1;
    const extent = mesh.material.map?.userData.extent;
    const measure =
      g.attributes.uv && extent ? density(g.attributes.uv, extent[0], extent[1]) : undefined;
    const part: (typeof parts)[number] = {
      name: mesh.name || 'piece ' + (parts.length + 1),
      triangles: (copies * n) / 3,
      small: 0,
      copies,
    };
    draws += Array.isArray(mesh.material) ? g.groups.length : 1;
    triangles += part.triangles;
    for (let copy = 0; copy < copies; copy++) {
      if (mesh instanceof InstancedMesh) {
        mesh.getMatrixAt(copy, matrix);
        matrix.premultiply(mesh.matrixWorld);
      } else matrix.copy(mesh.matrixWorld);
      const point = (k: number, v: Vector3) =>
        mesh.getVertexPosition(index ? index.getX(k) : k, v).applyMatrix4(matrix);
      for (let i = 0; i < n; i += 3) {
        point(i, a);
        point(i + 1, b);
        point(i + 2, c);
        if (measure)
          measure.add(
            index ? index.getX(i) : i,
            index ? index.getX(i + 1) : i + 1,
            index ? index.getX(i + 2) : i + 2,
            a,
            b,
            c,
            copy === 0,
          );
        // Area projected face on, without a particular view or foreshortening.
        if (b.sub(a).cross(c.sub(a)).lengthSq() < 4 * pixel ** 4) part.small++;
      }
    }
    if (measure && copies) part.paint = measure.result();
    parts.push(part);
  });
  if (!triangles) throw Error('No visible triangles to weigh.');
  const textureBytes = Array.from(allocations.values()).reduce((a, b) => a + b, 0);
  return {
    bytes: bytes.length,
    externalBytes: Array.from(external.values()).reduce((a, b) => a + b, 0),
    triangles,
    draws,
    textureBytes,
    close,
    assumed: use?.close === undefined,
    parts: parts.sort((a, b) => b.triangles - a.triangles),
    triangleLimit: use?.triangles,
    megabyteLimit: use?.megabytes,
  };
}
export function describeWeight(r: Awaited<ReturnType<typeof weigh>>) {
  return [
    `${r.draws} ${r.draws === 1 ? 'draw' : 'draws'}, up to ${r.draws} more per directional or spot shadow and ${r.draws * 6} per point shadow. ${r.triangles} triangles.`,
    `${r.bytes} file bytes. ${r.externalBytes} external image bytes. Estimated ${r.textureBytes} texture bytes in RGBA8 including mip levels.`,
    `At ${r.close} m${r.assumed ? ' (assumed)' : ''}, 1440 lines and a 60 degree vertical view, measured face on in the initial pose.`,
    ...r.parts
      .slice(0, 10)
      .map(
        (p) =>
          `${p.name}  ${p.triangles} triangles  ${((100 * p.small) / p.triangles).toFixed(1)}% smaller than a pixel in area`,
      ),
    ...r.parts
      .filter((p) => p.paint)
      .map(({ name, paint }) =>
        paint
          ? name +
            '  ' +
            paint.width +
            ' x ' +
            paint.height +
            '  ' +
            Math.round(paint.tenth) +
            ' / ' +
            Math.round(paint.median) +
            ' px/m (10th / median), ' +
            (100 * paint.stretched).toFixed(2) +
            '% stretched over 2:1, ' +
            paint.collapsed +
            ' collapsed, ' +
            (paint.overlap === null
              ? 'overlap unmeasured'
              : (100 * paint.overlap).toFixed(2) + '% overlap')
          : '',
      ),
    ...(r.triangleLimit && r.triangles > r.triangleLimit
      ? [r.triangles - r.triangleLimit + ' triangles over budget.']
      : []),
    ...(r.megabyteLimit && r.bytes > r.megabyteLimit * 1e6
      ? [r.bytes - r.megabyteLimit * 1e6 + ' bytes over budget.']
      : []),
  ].join('\n');
}
