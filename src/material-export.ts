import {
  BackSide,
  Matrix3,
  NoBlending,
  NormalBlending,
  type Camera,
  type Color,
  type InstancedMesh,
  type Light,
  type Line,
  type Material,
  type Mesh,
  type MeshBasicMaterial,
  type MeshLambertMaterial,
  type MeshMatcapMaterial,
  type MeshPhongMaterial,
  type MeshPhysicalMaterial,
  type MeshToonMaterial,
  type Object3D,
  type Points,
  type Sprite,
  type SpriteMaterial,
  type Texture,
} from 'three';
import { COLLIDER_PROXY_MATERIAL_NAME } from './delivery';
import { AuthoringDiagnosticError } from './evaluator/authoring-diagnostic';
import { nameList, TEXTURE_SLOTS } from './geometry-export';

/** The materials a node draws with. Unused slots do not describe an exported primitive. */
function drawnMaterials(node: Object3D): Array<{ material: Material | undefined; index: number }> {
  const mesh = node as Mesh;
  if (!mesh.isMesh && !(node as Sprite).isSprite) return [];
  const materials = mesh.material;
  if (!Array.isArray(materials)) return [{ material: materials, index: 0 }];
  const used = new Set(mesh.geometry.groups.map((group) => group.materialIndex ?? 0));
  return [...used].map((index) => ({ material: materials[index], index }));
}

/** glTF has front-only or double-sided materials, but no back-only flag. Reject
 * that intent before baking/conversion instead of silently changing visibility. */
export function assertPortableMaterialSides(root: Object3D): void {
  root.traverse((node) => {
    for (const { material, index } of drawnMaterials(node)) {
      if (!material || material.side !== BackSide) continue;
      throw new AuthoringDiagnosticError(
        'EXPORT_MATERIAL_SIDE_UNSUPPORTED',
        `EXPORT_MATERIAL_SIDE_UNSUPPORTED ${node.name || '<unnamed part>'}: material ${material.name || `<slot ${index}>`} uses BackSide, which glTF cannot encode directly. Author inward-facing geometry with FrontSide, or choose DoubleSide when both faces are intended.`,
      );
    }
  });
}

type GltfWriter = 'legacy' | 'three';
/** Any three.js mesh material: a program's materials are told apart by their flags alone. */
type AnyMaterial = Material &
  Partial<
    Omit<
      MeshPhysicalMaterial &
        MeshPhongMaterial &
        MeshToonMaterial &
        MeshMatcapMaterial &
        MeshLambertMaterial &
        MeshBasicMaterial &
        SpriteMaterial,
      keyof Material
    >
  >;

const UNMOVED = new Matrix3();
const moves = (map: Texture): boolean => {
  if (map.matrixAutoUpdate) map.updateMatrix();
  return !map.matrix.equals(UNMOVED);
};
/** Is every channel this value? Tolerates the wrong types a program can assign. */
const all = ({ r, g, b }: Color, value: number): boolean =>
  r === value && g === value && b === value;

/** What a writer leaves out of one material, by the names three.js gives the settings. */
function lostSettings(material: Material, writer: GltfWriter): string[] {
  const m = material as AnyMaterial;
  const legacy = writer === 'legacy';
  const standard = m.isMeshStandardMaterial;
  const physical = m.isMeshPhysicalMaterial;
  const unlit = m.isMeshBasicMaterial || m.isSpriteMaterial;
  const { x = 1, y = 1 } = (m.normalMap && m.normalScale) || {};
  const lost: Record<string, unknown> = {
    [`${m.type} colour and shading`]: legacy && !standard && !unlit && !m.isMeshLambertMaterial,
    'unlit shading': legacy && unlit,
    clearcoat: legacy && m.clearcoat,
    sheen: legacy && m.sheen,
    transmission: legacy && m.transmission,
    thickness: legacy && m.transmission && m.thickness,
    dispersion: legacy && m.transmission && m.dispersion,
    ior: legacy && physical && m.ior !== 1.5,
    anisotropy: legacy && m.anisotropy,
    iridescence: legacy && m.iridescence,
    specularIntensity: legacy && physical && (m.specularIntensity !== 1 || m.specularIntensityMap),
    specularColor: legacy && m.specularColor && (!all(m.specularColor, 1) || m.specularColorMap),
    normalMap: legacy && !standard && m.normalMap,
    normalScale: legacy ? standard && (x !== 1 || y !== 1) : Math.abs(x) !== Math.abs(y),
    aoMap: legacy && !standard && m.aoMap,
    emissiveMap: legacy && !standard && m.emissiveMap,
    emissiveIntensity:
      !legacy && !standard && m.emissive && !all(m.emissive, 0) && (m.emissiveIntensity ?? 1) !== 1,
    wireframe: legacy && m.wireframe,
    alphaMap: m.alphaMap,
    bumpMap: m.bumpMap,
    displacementMap: m.displacementMap,
    lightMap: m.lightMap,
    envMap: m.envMap,
    matcap: m.matcap,
    'specular highlight': m.isMeshPhongMaterial,
    'toon shading': m.isMeshToonMaterial,
    blending: m.blending !== NormalBlending && (m.blending !== NoBlending || m.transparent),
    'visible=false': !m.visible,
  };
  if (legacy)
    for (const slot of standard ? TEXTURE_SLOTS : (['map'] as const)) {
      const map = m[slot];
      if (!map?.isTexture) continue;
      lost[`${slot} repeat/offset/rotation`] = moves(map);
      lost[`${slot} flipY`] = map.flipY;
    }
  return Object.keys(lost).filter((name) => lost[name]);
}

/** What a writer leaves out of a scene object that is not a plain mesh. */
function lostObject(node: Object3D, writer: GltfWriter): string[] {
  const legacy = writer === 'legacy';
  // The three writer refuses lines and points outright, so neither writer keeps them.
  if ((node as Line).isLine || (node as Points).isPoints) return [node.type];
  if ((node as Light).isLight)
    return legacy || !/^(?:Directional|Point|Spot)Light$/.test(node.type) ? [node.type] : [];
  if ((node as Camera).isCamera) return legacy ? [node.type] : [];
  return legacy && (node as InstancedMesh).isInstancedMesh ? ['instances'] : [];
}

/** For each list of losses, the parts by material name, or the objects under an empty name. */
type Losses = Map<string, Map<string, string[]>>;

/**
 * What the chosen writer leaves out of the GLB: one line for what the other writer would keep and
 * one for what neither keeps, naming each material with its parts. Flat shading and
 * `vertexColors: false` are not repeated here: glTF has no flag for either and the docs say so.
 */
export function unsupportedFeatures(root: Object3D, writer: GltfWriter): string[] {
  const other = writer === 'legacy' ? 'three' : 'legacy';
  const parts = new Map<Material, string[]>();
  const objects: Object3D[] = [];
  root.traverse((node) => {
    for (const { material } of drawnMaterials(node)) {
      // A collider proxy never draws, so its material says nothing about the asset.
      if (!material || material.name === COLLIDER_PROXY_MATERIAL_NAME) continue;
      const names = parts.get(material) ?? [];
      parts.set(material, names);
      names.push(node.name || '<unnamed part>');
    }
    if (lostObject(node, writer).length > 0) objects.push(node);
  });
  const keptByOther: Losses = new Map();
  const keptByNone: Losses = new Map();
  const note = (material: string, names: string[], lost: string[], alsoLost: string[]) => {
    for (const [losses, settings] of [
      [keptByOther, lost.filter((name) => !alsoLost.includes(name))],
      [keptByNone, lost.filter((name) => alsoLost.includes(name))],
    ] as const) {
      const what = settings.join(', ');
      if (!what) continue;
      const owners = losses.get(what) ?? new Map<string, string[]>();
      losses.set(what, owners);
      const listed = owners.get(material) ?? [];
      owners.set(material, listed);
      for (const name of names) listed.push(name);
    }
  };
  for (const [material, names] of parts)
    note(
      material.name || '<unnamed material>',
      names,
      lostSettings(material, writer),
      lostSettings(material, other),
    );
  for (const node of objects)
    note('', [node.name || '<unnamed object>'], lostObject(node, writer), lostObject(node, other));
  const line = (intro: string, losses: Losses): string[] => {
    if (losses.size === 0) return [];
    const entries = [...losses].map(([what, owners]) => {
      const who = [...owners].map(([material, names]) =>
        material ? `${material} (${nameList(names)})` : nameList(names, Number.POSITIVE_INFINITY),
      );
      return `${who.join(', ')}: ${what}`;
    });
    return [`EXPORT_FEATURE_UNSUPPORTED ${intro}: ${entries.join('; ')}.`];
  };
  const setting = `KILN_GLTF_EXPORTER=${other}${other === 'three' ? ', experimental' : ''}`;
  return [
    ...line(
      `The ${writer} GLB writer leaves these out; the ${other} writer keeps them (host setting ${setting})`,
      keptByOther,
    ),
    ...line('No GLB writer keeps these', keptByNone),
  ];
}
