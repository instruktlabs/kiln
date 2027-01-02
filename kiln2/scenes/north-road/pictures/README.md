# North Road crowd pictures

Run this directory as part of the asset build. Its only art inputs are the four original OpenAI image-tool PNGs under `inputs/`. Their adjacent JSON records retain the dates, prompts, tool, subject, rights and input relationships. Keep the originals with the authoring program. The live page only needs the four outputs.

```js
import { buildCrowd } from './build-crowd.mjs';

const files = await buildCrowd(new URL('./output/pictures/', import.meta.url));
```

The argument is a directory path or file URL. The function creates it if absent and returns the four paths. It overwrites only the four named outputs. The source art is located relative to the module. No provider, image generator, browser, GPU or live game files are needed to rebuild.

## Sources and outputs

- `faces.png` is the original fictional adult portrait sheet. `faces-green.png` is its approved image-tool edit with a green background. It is the direct input for both the 16 skin and hair swatches in `shades.json` and the 32 fitted faces in `portraits.png` (896 × 1920). Eye, nose, mouth and chin coordinates are in `sheets.mjs`. The same landmarks fit the living and undead versions.
- The torn garments in `clothes.png` and the original image-tool edit `villagers.png` supply eight damaged and eight intact garments in `tunics.png` (896 × 1408). Each chest narrows at the waist and neck. Grey is retained for runtime tinting.
- `cards.png` (1280 × 3712) comes from posed triangles. `silhouette.mjs`, `builds.mjs` and `walk.mjs` keep the approved distant shape, two body profiles, hair and four stride cycles. `cards.mjs` evaluates the skin and rasterizes eight directions and eight phases per cycle into light, dye and coverage channels. The approved silhouette predates the welded shoulders and ankles on the close models. Changing its source changes this sheet. No pre-rendered cards, mesh files, animation arrays or colour tables are read from the live scene.

## Scene and gallery textures

The raw picture build above remains the reference for the artwork. The road builder passes `{ fitted: true }` to prepare the delivery textures. Each face blends into its own body swatch using detail sampled below the eye. The linear garment sheet carries cloth in red, hair strands in the first green tile and skin detail in blue. The road shader uses the same two texture reads for skin, hair and fabric. The glTF exporter unpacks these channels into separate sRGB tiles and converts the vertical coordinate within each sheet. Check the exported file from the back as well as the front.

The [offline portrait example](../../../examples/portraits/) shares the same face projection, skin detail, hair fit and GLB vertex mapping. It uses just the first source portrait. The full scene keeps the original input sheets here.

## Dependencies and verification

Use Node 22.13 or newer and the scene's `three` package. The optional `sharp` 0.35.5 encoder reproduces the original file bytes in the tested environment. Without it, the bundled PNG writer uses Node zlib and preserves the exact RGBA values with different compression. Both paths use the same RGB reader.

Run `node --test tests/road-pictures.test.mjs` from the package root. The tests verify the input hashes, original records, expected output names, dimensions, every colour and alpha byte, and the JSON bytes against `approved.json`. With the original encoder they also verify all three compressed files. The manifest is test evidence only. Changes to the authored data are reflected in the output, so update approved hashes only after a separate review.
