# Inspect a build

Open the files in `.kiln/<entry stem>/` after a build. Check the output belongs to this run. An early error can leave older files in place.

- `front.png` shows the draft. Look for missing pieces, edges seen through neighbours and thin features lost at normal viewing distance.
- `report.json` contains validation results and individual fit measurements. Similar failures on a repeated part can share a line of console text.
- `record.json` holds the parts, local transforms, surfaces and source locations.
- The GLB is the file to reopen in the intended viewer. Check the back and underside, then watch any clips from more than one angle.

When a report and picture seem to disagree, compare the same pose in the same coordinate frame. For a detached group, start with the named nearest pair. For a wrong motion, compare the driven part, its anchor and any helper joints. Read a clearance at the actual closest approach. Success at the first and last frames can hide a collision.

For a scene, also check the delivered compressed model, device controls and movement at the destination. Keep scene navigation, shadows, terrain and controller behaviour in the scene project.

## Inspect the saved triangles

Run `look gate.js --pose 0.6 --from 1,0.5,1` for a draft or `look .kiln/gate/gate.glb --pose 0.6 --from 1,0.5,1` to inspect the file on disk. The CPU view writes `look.png` beside the draft and records the settings and file fingerprint in the workspace log. It reads embedded Kiln RGB sheets. Keep each image you want to compare before running another view.

Use `--clay` to separate shape from paint, `--light stripes` to follow changes of curvature, and `--cut x=0.2` to remove everything beyond a plane. A section leaves the mesh open. Use `--ground dark` to reveal the outline of a light model.

## Estimate cost

Set the intended nearest distance with `use` on the root part. Compare `weigh gate.js` to `weigh .kiln/gate/gate.glb`. The former builds the program with final settings and the latter measures the chosen file. Check whether the distances match. File size, texture memory, triangles and draws answer different questions. Texture memory assumes four bytes per pixel with the sampler's mip levels. The triangle area estimate uses the initial pose viewed face on. A small triangle can still matter at the silhouette or in a bending joint. Compare the outlines, surface and layers at every planned distance before adopting a lighter version.

## Compare two models

Use `look model.js --against original.glb` to compare a rebuild with a self-contained reference. The CPU views share the same framing. Read `compare.png` in the inspection folder, with the reference on the left. Use `--against last` for the newest saved revision or give a revision number. Compare the same pose from another direction before attributing a change to the geometry. Check the material separately under the destination lighting.
