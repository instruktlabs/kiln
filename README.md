# Kiln 2.0

**Build 3D assets with your coding agent. Keep the source.** Describe a model, inspect it from several angles, then ask for a change. Your agent edits a JavaScript program. Kiln runs it locally, checks how the parts fit and exports a GLB.

[Play North Road](https://kilnstudio.tools/north-road/) · [Browse the 2.0 gallery](https://kilnstudio.tools/gallery/?made=2) · [Try the editor](https://kilnstudio.tools/kiln-2/#try) · [Read the docs](https://kilnstudio.tools/docs/)

[![A knight with a drawn sword stands beside a red buggy as zombies advance from the castle gate](assets/readme/north-road/road.jpg)](https://kilnstudio.tools/north-road/)

## North Road · Made with Kiln 2.0

Take the knight across the drawbridge, or climb into the buggy and cut through the mud. There are 36 townspeople inside the walls and 500 zombies outside. Switch to **Explore scene** to fly over the town. The scene runs in a browser with WebGPU.

On desktop, use **WASD** to move, **R** to draw your sword, **J** or **K** to strike and **E** beside the buggy to drive. Hold **Shift** to drift. On a phone, use the on-screen controls.

| [![Knight](assets/readme/north-road/knight.webp)](https://kilnstudio.tools/gallery/kiln-2/knight/) | [![Buggy](assets/readme/north-road/buggy.webp)](https://kilnstudio.tools/gallery/kiln-2/buggy/) | [![Oak](assets/readme/north-road/oak.webp)](https://kilnstudio.tools/gallery/kiln-2/oak/) | [![Castle](assets/readme/north-road/castle.webp)](https://kilnstudio.tools/gallery/kiln-2/castle/) | [![Zombies](assets/readme/north-road/zombies.webp)](https://kilnstudio.tools/gallery/kiln-2/zombies/) |
| :---: | :---: | :---: | :---: | :---: |
| [Knight](https://kilnstudio.tools/gallery/kiln-2/knight/) | [Buggy](https://kilnstudio.tools/gallery/kiln-2/buggy/) | [Oak](https://kilnstudio.tools/gallery/kiln-2/oak/) | [Castle](https://kilnstudio.tools/gallery/kiln-2/castle/) | [Zombies](https://kilnstudio.tools/gallery/kiln-2/zombies/) |

[Explore the scene source](kiln2/scenes/north-road/) · [Rebuild the knight](kiln2/scenes/north-road/rider/patterns/) · [Browse the examples](kiln2/examples/)

## Make your first asset

Start in a new folder with Node.js 22.13 or later in the 22.x line, or 23.5 or later.

```sh
npm install @instruktlabs/kiln
npx --no -- kiln words
```

[Set up your coding agent](kiln2/README.md#work-with-your-agent) or [build a fence post](kiln2/README.md#start-with-kiln-2). Try changing the height. The metal cap follows the top of the post because the program describes how the two parts fit together.

Run `npx --no -- kiln words chapters` to browse the installed guides. Try the [portrait example](kiln2/README.md#make-a-resident-and-a-zombie) to turn one face into a town resident and a zombie.

Kiln is open source and runs locally. You can use the command line, connect your agent through MCP or use the SDK.

## Bringing a 1.x asset to 2.0

**Kiln 2.0 changes the authoring API.** Your exported GLBs still work. Programs written for 1.x need to be rebuilt for 2.0. Give your agent the old source, textures and a reference GLB, then use the [migration prompt](kiln2/README.md#bring-an-asset-to-kiln-2) to recreate the asset in a separate folder. Compare the result from the same angles and try changing one parameter before switching over.

A new install gets 2.0. To keep editing the original during migration, use `@instruktlabs/kiln@1` in that project's install and MCP commands.

## Kiln 1.x archive

These scenes were made with the earlier engine. [Browse the 1.x gallery](https://kilnstudio.tools/gallery/?made=1) · [Read the 1.x docs](https://kilnstudio.tools/docs/#legacy)

| [![Meridian Sanctuary](assets/readme/meridian-sanctuary.webp)](https://holodeck.kilnstudio.tools/worlds/meridian-sanctuary/) | [![Crescent Cove](assets/readme/crescent-cove.webp)](https://holodeck.kilnstudio.tools/worlds/crescent-cove/) |
| :---: | :---: |
| [Meridian Sanctuary](https://holodeck.kilnstudio.tools/worlds/meridian-sanctuary/) | [Crescent Cove](https://holodeck.kilnstudio.tools/worlds/crescent-cove/) |

<details>
<summary>More from 1.x · Winter Mountainside Cabin and Cathedral Square</summary>

| [![Winter Mountainside Cabin](assets/readme/winter-mountainside-cabin.webp)](https://holodeck.kilnstudio.tools/worlds/winter-mountainside-cabin/) | [![Cathedral Square](assets/readme/cathedral-square.webp)](https://kilnstudio.tools/scenes/cathedral-square/) |
| :---: | :---: |
| [Winter Mountainside Cabin](https://holodeck.kilnstudio.tools/worlds/winter-mountainside-cabin/) | [Cathedral Square](https://kilnstudio.tools/scenes/cathedral-square/) |

[Watch the 1.x cabin construction film](https://kilnstudio.tools/workflow/winter-cabin/7f7f5f16317afd7d/workflow.mp4) or [see the short cut](https://raw.githubusercontent.com/instruktlabs/kiln/main/assets/readme/cabin-construction.gif).

</details>

[Earlier gallery archive](https://kilnstudio.tools/gallery/archive/) · [Changelog](CHANGELOG.md) · [Community](https://instruktlabs.com/discord/kiln) · [MIT license](LICENSE)

Kiln still receives updates. For new projects, we also recommend [Greenware](https://github.com/instruktlabs/greenware), Kiln’s successor.
