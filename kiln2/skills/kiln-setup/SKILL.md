---

name: kiln-setup
description: Set up a Kiln 2 authoring folder, connect tools to Codex or Claude, diagnose optional dependencies or check an upgrade.
---

# Set up a workspace

Check the active project and package version. Preserve an earlier workspace as a reference. Create the new folder beside it. In an empty installation directory run `npm install @instruktlabs/kiln`. Use `npx --no -- kiln new ../assets --agent codex --tools --check` to list changes. Replace codex with claude or claude,codex as needed. Review the path and remove --check to write.

Open the new folder. Run `npm install`, then `node kiln.mjs doctor`. WebGPU is optional. Use CPU output for shape review if a graphics device is unavailable. Restart the agent in this folder. Check the tool list and build a small asset. Compare the CLI and tool response folders before continuing.

An existing file marked Keep needs review. Preserve project settings and merge required settings by hand with the owner's permission. Run new with --skills --check before a refresh. Only unchanged managed copies may be refreshed. For a 1.x migration, use its source and GLB as reference in the new folder.
