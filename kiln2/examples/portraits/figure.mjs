// Shared vertex layout for the gallery GLB and the small SDK example.
// The portrait carries its own colour. Other regions use a vertex tint.
export function figure(g, bones, palette, slender, tiles, atlas = true) {
  const colors = [],
    uv = [],
    joints = [],
    weights = [],
    positions = [];

  if (atlas) palette[0] = palette[0].map((c) => Math.min(1, c * 2));
  if (atlas) palette[4] = palette[4].map((c) => Math.min(1, c * 2));
  for (let i = 0; i < g.positions.length / 3; i++) {
    const [a, b, w] = g.weights.slice(i * 4, i * 4 + 3);
    const [u, v, z, dye] = g.ink.slice(i * 4, i * 4 + 4);
    for (let j = 3 * i; j < 3 * i + 3; j++)
      positions.push(g.positions[j] + (slender ? g.build[j] : 0) + (slender ? 0.86 : 0.2) * g.cut[j]);
    if (w <= 0 || a === b || w >= 1) {
      joints.push(w >= 1 ? b : a, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    } else {
      joints.push(a, b, 0, 0);
      weights.push(1 - w, w, 0, 0);
    }
    const portrait = z > 0.01 || (a === 3 && dye === 0),
      coat = z < -0.01 || dye === 1;
    colors.push(...(atlas && portrait ? [1, 1, 1] : (palette[Math.round(dye)] ?? palette[0])));
    const hair = dye === 4,
      skin = dye < 0.5 && !portrait;
    const tile = portrait
      ? tiles.face
      : coat
        ? tiles.coat
        : hair
          ? tiles.hair
          : skin
            ? tiles.skin
            : null;
    if (tile == null) uv.push(0.5, 0.99);
    else {
      // Tile numbers count down from the top. V in the mesh counts upward.
      // Keep the back of the head on the margin above the hairline.
      const clamp = (n) => Math.min(0.985, Math.max(0.015, n));
      const localV = portrait && z <= 0 ? 0.985 : clamp(v);
      uv.push(
        ((tile % tiles.columns) + clamp(u)) / tiles.columns,
        (Math.floor(tile / tiles.columns) + 1 - localV) / tiles.rows,
      );
    }
  }
  return {
    positions,
    normals: g.normals,
    indices: g.triangles,
    colors,
    ...(atlas ? { uv } : {}),
    skin: { bones, joints, weights },
  };
}
