# Fit a portrait to a character

Use the same face texture and skin swatch for a given character in the scene and in the saved GLB. Keep permission to distribute the input separate from permission to use it as a reference.

## Place the features

Start with a front view under even light. Mark both pupils, the nose base, lips and chin. Match eye spacing first, then map the vertical intervals independently. Widen the cheek coverage without moving the eyes onto the temples. Put the back of the head on plain skin. Check the profile and the underside of the jaw for stretched pixels and uneven normals.

## Blend the skin and fit the hair

Sample a clean cheek patch away from the eye and beard. Remove broad lighting before repeating the fine skin detail on the ears, neck, arms and hands. Preserve local contrast at eyes and lips. Ease both the colour and the detail toward the body swatch at the hairline, temples and jaw. Apply a variant's tint to all exposed skin. A change to the face alone leaves a visible mask.

Follow the sweep of the hair with texture coordinates on both sides of the head. Inspect the crown, hairline and temples after changing the head shape. Turn the head in both directions and check every distance level for exposed scalp and texture stretching.

## Check the exported texture

Mark the top of one test tile and give neighbouring variants different colours. Confirm which row holds each variant and where the first pixel lies. For a grid counted from the bottom with local V increasing upward, the top-origin GLB coordinate is `1 - (row + v) / rows` when the grid fills the image. Apply the conversion once, inside the correct region of a combined sheet. Keep a border of matching texels to limit bleeding at a distance. Decode colour as sRGB and handle masks as linear data.

Open the actual GLB in a separate viewer. Check both variants from the front, side and back, in motion and at normal viewing distance. Verify that the glTF material, texture and vertex colour multiply to the intended shade. A valid file can still have an upside-down face.

## Run the example offline

From a project with Kiln installed, run `node node_modules/@instruktlabs/kiln/examples/portraits/pair.mjs`. This trusted Node example calls the SDK's `buildRig` and writes `pair.glb` in the current directory. It fits the same input to a town resident and a zombie. Inspect the colour at their jawlines as they turn. The example uses a custom mesh with explicit UVs. Ordinary sandbox programs use the layouts described in `words surfaces`.
