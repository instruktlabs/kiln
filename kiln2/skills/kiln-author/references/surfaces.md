# Paint a surface

Start with flat colours and check the proportions under the light you expect to use. Give a part a procedural surface when a pattern, a seam or a material change helps the reader see its construction. Model an edge that changes the outline.

## A brass band around a lacquered handle

Save this as `handle.js`. The band follows the material around the shaft. The ends use a separate finish. A second coat adds a narrow highlight near each edge and keeps the earlier relief.

```js handle.js
import { paint, rod } from 'kiln';

export function handle() {
  const finish = paint(({ round, y, up }) => {
    const brass = Math.abs(y) < 0.018 || Math.abs(up) > 0.95;
    const flute = Math.cos((round * Math.PI) / 15);
    return {
      color: brass ? '#b5803d' : '#5d2721',
      rough: brass ? 0.36 : 0.54,
      metal: brass ? 0.82 : 0,
      height: brass ? 0 : flute * 0.0004,
    };
  });
  const grip = rod([0, 0, 0], [0, 0.32, 0], 0.037, finish);
  grip.paint(({ edge }, under) => (edge < 0.004 ? { ...under, color: '#ddad62', metal: 0.8 } : under));
  return grip;
}
```

Run `build handle.js`, then `look handle.js --light side`. Compare the same view under `--light flat`. In flat light you should see the painted bands. In side light the vertical flutes should appear too. If the flutes are hard to see, check their width relative to the surface pixels before increasing the height.

## Coordinates and maps

Paint functions currently have layouts on plain boxes, rods and balls. For cuts, arbitrary meshes and soft blends, use a solid colour while those layouts are pending. Coordinates are local to the piece. A rod extends along its local Y axis with its midpoint at zero. `round` is the angle in degrees about that axis. On the shaft, `edge` measures metres to the nearer end. On a cap it measures distance from the rim. A sphere has no hard rim.

Return a hex colour for every sample. Roughness and metal range from zero to one. Return height in metres to change the surface normal. A constant height leaves no visible slope. Use `open` for exposure near other pieces, with one in the open. A moving lid keeps its own shading as it swings. Inspect both poses for misplaced shadows.

A material can use a base-colour map, a tangent-space normal map, and one packed map for occlusion, roughness and metal in red, green and blue. The exporter omits unused maps. Use `look handle.js --squares` to inspect scale and seams. Check clear coat, sheen and transparency in the intended renderer. The CPU preview approximates the lighting and omits several physical effects.

For a textured skin on a custom animated mesh, use `words portraits` for the trusted Node SDK workflow and a runnable example.
