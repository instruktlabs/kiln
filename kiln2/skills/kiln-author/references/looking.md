# Inspect a build

Open the files in `.kiln/<entry stem>/` after a build. Check the output belongs to this run. An early error can leave older files in place.

- `front.png` shows the draft. Look for missing pieces, edges seen through neighbours and thin features lost at normal viewing distance.
- `report.json` contains validation results and individual fit measurements. Similar failures on a repeated part can share a line of console text.
- `record.json` holds the parts, local transforms, surfaces and source locations.
- The GLB is the file to reopen in the intended viewer. Check the back and underside, then watch any clips from more than one angle.

When a report and picture seem to disagree, compare the same pose in the same coordinate frame. For a detached group, start with the named nearest pair. For a wrong motion, compare the driven part, its anchor and any helper joints. Read a clearance at the actual closest approach. Success at the first and last frames can hide a collision.

For a scene, also check the delivered compressed model, device controls and movement at the destination. Keep scene navigation, shadows, terrain and controller behaviour in the scene project.
