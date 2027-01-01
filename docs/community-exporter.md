# Experimental community glTF exporter

Kiln can qualify Three.js `GLTFExporter` as its scene converter while retaining glTF Transform,
Kiln validation, texture preparation and semantic metadata policy. The established exporter remains
the default. This is a migration option, not a claim that every renderer supports every glTF feature.

## Normal workflow and experimental testing

Ordinary users and coding agents can continue using the normal CLI/MCP export workflow.
For Blender or Unity handoff, read the [handoff guide](engine-handoff.md). It explains when
trying the experimental converter is useful, how to compare outputs, and how to restore the
default. Choosing Blender or Unity does not automatically require a different exporter.
The intended end state remains one qualified default exporter.

## Try the experimental converter from a clone

Use the supported toolchain and build matching runtime bundles first:

```sh
bun install --frozen-lockfile
bun run build:runtime
```

In PowerShell:

```powershell
$env:KILN_GLTF_EXPORTER = 'three'
node dist/cli.mjs render /path/to/asset.kiln.js --out /path/to/asset.glb
Remove-Item Env:KILN_GLTF_EXPORTER
```

The unset value and `legacy` select the established converter. Unknown values fail. CLI/MCP hosts
carry this choice as a bounded option to their normal subprocess evaluator; worker environment
sanitization remains intact. Disk cache identities distinguish backends. Library hosts can set
`gltfExporter: 'three'` explicitly in render options. Public tool schemas are unchanged.

The candidate uses the optional `@napi-rs/canvas` dependency for headless textured exports. If it is
unavailable, those exports fail; they do not silently switch converter or drop textures. Flat-material
exports do not load canvas. Native platform packaging must be qualified before changing the default.
The headless adapter installs missing exporter-required Blob/image APIs in that host process; it
does not emulate `document` or `window`. Browser scene conversion uses native image/canvas APIs
through the same host-injected preparation interface.

Texture transforms are normalized from their effective UV matrix. This preserves rotation
centers and manually assigned glTF-compatible matrices without modifying the source. A Three.js
texture combining nonuniform scale with rotation can contain shear, which glTF's texture TRS
cannot represent. The candidate explicitly rejects such a transform. Lossless UV baking for
these cases remains a blocker to making it the default; automatic texture/geometry changes
are not introduced as a fallback.

## What is preserved

The candidate covers triangle meshes, material groups, sprites represented as quads with Kiln facing
metadata, named transforms, animation channels, vertex colours, additional UVs, morph targets, skins,
and the standard material extensions understood by the community exporter. Invalid material
partitions are rejected by the shared preflight. Private `userData` is excluded; versioned Kiln
semantic extras and bounded review clips retain their existing policy. Export copies keep caller
texture sources and skeleton references intact.

Both converters preserve standard magnification/minification filters and S/T wrap
modes on supported texture bindings, including different samplers sharing image
bytes. Kiln's loader and procedural texture defaults remain repeat wrapping,
linear magnification and trilinear minification. The default converter now writes
these choices explicitly; regenerated GLBs can therefore have different bytes
and material fingerprints from older exports. Existing saved revisions are
unchanged. Mipmap generation itself is a consumer policy, not a glTF sampler flag.

Already encoded PNG/JPEG images on direct, unflipped texture bindings retain their
original bytes. This matters for cutout RGB padding under zero alpha and for exact
partial-alpha color: canvas conversion can erase or round those channels. Derived
channel maps and explicitly flipped images still require conversion. Raw byte maps
used for metallic/roughness packing or normal-channel inversion are adapted on the
export copy; caller images and texture references remain unchanged. For cutout atlas
delivery, keep the canonical image orientation with `flipY: false`; pixel-exact
transparent RGB through a requested vertical image flip is not qualified.

If the optional native canvas binding cannot load, textured headless export reports
the dependency and recovery steps. Reinstall with optional dependencies enabled and
check the binding in the same Node runtime and platform as the Kiln host. It does not
silently switch converters. Flat-material exports do not require that binding.

A build names what the chosen converter leaves out of the GLB; the
[table of kept and left-out settings](export-profiles.md#material-settings-and-scene-objects-a-glb-leaves-out)
compares both converters.

This describes serialization capability. It does not automatically extend all authoring helpers,
QA rules, preview materials or optimization algorithms.

## What still blocks making it the default

- **Native canvas.** Textured exports outside a browser fail without `@napi-rs/canvas`. The package
  checks run one on Linux x64, Windows x64, macOS x64 and macOS arm64, but not on Linux arm64 or
  Alpine (musl).
- **Sheared texture transforms** are refused, as described above.
- **Lines and points** are refused, because they would bypass the triangle pipeline's metadata and
  geometry policy. The default converter leaves them out and warns.
- **Flipped cutout images.** A vertical flip loses the colour stored under fully transparent pixels
  and rounds colour under nearly transparent ones.
- **Tangents.** A `clearcoatNormalMap` or `anisotropyMap` on a mesh without a normal map fails the
  final glTF check, because Kiln writes tangents only for normal maps.
- **Review pictures.** The GPU service draws the maps of clearcoat, sheen, transmission and specular
  as black, and the CPU views draw none of these effects. Plain settings without maps are drawn
  by the GPU service.

## Qualify a consumer

Both converters reject used `BackSide` materials because glTF has no back-only
material flag. See the [portable sidedness contract](export-profiles.md#material-sidedness-at-export)
for explicit inward geometry and deliberate two-sided sheets. This prevents silent
front-face substitution; it does not change the default exporter or existing GLBs.

Keep a canonical GLB and name the actual engine, importer, version and render pipeline in results.
For example, Unity 6 Built-in RP with glTFast is a different target from Unity URP or an FBX workflow.
Tests should check hierarchy, world-space positions, part names, material assignments, texture pixels,
animation motion, and GPU appearance. Valid glTF bytes alone do not establish feature preservation.

Unity's glTFast importer can replace a static single-root object's name with the asset filename.
Its **Scene Object Creation** setting affects the resulting wrapper. Qualify `Always` if preserving
the authored root below a wrapper matters; prefer explicit part references or paths relative to that
root. Do not alter canonical geometry to compensate for an importer naming policy.

For an FBX-only consumer, use an explicit conversion recipe and test the result. Blender's experimental
space-transform baking can corrupt nested offsets; keeping `bake_space_transform=False` preserved
the diagnostic fixture. That setting is separate from animation baking. Neither recipe nor exporter
choice guarantees identical materials after conversion.

Reusable tools:

- [Existing-source corpus comparison](https://github.com/instruktlabs/kiln/blob/main/docs/evaluation/community-exporter.md)
- [Blender/Unity importer assertions](https://github.com/instruktlabs/kiln/blob/main/scripts/integration/README.md)
- `node scripts/exporter-cli-check.mjs`: built CLI, worker and cross-backend disk-cache smoke.

KTX2/runtime optimization is a separate packaging concern. The exporter migration does not change
compression defaults. Preserve the interchange asset and qualify codec-dependent derivatives for
their target consumers.

References: [Three.js exporter](https://threejs.org/docs/pages/GLTFExporter.html),
[glTF Transform](https://gltf-transform.dev/),
[Unity glTFast features](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.20/manual/features.html).
