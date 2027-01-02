---

name: kiln-author
description: Create an editable 3D model and inspect its GLB in a Kiln 2 JavaScript workspace. Use for characters, props, assemblies and soft forms. Kiln 1 projects using createRoot have a different API.
---

# Build a model with Kiln 2

Work in the author's asset folder. Check the project's Kiln version and how it invokes the CLI. In a source build the CLI entry is `lib/host/cli.js` in the compiled package. Run it with Node from the workspace. Use the workspace launcher when provided.

When migrating 1.x programs, keep the originals in place. Rebuild one representative asset in a separate Kiln 2 folder using the original dimensions, parameters and source textures. Compare matched views, attachments and motion in the destination before replacing any files. The original program runs under `@instruktlabs/kiln@1`.

Start with the intended size, viewing distance and use. Decide which feature gives the object its silhouette and which parts must line up or move. Carry the user's reference and constraints through the review.

Write a JavaScript module with a function named after the file stem. For example, export `bench` in `bench.js`. A function named `alone` takes precedence. Return the assembled part. Dimensions are in metres. Y points up, positive Z faces forward. Use local static imports with the .js suffix, the named exports of `kiln` and supported Three.js classes. Keep the entry and its modules together, apart from unrelated programs. The linker checks the whole folder.

Use `words chapters` to browse installed guidance or `words "face texture"` to search it. Run `words box` to inspect a signature. Use `build bench.js` for a draft. Open the picture and read the measurements, then check a second size or a moving pose that could break a joint. A failed fit can still leave a useful GLB and picture. Check the exit status before presenting either as a successful build.

- For boards, turned pieces, cutouts and your own geometry, read [Solid pieces](references/solid.md).
- For rounded shapes and a band that must follow a surface, read [Soft forms](references/soft.md).
- For painted bands, textures and relief, read [Paint a surface](references/surfaces.md).
- For pivots, travel and clearance, read [Moving parts](references/moving.md).
- For artifacts and visual diagnosis, read [Inspect a build](references/looking.md).
- For parameters, variants and stable repetition, read [Size changes](references/sizes.md).
- For character proportions and grips, read [People and poses](references/people.md).
- For face textures, skin, hair and crowd variants, read [Fit a portrait](references/portraits.md).
- [Fit clothing and armour](references/clothes.md)
- [Bodywork and mechanisms](references/bodywork.md)
- [Plants and distance levels](references/plants.md)
- [Buildings and walkable space](references/buildings.md)
- [Deliver an editable model](references/delivery.md)
- [Work from reference photos](references/photos.md)

Report the program path, preview, sizes actually tested and any visible or measured faults. Keep destination-specific budgets with the destination. A successful file check leaves appearance, recognisability and suitability for the intended use to be reviewed.
