# Kiln 2.0

Build an editable 3D model with your coding agent. Describe the asset, inspect it from several angles, then change its JavaScript program and regenerate the GLB.

**Coming from 1.x?** [Bring your first asset to Kiln 2 with your agent](#bring-an-asset-to-kiln-2). Your exported GLBs still work in their viewers. Kiln 2 uses a new authoring API, so 1.x programs need to be rewritten before you can edit and rebuild them here.

## Start with Kiln 2

In a new folder, install Kiln 2 and explore its shapes and materials. The `@2` selector keeps this project on the 2.x line.

```sh
npm install @instruktlabs/kiln@2
npx kiln words
```

Save this as `post.js`. Dimensions are in metres.

```js
import { box, part } from 'kiln';

export function post({ height = 1.2 } = {}) {
  const post = part();
  const wood = post.add(box([0.12, height, 0.12], '#825235'), { bottom: 0 });
  post.add(box([0.15, 0.04, 0.15], '#424851'), { bottom: wood.top });
  return post;
}
```

```sh
npx kiln build post.js
npx kiln build post.js --sizes height=1.6
npx kiln save post.js --sizes height=1.6
```

Inspect the picture and check report in `.kiln/`. Saving checks the final model and keeps earlier revisions in `saved/`.

## Bring an asset to Kiln 2

A good first port is a model you know well, with a dimension you can change or a joint you can move. Give your agent its 1.x program, any source textures, and a reference GLB or pictures. Keep the original project intact while you compare the two versions.

> Rebuild this asset as an editable Kiln 2 program in a separate folder. Read the old program for dimensions, named parts, materials, and moving joints. Use the Kiln 2 authoring skill and check the available functions with `kiln words`. Preserve the important parameters. Build it, inspect the GLB from the same angles as the original and test any animations and attachment points. Show me both versions and list any differences before replacing anything. Leave my 1.x files untouched.

Try one edit, like making a gate wider. Check that its hinges still line up and that it opens in your viewer. Once the first asset works there, reuse that process for the others. A rig or custom shader may need individual adjustments.

### Keep an old project running during migration

Use the 1.x package in that project if you need to rebuild the original. An unversioned install or MCP launcher can pick up Kiln 2. A project pinned to 1.x can keep running alongside your new folder.

```sh
npm install @instruktlabs/kiln@1
```

For an existing 1.x MCP connection, pin its launch command to `npx -y @instruktlabs/kiln@1 mcp`. If your client uses separate fields, set the command to `npx` and the arguments to `["-y", "@instruktlabs/kiln@1", "mcp"]`. Restart the connection after changing it.
