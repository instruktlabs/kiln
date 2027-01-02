# Kiln 2.0

Build an editable 3D model with your coding agent. Describe the asset, inspect it from several angles, then change its JavaScript program and regenerate the GLB.

**Coming from 1.x?** Keep using your exported GLBs. To edit an asset in Kiln 2, [give your agent the original program and this rebuild prompt](#bring-an-asset-to-kiln-2). Kiln 2 uses a new authoring API and cannot run 1.x source directly.

## Start with Kiln 2

In a new folder, install Kiln and explore its shapes and materials. Kiln 2 is the default release. To pin the major version explicitly, use `npm install @instruktlabs/kiln@2`.

```sh
npm install @instruktlabs/kiln
npx --no -- kiln words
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
npx --no -- kiln build post.js
npx --no -- kiln build post.js --sizes height=1.6
npx --no -- kiln save post.js --sizes height=1.6
```

Inspect the picture and check report in `.kiln/`. Saving checks the final model and keeps earlier revisions in `saved/`.

## Work with your agent

For a project with a local launcher, editor types and agent instructions, use the installation above to create a sibling workspace. Use Node.js 22.13 or later in the 22.x line, or 23.5 or later. Preview the setup before applying it.

```sh
npx --no -- kiln new ../assets --agent codex,claude --tools --check
npx --no -- kiln new ../assets --agent codex,claude --tools
cd ../assets
npm install
node kiln.mjs doctor
```

Open your agent in `assets`. Ask it to make a lantern with a hinged handle, show the handle raised and lowered and save the result. Check the folder printed by Kiln. Existing project settings and edited instructions stay in place. Review any files listed as **Keep**. Use `--skills --check` with `new` to preview updates to managed skills.

If you configure MCP directly, launch `npx -y @instruktlabs/kiln@2 mcp` in your asset folder. To check that your agent can see pictures, run `node kiln.mjs doctor --eyes` and ask it to read the four digits in the image.

The three tools are `kiln_words`, `kiln_build` and `kiln_save`. A direct connection also serves the eight skills over MCP. The local launcher uses the workspace copies.

## Find a skill or chapter

Kiln ships eight skills for setup, authoring, checking, refinement, motion, optimization, batch work and scenes. The [authoring skill](https://github.com/instruktlabs/kiln/blob/main/kiln2/skills/kiln-author/SKILL.md) links to local chapters. The installed CLI reads its own version of these files offline. Use the first command for the index, the second for a chapter and the third to search the skills by task.

```sh
npx --no -- kiln words chapters
npx --no -- kiln words portraits
npx --no -- kiln words "face texture"
```

In a generated workspace, use `node kiln.mjs words portraits`. Over MCP, call `kiln_words` with `{"query":"portraits"}`. A direct MCP client can also use `skills/list`, request the authoring skill URI through `skills/get`, then pass a chapter URI to `resources/read`. The workspace launcher registers skill copies with the agent and keeps the `kiln_words` tool available.

## Bring an asset to Kiln 2

A good first port is a model you know well, with a dimension you can change or a joint you can move. Give your agent its 1.x program, any source textures, and a reference GLB or pictures. Keep the original project intact while you compare the two versions.

> Rebuild this asset as an editable Kiln 2 program in a separate folder. Read the old program for dimensions, named parts, materials, and moving joints. Use the Kiln 2 authoring skill and check the available functions with `kiln words`. Preserve the important parameters. Build it, inspect the GLB from the same angles as the original and test any animations and attachment points. Show me both versions and list any differences before replacing anything. Leave my 1.x files untouched.

For a direct comparison, put a copy of your old GLB in the new workspace as `original.glb`. If the new program is `post.js`, run

```sh
node kiln.mjs look post.js --against original.glb
```

Open `.kiln/post/compare.png`. Kiln draws the old model on the left and the rebuild on the right with the same camera and scale. The pixel count compares that CPU view only. Rotate the models, check the materials in the target renderer and play the clips. For files with unsupported textures or compression, use your destination viewer. After your first save you can compare another edit with `--against last` or choose an earlier save with `--against 1`.

For an interactive inspection, run `node kiln.mjs view` and open the printed local address. Switch between the original and your rebuilt revision in the list. Check both from the same angle. The viewer reads self-contained GLBs, follows new builds and shuts down after five minutes without a visitor.

For example, a 1.x post may place its metal cap at a fixed height. In the 2.0 example above, `bottom: wood.top` keeps the cap attached as the wood changes height. A 1.2 m post with a 4 cm cap should measure 1.24 m. Try `--sizes height=1.6` and check for 1.64 m.

Try one edit, like making a gate wider. Check that its hinges still line up and that it opens in your viewer. Once the first asset works there, reuse that process for the others. A rig or custom shader may need individual adjustments.

### Keep an old project running during migration

Use the 1.x package in that project if you need to rebuild the original. An unversioned install or MCP launcher can pick up Kiln 2. A project pinned to 1.x can keep running alongside your new folder.

```sh
npm install @instruktlabs/kiln@1
```

For an existing 1.x MCP connection, pin its launch command to `npx -y @instruktlabs/kiln@1 mcp`. If your client uses separate fields, set the command to `npx` and the arguments to `["-y", "@instruktlabs/kiln@1", "mcp"]`. Restart the connection after changing it.

## Inspect and export

Run these commands in a workspace containing the example above.

```sh
node kiln.mjs look post.js --from 1,0.5,1
node kiln.mjs weigh post.js
node kiln.mjs export post.js --close 2 --levels 4 --small
```

The four levels target 2, 8, 24 and 80 metres. Simple boxes retain their shape at every level. Inspect the copies in `export/` in your destination. A packed copy can require `EXT_meshopt_compression`. For an existing self-contained GLB with one uncompressed buffer, use `node kiln.mjs export model.glb --small`. This keeps the original intact. Compression savings depend on the contents of the file.

## Explore the examples

The package includes editable programs in `examples/`. Start with the farm gate or sea chest for a moving joint, the pony for a continuous surface, or `castle/house.js` for an interior. The knight study, buggy and oak show how those techniques scale up. The playable North Road knight has a separate [source program and rig](https://github.com/instruktlabs/kiln/tree/main/kiln2/scenes/north-road/rider/patterns). The castle kit and crowd programs supply the town and its people.

### Make a resident and a zombie

With 2.0.1 installed, run this from the project folder. Choose a directory without an existing `pair.glb`.

```sh
node node_modules/@instruktlabs/kiln/examples/portraits/pair.mjs
```

Open `pair.glb` in a viewer and play **Look**. Both heads turn so you can compare their eyes, jawlines and hair. The [portrait example](https://github.com/instruktlabs/kiln/tree/main/kiln2/examples/portraits) includes one source portrait and shares the face fitting, skin detail and hair code with North Road. It uses the trusted Node SDK and works offline. To edit it, copy the `portraits` and `zombies` example folders together into your project. Keep them side by side and run `node portraits/pair.mjs` from your project folder.

The [portrait chapter](https://github.com/instruktlabs/kiln/blob/main/kiln2/skills/kiln-author/references/portraits.md) explains how to fit other faces. The complete town and zombie sheets, outfits and scene controller live in the source repository.

To regenerate North Road, use the [scene build instructions](https://github.com/instruktlabs/kiln/blob/main/kiln2/scenes/north-road/README.md) in the source repository. The scene uses the built 2.0 SDK. Its controls, rendering code and picture inputs live in the repository.
