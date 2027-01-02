# One face, two characters

Run `node node_modules/@instruktlabs/kiln/examples/portraits/pair.mjs` in a project with Kiln installed. Choose a folder without a previous `pair.glb`. Open that file and play **Look**. The blue tunic marks the resident and red marks the zombie. Both use a single material and the same input.

To experiment, copy this folder and its sibling `zombies` to your project. This is a trusted Node program using `buildRig`. Run it with Node. In `model.mjs`, change the landmark coordinates to match your source and the colour palette to choose the tunics. Use `kiln words portraits` to check the result. Keep the example's dimensions and pixel format when substituting the input.

The 314 × 314 RGBA input is the top left crop from North Road’s [fictional adult portrait sheet](https://github.com/instruktlabs/kiln/blob/main/kiln2/scenes/north-road/pictures/inputs/faces-green-source.json). The repository's `kiln2/tools/portrait-input.mjs` reproduces the crop. The projection, vertex mapping and skin and hair helpers are used by the road build as well.
