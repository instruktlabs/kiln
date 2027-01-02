---

name: kiln-motion
description: Rig or animate a Kiln 2 model, correct joint axes, contact, sliding and clipping, or review motion in a saved GLB.
---

# Check motion in context

Mark the moving groups, rest pose, joint centres and which surfaces must stay together. Derive pivots from the parts they move. Give mirrored sides their own hinge directions. Parent rigid trim to its moving part. Blend weights across flexible joints and check normals at seams. Read the moving chapter in kiln-author.

For a planted foot, track heel and toe in world space from landing to lift. For a grip, measure wrist rotation and palm contact through the whole reach. Check sleeve, guard and hip from both sides. Blend into a stable elbow direction at full extension. Keep the two ends of a handoff at the same world transform. Pin cloth at the actual fastening line and test turns, crouches and seated poses.

Sample both sides of each key, the midpoint, the fastest sweep, contact and the loop seam. Compare velocity across the seam. Inspect the exported poses with `look model.glb --pose 0.5` and play the full action in the destination. Repeat for changed proportions. Save the hard frames and list any remaining intersections.
