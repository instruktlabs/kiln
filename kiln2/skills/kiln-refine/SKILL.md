---

name: kiln-refine
description: Revise an existing Kiln 2 asset from feedback, a picture or a requested parameter change. Preserve unrelated parts and previous revisions.
---

# Revise an asset

Locate the exact saved revision and its program. Read the report and identify the requested change, the parts it directly affects and what should stay fixed. Record the input dimensions, key poses, renderer and camera. Build an untouched copy first. If it differs from the saved GLB, resolve version, sizes and missing texture inputs before editing.

Change the parameter or shared construction that controls the feature. For a wider gate, move the posts using the opening, then derive hinge positions from the post and leaf edges. Avoid independent offsets for connected parts. Keep unchanged modules byte-identical. Track necessary changes to derived parts separately.

Build both sizes. Use `look model.js --from 1,0.5,1` on each version. Check the requested feature in a matched close view and the silhouette in a wider one. Compare unrelated dimensions, attachments, materials and animation paths against the original record. Show any new contacts and the reason for each intended difference. Save as a new revision after inspection.
