/** @param {import('kiln').Part} whole
 * @param {import('kiln/people').Body} man
 * @param {import('kiln').Part & {hilt:import('kiln').Thing}} sword
 * @param {import('kiln').Move} tilt */
export function actions(whole, man, sword, tilt) {
  const { hips, chest, leftLeg, rightLeg } = man,
    hand = man.rightArm.hand,
    other = man.leftArm.hand;
  const ease = () => [
    leftLeg.foot.to([0.085, 0, -0.03], { turn: 10 }),
    rightLeg.foot.to([-0.18, 0, 0.13], { turn: 32 }),
    hips.to([0.058, 0.944, 0], { turn: -10, tilt: -7 }),
    chest.to({ turn: 2, lean: 3, tilt: 4 }),
    tilt.to(24),
  ];
  const grip = () => hand.to([0, 0.056, 0], { with: sword, thumb: '-y', fingers: '+x' });
  const guard = () => [
    hand.to([-0.12, 1.21, 0.42], { thumb: '+y', fingers: '+x' }),
    other.to([0, 0.14, 0], { with: sword }),
    chest.to({ turn: -12, lean: 6 }),
  ];
  whole.clip(
    'stand',
    [
      [0, ...ease()],
      [1.5, chest.to({ turn: 3, lean: 0.5, tilt: 4.4 })],
      [2.4, hips.to([0.04, 0.941, 0.01], { turn: -8, tilt: -5 })],
      [4],
    ],
    { repeats: true },
  );
  whole.clip('to arms', [
    [0, ...ease()],
    [0.6, tilt.to(60), chest.to({ turn: 42, lean: -6, tilt: -10 })],
    [0.91, grip(), hand.closes(sword.hilt), hand.holds(sword)],
    [1.46, hand.to([0.12, 1.3, 0.38]), tilt.to(50)],
    [2.13, hand.to([-0.14, 1.53, 0.6]), chest.to({ turn: 42, lean: 9 })],
    [2.91, tilt.to(24)],
    [3.6, ...guard()],
  ]);
  whole.clip('sheathe', [
    [0, ...guard(), hand.holds(sword)],
    [0.71, hand.to([-0.14, 1.53, 0.6]), tilt.to(50)],
    [1.46, hand.to([0.12, 1.3, 0.38])],
    [2.15, tilt.to(60), hand.to([0.22, 1.08, 0.06]), hand.letsGo(sword)],
    [2.9, ...ease()],
  ]);
  whole.clip(
    'guard',
    [[0, ...guard(), hand.holds(sword)], [1.4, chest.to({ turn: -10, lean: 4 })], [3.2]],
    { repeats: true },
  );
  for (const armed of [false, true])
    for (const fast of [false, true]) {
      const period = fast ? 0.78 : 1.06,
        stride = fast ? 2.31 : 1.431;
      whole.clip(
        (fast ? 'run' : 'walk') + (armed ? ' armed' : ''),
        [
          [
            0,
            leftLeg.foot.to([0.095, 0, stride * 0.22]),
            rightLeg.foot.to([-0.095, 0, -stride * 0.22], { heel: 22 }),
            ...(armed ? [...guard(), hand.holds(sword)] : [tilt.to(24)]),
          ],
          [
            period * 0.25,
            rightLeg.foot.to([-0.095, fast ? 0.26 : 0.074, stride * 0.22]),
            hips.to([0.03, fast ? 0.96 : 0.94, stride * 0.25]),
          ],
          [
            period * 0.5,
            rightLeg.foot.to([-0.095, 0, stride * 0.72]),
            leftLeg.foot.to([0.095, 0, stride * 0.28], { heel: 22 }),
          ],
        ],
        { mirrored: true, repeats: true, travels: [0, 0, stride] },
      );
    }
  whole.clip(
    'cut',
    [
      [0, ...guard(), hand.holds(sword)],
      [0.32, hand.to([-0.12, 1.84, 0.25])],
      [
        0.65,
        chest.to({ turn: 20, lean: 12, tilt: 2 }),
        hand.to([0, 1.16, 0.7], { thumb: [0.15, 0.35, 0.93] }).hits(),
      ],
      [1.5, ...guard()],
    ],
    { marks: { hit: [0.602492, 0.723978] } },
  );
  whole.clip(
    'slash',
    [
      [0, ...guard(), hand.holds(sword)],
      [0.28, hand.to([0.4, 1.32, 0.3])],
      [
        0.54,
        chest.to({ turn: -14, lean: 9 }),
        hand.to([-0.06, 1.24, 0.48], { thumb: [0.72, 0.12, 0.68] }).hits(),
      ],
      [0.81, hand.to([-0.63, 1.19, 0.2])],
      [1.25, ...guard()],
    ],
    { marks: { hit: [0.502538, 0.642729] } },
  );
}
