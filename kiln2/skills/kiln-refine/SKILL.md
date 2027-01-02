---

name: kiln-refine
description: Revise an existing Kiln 2 asset from feedback, a picture or a requested parameter change. Preserve unrelated parts and previous revisions.
---

# Revise an asset

Locate the saved revision, program and report. Record target node paths, dimensions in world space, key poses, renderer and camera. Rebuild untouched first. Resolve version, size and texture differences before editing.

If asked to change only one part, isolate its parameter. A shared radius might resize both a container and its contents. Keep other modules unchanged. When connected parts should move together, derive positions from their shared edges. Record each intended difference.

Build both versions. Match views with `look model.js --from 1,0.5,1` and inspect the feature and outline. Save a new revision. Reopen its GLB and measure the requested span across all target meshes. Compare hashes of unrelated geometry, transforms, materials and animation against the original. Check attachments and report new contacts.
