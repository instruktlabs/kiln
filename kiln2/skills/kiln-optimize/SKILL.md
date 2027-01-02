---

name: kiln-optimize
description: Measure a GLB, compare levels of detail, reduce rendering or download cost and verify an optimized model in its destination.
---

# Measure before reducing

Keep the original. Record the nearest viewing distance, output resolution, device, visible copies, lighting, frame times, load time and transfer bytes. Run `weigh asset.glb`. Separate draw submissions, triangles, texture memory, animation and shadow cost. Test one change at a time with a fixed route and warmed shaders. Report median and slow frames as well as the mean. Record unrelated device load.

Group static parts that share a material. Retain independent transforms for steering, suspension, doors and anything the destination addresses by name. Instance repeated geometry. Check the largest screen silhouette before reducing hidden loops or fine detail. Preserve skin weights, morph deltas and UV seams. Compare compressed and decoded sizes and confirm the target supports required extensions.

Play every clip on the exported copy. Recheck clearances at each level and drive slowly through transitions in both directions. Inspect shadows, alpha cutouts and specular edges against a bright sky. Compare matched frames and keep changes only when the intended cost falls without breaking the requested appearance.
