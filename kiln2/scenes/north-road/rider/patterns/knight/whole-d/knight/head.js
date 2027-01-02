/** The head is made by another author and comes as a file: face, eyes, hair, helmet and mail collar, in metres. Change the name to change the head. */
export const head = {
  file: '../../../light/finalhead/out/head-light.glb', // seen from this asset's folder
  eyes: 1.705, // how high its zero, between the eyes, stands above the floor
  front: 0.017, // and how far to the front of the spine
  cut: 1.522, // the neck of the body ends here, 7 mm inside the neck of the head
  tint: [0.961, 1.029, 1.11], // what brings the skin of his hands to the colour of his face: tools/tint.mjs measures it
  balls: [
    ['eye right', -0.0315],
    ['eye left', 0.0315],
  ],
  deep: 0.073, // the parts that turn to what he looks at, and where they are in the head
  lids: [
    ['skin', 2],
    ['brows', 2],
    ['lashes', 2],
    ['beard', 2],
    ['tears right', 2],
    ['tears left', 2],
  ], // the parts that have a shape "blink" as the first of their shapes
  calm: 0.24, // how far the lids are shut all the time: wide open eyes stare
  blinks: { stand: [2.9], 'to arms': [0.22] },
};
