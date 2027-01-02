# Work from reference photos

List the views and the features each one actually shows. Calibrate scale from a known dimension. Estimate the horizon from parallel edges and the camera direction from the relative lengths of visible faces. Keep lens distortion and occlusion in mind. Use other views to constrain unseen thickness and depth. State assumptions for features that never appear.

Choose distinct landmarks across the image. Include points at different depths. Compare model and photo at the same aspect ratio, framing and perspective before changing the mesh. With a wrong lens, adjusting the model to fit one side makes the opposite side worse. Keep several landmarks aside to test the camera estimate.

Use `look model.js --from 1,0.5,1` to compare an approximate three-quarter direction, then change the direction for the reference. Check the outline in clay first. Compare the distribution of highlights using similar lighting. A photograph contains light, shadow and reflections. Avoid baking them into the base colour. Keep original reference images private unless the user has given permission to distribute them.
