# Kiln

[![CI](https://github.com/instruktlabs/kiln/actions/workflows/ci.yml/badge.svg)](https://github.com/instruktlabs/kiln/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@instruktlabs/kiln)](https://www.npmjs.com/package/@instruktlabs/kiln)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Discord](https://img.shields.io/badge/Discord-Join%20the%20community-5865F2?logo=discord&logoColor=white)](https://discord.gg/fSWVbMdQXK)

**Build and revise 3D assets with your coding agent.** Kiln runs your JavaScript locally, checks how the parts fit and exports a GLB. Keep the program to change the model later.

[Play North Road](https://kilnstudio.tools/north-road/) · [Explore the five models](https://kilnstudio.tools/gallery/?made=2) · [Try the editor](https://kilnstudio.tools/kiln-2/#try)

## Start with Kiln 2.0

Start in a new folder with Node.js 22.13 or later in the 22.x line, or 23.5 or later.

```sh
npm install @instruktlabs/kiln
npx --no -- kiln words
```

[Build your first asset](kiln2/README.md) or [regenerate North Road from its programs](kiln2/scenes/north-road/README.md).

> [!IMPORTANT]
> **Moving from 1.x?** Your exported GLBs still work. Kiln 2 uses a new API and cannot run 1.x programs directly. Give your agent the original source, textures and an exported model, then use the [rebuild prompt](kiln2/README.md#bring-an-asset-to-kiln-2) to recreate an editable version in a separate folder. Compare both versions and try one change before switching over.
>
> If you need to rebuild the original during migration, pin that workspace to `@instruktlabs/kiln@1`, including its MCP launcher.

For new projects we also recommend [Greenware](https://github.com/instruktlabs/greenware), Kiln’s successor. Kiln still receives updates.

## Kiln 1.x archive

The following showcase and guides use the earlier engine. [Browse the 1.x gallery](https://kilnstudio.tools/gallery/?made=1) or [open the archived docs](https://kilnstudio.tools/docs/#legacy).

## Made with Kiln

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://holodeck.kilnstudio.tools/worlds/meridian-sanctuary/"><img src="https://raw.githubusercontent.com/instruktlabs/kiln/main/assets/readme/meridian-sanctuary.webp" alt="A marble causeway between mirror pools leading to Meridian Sanctuary's gate tower"></a><br>
      <a href="https://holodeck.kilnstudio.tools/worlds/meridian-sanctuary/"><strong>Meridian Sanctuary</strong></a>
    </td>
    <td width="50%" align="center">
      <a href="https://holodeck.kilnstudio.tools/worlds/crescent-cove/"><img src="https://raw.githubusercontent.com/instruktlabs/kiln/main/assets/readme/crescent-cove.webp" alt="The canopied Cove seat among palms overlooking Crescent Cove's lagoon"></a><br>
      <a href="https://holodeck.kilnstudio.tools/worlds/crescent-cove/"><strong>Crescent Cove</strong></a>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="https://holodeck.kilnstudio.tools/worlds/winter-mountainside-cabin/"><img src="https://raw.githubusercontent.com/instruktlabs/kiln/main/assets/readme/winter-mountainside-cabin.webp" alt="The timber cabin with its glazed gable, deck and stair among snow-covered firs and spruces"></a><br>
      <a href="https://holodeck.kilnstudio.tools/worlds/winter-mountainside-cabin/"><strong>Winter Mountainside Cabin</strong></a>
    </td>
    <td width="50%" align="center">
      <a href="https://kilnstudio.tools/scenes/cathedral-square/"><img src="https://raw.githubusercontent.com/instruktlabs/kiln/main/assets/readme/cathedral-square.webp" alt="The Gothic cathedral above its town square, surrounded by rows of stone and timber houses"></a><br>
      <a href="https://kilnstudio.tools/scenes/cathedral-square/"><strong>Cathedral Square</strong></a>
    </td>
  </tr>
</table>

Meridian Sanctuary, Crescent Cove and Winter Mountainside Cabin are walkable
Holodeck worlds built with editable Kiln assets. In Kiln's Cathedral Square scene,
walk from the town square into the nave, through stained-glass light and past
the candlelit altar to the rear chapels.

Editable assets: [Meridian (53)](https://kilnstudio.tools/packs/holodeck/meridian-sanctuary/) ·
[Crescent Cove (49)](https://kilnstudio.tools/packs/holodeck/crescent-cove/) ·
[Winter Cabin (56)](https://kilnstudio.tools/packs/holodeck/winter-mountainside-cabin/) ·
[Cathedral Square (22)](https://kilnstudio.tools/packs/cathedral-square/).

[Explore all Kiln scenes](https://kilnstudio.tools/scenes/), including
[Golden Gate](https://kilnstudio.tools/scenes/golden-gate/), or visit
[the full Holodeck world list](https://holodeck.kilnstudio.tools/#scenes).
To make your own, see
[text to 3D with your coding agent](https://kilnstudio.tools/text-to-3d/): a walking mech and a cathedral, prompt to GLB.
Scene code and asset content retain their own licences; each pack records its scope.

## From asset to scene

Watch one editable timber wall become part of a cabin kit. The short cut follows
the saved Kiln models through shell assembly, furnishing and the loft staircase,
then shows the finished cabin in its snowy Holodeck world.

[![A timber wall and cabin kit assembling, the kitchen and loft being furnished, then the finished snowy Holodeck world](https://raw.githubusercontent.com/instruktlabs/kiln/main/assets/readme/cabin-construction.gif)](https://kilnstudio.tools/workflow/winter-cabin/7f7f5f16317afd7d/workflow.mp4)

The [full construction film](https://kilnstudio.tools/workflow/winter-cabin/7f7f5f16317afd7d/workflow.mp4) shows the
WebGPU assembly and the finished world.

## Used in live games

I build Sheepdog Sim, OBJEKT 62 and ski sim alongside Kiln, and use these games
to test Kiln-authored assets in real gameplay.

| Sheepdog Sim | OBJEKT 62 | ski sim |
| --- | --- | --- |
| [![The sheepdog facing a fenced pen, with the farmhouse, red barn and trees behind it](site/src/assets/live-games/sheepdog-sim.webp)](https://sheepdogsim.com/) | [![A survey rifle in the foreground, VESTNIK at its berth and the Auger rising behind Outpost Dom with both drills visible](site/src/assets/live-games/objekt62.webp)](https://objekt62.com/) | [![A skier grinding sideways beside a lit chalet, with pines, trail lights and a chairlift in the background](site/src/assets/live-games/ski-sim-village.webp)](https://skisim.app/) |

Sheepdog Sim's [source](https://github.com/matthew-kissinger/sds) shows how its
Kiln-authored buildings, fencing and trees fit into a working game. OBJEKT 62 uses
Kiln for weapons, vehicles and outpost modules; ski sim uses it for skiers,
vegetation, village buildings and park equipment.

## Community and hosted access

[Join the Kiln Discord](https://discord.gg/fSWVbMdQXK) to share assets, get help,
and request hosted access. [Hosted Kiln](https://kiln.instruktlabs.com/) is open
as a free, invite-only introductory service, with ten accounts sharing an
allowance of 200 native requests per month. Ask in `#request-access` or message
`matt_941`; individual Kiln codes are sent privately as capacity allows.
Joining Discord does not automatically grant hosted access. Local Kiln remains
free, open source and account-free.

## Install Kiln 1.x

Use Node.js 22 or 24 LTS and npm. See [supported versions and platforms](docs/install.md)
for the complete compatibility range. Bun is only needed to work on Kiln itself.

```sh
mkdir kiln-install
cd kiln-install
npm init -y
npm install @instruktlabs/kiln@1
npx --offline --no -- kiln-init ../my-assets --harness codex
cd ../my-assets
```

Open your coding agent in `my-assets` and follow `START.md`. Choose `claude`,
`codex`, `opencode`, `agy`, `hermes`, `copilot` or `cursor-agent` for `--harness`.
Setup creates project-local instructions, skills, launchers and a `kiln_workspace`
MCP connection. For Claude Code the skills are registered on disk unless you choose
`--skill-delivery mcp`, which has that server serve them over MCP instead (Claude Code
2.1.332 or later, signed in with a Claude plan). An agent doing this setup for you should
follow the `kiln-setup-workspace` skill in `skills/`, which asks that question. Keep this
authoring workspace separate from the engine installation.

Then ask your agent for an asset:

> Create a low-poly camping lantern with a carry handle. Review it from several
> angles, refine any problems, and save the editable source and a GLB.

For an **existing project**, Kiln 1.1+ supports a preview followed by adoption:

```sh
# Run from kiln-install; replace the path and harness for your project.
npx --offline --no -- kiln-init /absolute/path/to/my-project --adopt --harness codex --check
npx --offline --no -- kiln-init /absolute/path/to/my-project --adopt --harness codex
```

The preview writes nothing and exits 1 when changes are needed. Adoption preserves
existing instructions and unrelated configuration, and reports conflicts before
overwriting files. See [installation and upgrades](docs/install.md) for version
availability, additional agents, repairs and plugin setup.

## What you can do

| Task | Kiln provides |
| --- | --- |
| Author and refine | Geometry helpers, named parts, immutable source revisions and anchored edits |
| Vary | Declared parameters: one source builds other sizes, counts, options and colours |
| Inspect | Multi-view renders, measurements and image-independent structural QA |
| Save and reuse | A local asset library, revision history, portable source/GLB exports and STL/3MF print files for closed solids |
| Review together | A local dashboard with materials, optional projects and Live Review |
| Integrate | Shared CLI/MCP tools and compiled ESM with TypeScript declarations |

Projects are optional. A single asset needs no pack, project record or hosted account.
Use [Discovery](docs/tools.md) to find helpers rather than guessing API names.

A program can [declare parameters](docs/programs.md#declared-parameters) with
`defineParams`. The saved GLB is the default build, and `kiln render asset.kiln.js --sweep`
builds each parameter at its extremes and reports what an exported file can carry without
a rebuild: a colour, an option that shows or hides parts, a preset of colours and, with
`kiln export --profile runtime --carry-shapes`, a size that moves in straight lines.
Every other value is another build from the same source.

A build also warns when faces of two parts lie on one plane and would flicker
(`FLUSH_FACES`), with the place and the direction to move one of them.

CPU rendering works without a GPU and is useful for geometry review. Material-faithful
views use the optional local render service; texture and metallic appearance must be
checked against the reported fidelity. See [rendering and materials](docs/rendering.md).
Experimental implicit modeling and the alternative Three.js exporter are opt-in;
their [stability boundaries](docs/sdk.md#stability-in-1x) are documented separately.

## CLI and SDK

The package installs three commands: `kiln`, `kiln-init` and `kiln-mcp`.
For a command available throughout your terminal, install it globally:

```sh
npm install -g @instruktlabs/kiln@1
kiln discover --capabilities --json
kiln render my-asset.kiln.js --out my-asset.glb --views sheet.png
```

KTX2 texture compression for the three.js runtime export (`export --target three --ktx2`)
uses an optional peer that Kiln does not install or bundle. Add it to the same installation
when you need it: `npm install ktx2-encoder@0.6.0`. It is MIT-licensed and ships its own
notice for the bundled Basis Universal encoder (Apache-2.0); see
[KTX2 textures](docs/export-profiles.md#ktx2-textures).

With a project-local installation, use `npx --no -- kiln discover --capabilities --json`
from that project. The [CLI installation guide](docs/install.md#run-the-cli) covers PATH
and the equivalent `npm exec` command.

Inside a generated authoring workspace, use its launcher to match the MCP server's
Kiln installation, Node version and source store:

```sh
node kiln.mjs discover --capabilities --json
node kiln.mjs render my-asset.kiln.js --out my-asset.glb --views sheet.png
node kiln.mjs view
```

The SDK is available as `@instruktlabs/kiln` and documented subpaths.
Read the [SDK guide](docs/sdk.md) for imports and host interfaces, and the
[tool reference](docs/tools.md) for MCP schemas. Local Claude Code and Codex
[plugins](docs/install.md#local-claude-code-and-codex-plugins) use the same workspace
setup. Other MCP clients can connect directly. The [isolation notes](docs/isolation.md)
state where authored programs run and what contains them.

[ChatGPT](docs/chatgpt.md) uses a separate remote-connection setup.
[Hosted Kiln](https://kiln.instruktlabs.com/) is a remote MCP server at
`https://kiln.instruktlabs.com/mcp`, open by invitation (see
[Community and hosted access](#community-and-hosted-access)); it signs in through
OAuth with Google or GitHub. Vendor directory listings are not available yet.

## Work on Kiln

For 2.0, work in [kiln2/](kiln2/) and run `bun install --frozen-lockfile`, `bun run typecheck`, `bun run lint` and `bun run test` there. The root package maintains 1.x.

For 1.x engine development, use the [pinned toolchain](toolchain.json):

```sh
git clone --filter=blob:none https://github.com/instruktlabs/kiln
cd kiln
bun install --frozen-lockfile
bun run build:runtime
node scripts/example-archive.mjs --fetch
bun run typecheck
bun run test
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the complete checks, package builds and
bug-report guidance, and [AGENTS.md](AGENTS.md) when changing the engine with an agent.
Author assets in a separate workspace. Large scene downloads are optional and are
not fetched by cloning the repository.

Kiln is maintained by [Instrukt Labs](https://github.com/instruktlabs) and released
under the [MIT license](LICENSE). Downloaded asset packs carry their own licenses.
