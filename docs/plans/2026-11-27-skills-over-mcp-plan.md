<!-- Plan of record, approved 2026-11-28. Dated record: AGENTS.md, the code and CHANGELOG.md govern. -->

# Skills over MCP in Kiln: implementation plan

## Context

Anthropic shipped Skills over MCP as a public beta in Claude and Claude Code on 2026-11-24. It is
the open MCP Skills extension (SEP-2640, `io.modelcontextprotocol/skills`, protocol revision
2026-07-28). The owner wants Kiln to adopt it as the coming default while keeping ordinary
on-disk skills.

Owner decisions (2026-11-27/28):
- Serve all six skills.
- Setup offers a choice per workspace: skills over MCP, or skills in the workspace.
- When nobody chooses, the workspace gets workspace skills.
- Workspaces made before this release count as workspace mode, so they see no duplicates.
- Each served `SKILL.md` is also listed in `resources/list`.
- MCP-mode workspaces keep an *unregistered* `skills/` copy for `claude -p` and the Agent SDK.
- It ships on by default in 1.10.0, after a live dogfood.

Work happens on branch `feat/skills-over-mcp` in `.claude/worktrees/skills-over-mcp`
(from `origin/main` `cc917475`). Its earlier `docs/plans/2026-11-27-skills-over-mcp-plan.md`
is rewritten to match this plan.

### Research facts that shape the design

**Claude Code**
- Skills appear only on a server that negotiates **2026-07-28**; a `/mcp` page with no Protocol
  row means none.
- It probes stdio servers. If the server exits on the probe, Claude Code stops asking for
  7 days; `MCP_PROTOCOL_NEGOTIATION=auto` forces a re-probe.
- Skills are named `server:skill`, here `kiln_workspace:kiln-author-asset`.
- Supporting files are read through `ReadMcpResourceTool`.
- Limits: 100 skills per server, 100 KB per text file, 400 KB per skill.
- Not available in `claude -p`, the Agent SDK, cloud sessions, or with an API-key login.
- For `.mcp.json` servers, an `allow` rule cannot skip the load prompt.
- Changelog: 2.1.332 added it. Installed: 2.1.332.

**Spec**
- Extensions are declared in `server/discover`.
- `skills/list` and `skills/get` must return `resultType`, `ttlMs` and `cacheScope`.
- `skill://<name>/SKILL.md` uses `text/markdown`.
- Digests are `sha256:` over raw bytes; unknown URIs get `-32602`.
- `instructions` MAY point to skill URIs.

**SDK**
- `@modelcontextprotocol/server` 2.4.0, the latest, ships `ext/skills`. Usable parts:
  `SkillsExtension.load`, public frozen `.entries`, `nodeSkillFiles`, and the constants.
- `attach()` needs an `McpServer`, is `@experimental`, and forces `resources.listChanged`.
  The low-level `Server` instead accepts custom methods through
  `setRequestHandler(method, { params: <standard schema> }, handler)` in both eras.
- The SDK stamps cache fields only on spec methods, so custom handlers add
  `ttlMs`/`cacheScope` themselves when the session is modern
  (`server.getNegotiatedProtocolVersion()`).
- `extensions` is reported identically in `initialize` and `server/discover`.
- There is no public verified-read API, so Kiln reads files with `nodeSkillFiles` and checks
  size and digest against `entries` itself.

**Kiln**
- Every generated workspace config sets `KILN_WORKSPACE`; older ones derive it from
  `KILN_PROGRAM_STORE`. `src/workspace-location.ts` (imports only `node:path`) resolves the
  root, so the thin entry can read `<root>/.kiln/workspace.json` synchronously.
- Changing generated config bytes would flip existing workspaces to `update-required`
  (`mcp-engine.ts:391-399`). So the mode lives in `workspace.json`, not in env.
- `--repair` refuses option changes. Option changes go through `--upgrade`, as `progressFile`
  does.
- Kiln's `claude` harness is the only one with real support. `copilot` here is the Copilot CLI,
  not VS Code, and OpenCode's support is behind a flag that is off in releases.

## Design

### 1. Server: new `src/mcp-skills.ts`

This module has no engine import and is used by `mcp-core.ts` and `mcp-server.ts`.

**`resolveSkillDelivery(env, fs)`** runs in the entry before the server starts. The first
match wins:
1. `KILN_MCP_SKILLS=on|off`. Any other value means off, with one stderr line.
2. `localWorkspaceLocation(env)` selected by `KILN_WORKSPACE` or `KILN_PROGRAM_STORE` (never
   `cwd`; the Codex plugin's cwd is the plugin root):
   - If `<root>/.kiln/workspace.json` exists, skills are on only when it records
     `skillDelivery: "mcp"`.
   - Unreadable or malformed means off.
   - No manifest means on.
3. Otherwise on.

Skills are also off when the packaged `skills/` folder (`new URL('../skills/', import.meta.url)`)
is missing. The startup tests copy only the bundle, so they keep working.

**Catalog**
- Created lazily by a memoised `SkillsExtension.load(nodeSkillFiles(root))` on the first
  `skills/*`, skill read or `resources/list`.
- Never loaded at import or startup, so the import stays inert with empty stderr and the
  Codex one-second budget is unaffected.
- Warnings go to stderr.
- A load failure means an empty list, reported once on stderr.

**Wiring in `createKilnServer`**, used only when the `skills` option is passed:
- **Capability:** `extensions['io.modelcontextprotocol/skills'] = {}`, set in the constructor
  capabilities with no `directoryRead` and no `listChanged`, since skills are fixed per build.
- **`skills/list`:** all entries. Any `cursor` gets `-32602`.
- **`skills/get`:** looked up by canonical URI; unknown URIs get `-32602`. Both methods add
  `ttlMs: DEFINITION_TTL_MS, cacheScope: 'public'` on modern sessions only, using a
  hand-written Standard Schema params validator (no zod in the entry).
- **`resources/read`:** a `skill://` branch before the `templatePrefixes` check, following the
  pattern of the widget branch at `mcp-core.ts:310`.
  - It maps the URI to an entry file, reads it with `nodeSkillFiles`, and verifies size and
    `sha256` with `node:crypto`.
  - It returns `text` when the bytes are valid UTF-8 and `blob` otherwise.
  - mimeType is `text/markdown` for `.md`, `text/javascript` for `.js`/`.mjs`,
    `application/json` for `.json`, and otherwise `text/plain` or `application/octet-stream`.
  - Results are public and cached for a day.
- **`resources/list`:** the widget plus one entry per `SKILL.md` (`uri`, `name`, `description`,
  `text/markdown`, `size`), appended at runtime. The generated manifest and its
  exact-equality tests are untouched.

**Other server changes**
- **Instructions:** `KilnServerOptions.instructions` gets two fixed variants, each ≤700
  characters with the essentials in the first 512. The skills-on variant names
  `skill://kiln-author-asset` and the others as this server's MCP skills; the off variant is
  today's text. The current text is 692 characters, so the skills sentence is reworded to fit.
- **In-process server:** `createKilnMcpServer` (`mcp-engine.ts:329`) defaults skills off, so
  embedding surfaces don't change.
- **Dependency:** the range moves to `@modelcontextprotocol/server ^2.4.0` in `package.json`.
  The lockfile already resolves 2.4.0.

### 2. Workspaces (`scripts/create-workspace.mjs`, `workspace-project.mjs`)

**New flag:** `--skill-delivery workspace|mcp`, allowed on fresh setup, `--adopt` and
`--upgrade`.
- `--repair` and `--check` keep the recorded value.
- `mcp` is accepted only for `--harness claude`. Other harnesses are refused with a message
  naming workspace mode.

**Manifest:** records `skillDelivery: "mcp"` only for MCP mode. An absent field means
workspace mode, so existing manifests and hashes stay byte-identical. Both builders copy it
from `previous`: schema 1 at `:733-759` and schema 2 at `workspace-project.mjs:325-340`, using
the `progressFile` pattern at `:729-731`.

**MCP mode files:**
- The `skills/` copy stays.
- `.claude/skills` is not desired.
- Server config bytes do not change.

**Switching:** `--upgrade` switches modes.
- Retiring unchanged registry copies is the explicit, requested switch.
- Edited copies abort the upgrade as a conflict, with a message saying to move them first.
- The `managedFiles` name sets stay mode-independent.

**Generated text:** `workspaceGuide` (`:386-417`) and `startGuide` (`:365-384`) branch by
mode. In MCP mode they say: use `kiln_workspace:*` skills in interactive Claude Code; in
`claude -p` or the Agent SDK, read `skills/<name>/SKILL.md`. Mention the Team/Enterprise admin
toggle.

**Capability bit:** `workspaceSetupCapabilities` gets `skillDelivery: 1`.

**Plugin setup helper:** `scripts/setup-plugin-workspace.mjs` forwards `--skill-delivery`.
It refuses when the pinned engine lacks the bit, as the adoption and recovery checks do. The
`plugins/kiln-engine` bundle and its `package-provenance.json` are regenerated with
`scripts/package-local-plugin.mjs`.

### 3. Setup skill and plugins

**`skills/kiln-setup-workspace/SKILL.md`**
- For the Claude harness only, ask: "skills over MCP or skills in the workspace?"
- Default to workspace when unattended.
- State the `claude -p`/Agent SDK limit, the v2.1.332+ requirement, and the plan/admin limits.
- Describe switching through `--upgrade --skill-delivery`.
- Keep the copies in `.claude/skills/`, `.agents/skills/` and `plugins/kiln-engine/skills/`
  aligned, and keep `check:skills` limits (500 lines, 16,000 characters).

**Plugin manifests** add `KILN_MCP_SKILLS: "off"`, because each plugin already loads `skills/`:
- `.claude-plugin/plugin.json`
- `.codex-plugin/plugin.json`
- `mcp_config.json`
- the root `.mcp.json` (engine checkout; authoring happens in workspaces)

`server.json` (npx) stays on: the hand-added-server case is where MCP skills help most.

### 4. Docs

- **`docs/harnesses.md`:** a dated, measured support table, the skill registry section
  (`:300-310`), the OpenCode note that skills suppress server instructions, and the
  `MCP_PROTOCOL_NEGOTIATION=auto` tip.
- **`docs/install.md`:** `:234`, `:294-296`, `:431-445`, `:555-556`.
- **`README.md:116`.**
- **`AGENTS.md`:** a paragraph on the skill delivery boundary, plus edits at `:17-18`,
  `:28-29`, `:37-39`.
- **`CHANGELOG.md`** Unreleased.
- `docs/tools.md` should regenerate unchanged; verify that.

## Order of work (strict TDD per AGENTS.md)

### 0. Measure first-hand, no repo change

1. Run `bun install --frozen-lockfile` and `bun run build:runtime` in the worktree.
2. Make a scratch stdio server in the scratchpad: SDK `McpServer` plus `loadSkills` over a
   copy of `skills/`, in a scratch project `.mcp.json`.
3. Claude Code 2.1.332, with `MCP_PROTOCOL_NEGOTIATION=auto` and `claude --debug=mcp`, driven
   in a Terminal tab:
   - Protocol row
   - `/skills` names
   - a supporting-file read
   - a `claude -p` check, which should show none
   - also today's Kiln server: does it get a Protocol row?
4. Codex 0.172.0: does `resources/list` read `skill://` entries?
5. OpenCode 2.4.2 with `OPENCODE_FLAGS=mcp_skills`.

**Stop and report** if Claude Code shows no skills from a local stdio server.

### 1. Server tests first, then code

- **New `src/__tests__/mcp-skills.test.ts`:**
  - the resolver table (env on/off/invalid; manifest with, without and malformed
    `skillDelivery`; `KILN_PROGRAM_STORE`-derived root; cwd ignored)
  - the shipped skills load `strict: true` with zero warnings
  - budgets per text file, per skill and per server
- **`mcp-conformance.test.ts`, both eras:**
  - the capability is present
  - six entries, with digests equal to the on-disk bytes
  - `skills/get` works for each entry; an unknown URI gets `-32602`
  - reads of `SKILL.md` and a reference return the right text and mimeType
  - cache fields appear on modern sessions only
  - `resources/list` has seven entries
  - no `listChanged`
  - with `KILN_MCP_SKILLS=off`, and with an old workspace manifest: no extension, `-32601` on
    `skills/list`, and the widget-only list
- **An independent client check** with `@modelcontextprotocol/client` 2.4.0 `ext/skills`, which
  lists, gets, and reads with verification.
- **Updates to existing tests:**
  - `mcp-startup.test.ts`: `ALLOWED_ENTRY_IMPORTS` gains the `ext/skills` specifiers; a
    bundle-only copy still starts cleanly.
  - `mcp-bundle.test.ts`: the import stays inert with empty stderr, and the plugin env is
    checked.
  - `registry-contract.test.ts:51-58` and `mcp-instructions.test.ts`: both instruction
    variants.

### 2. Workspace tests, then code

- `workspace-bootstrap.test.ts`: MCP mode writes no `.claude/skills`, keeps `skills/`, records
  the field, and keeps config bytes identical; non-claude harnesses are refused.
- `workspace-upgrade.test.ts`: switching both ways, an edited-copy conflict, and a pre-release
  manifest whose spawned server (env from `.mcp.json`) serves no skills.
- `scripts/workspace-adoption.test.mjs`: the schema-2 equivalents.
- `setup-plugin-workspace` and `package-local-plugin` tests.

### 3. Setup skill and plugin manifests, then docs

### 4. Gates

Run each command and show its output:
- `bun run check:toolchain`
- `check:skills`
- `build:runtime`
- `typecheck`
- `lint`
- `test`
- `test:render-service`
- `test:coverage` (ratchet held or raised)
- the CI-mirror items: the `KILN_GLTF_EXPORTER=three` pass and the site glued-number check

Optional maintainer check, not in CI because it needs network:
`npx @modelcontextprotocol/inspector --cli node dist/mcp-server.mjs --method skills/list --verify --require-digests`.

### 5. Live dogfood

Ask the owner first; these runs spend money.

- **Claude Code interactive, Sonnet 5.5:** a fresh `--skill-delivery mcp` workspace and a
  small asset. Pass when the skills appear as `kiln_workspace:*`, the author skill and a
  reference load on demand, and the asset completes. Also check that `claude -p` in the same
  workspace follows AGENTS.md to `skills/`.
- **Codex, Sol 6.2:** a workspace-mode workspace behaves as today.

Then report, and ask about commit, push and PR.

## Verification summary

- **Protocol:** stdio conformance tests in both eras, plus the SDK-client verification test.
- **Real hosts:** phase 0 and phase 5 measurements, with Claude Code's `/mcp` Protocol row,
  `/skills` and the `--debug=mcp` log as evidence.
- **No regressions:** the full offline gate, byte-identical configs for existing workspaces,
  and the Codex dogfood.
- **Stop lines:** no push, PR, merge, release or publish without the owner's yes.
