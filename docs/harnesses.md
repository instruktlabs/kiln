# Headless harnesses

Seven coding-agent CLIs can drive Kiln unattended. This is the operational reference for
keeping exactly one install of each, invoking them headlessly, and running the repeatable
checks. For what a dispatch run *is*, see [headless asset generation](https://github.com/instruktlabs/kiln/blob/main/docs/dispatch.md); for how
to compare runs fairly, see the `kiln-batch-dispatch` skill; for dated results, see
[harness checks](https://github.com/instruktlabs/kiln/blob/main/docs/dogfooding.md).

The registry of record is [scripts/harness.mjs](https://github.com/instruktlabs/kiln/blob/main/scripts/harness.mjs). Every flag below is
there with the diagnosis that put it there. When the two disagree, that file is right.

**September 23 qualification note:** OpenCode dispatch now targets V2 using the
process working directory and a private server. Actual V2 CLI/MCP authorings and
requested edits have completed with frozen checkout runtimes: 36 main authorings
and 12 held-outs, each with two edits. Native13 also completed generation and two
refinements through the official Google adapter. These are bounded checkout
results; asset-quality defects, broader provider/platform support and installed
qualification remain explicit. See the [native trace audit](https://github.com/instruktlabs/kiln/blob/main/docs/reviews/2026-09-23-native-trace-audit.md),
[campaign and trace review](https://github.com/instruktlabs/kiln/blob/main/docs/reviews/2026-09-22-opencode-main-campaign.md) and
[migration receipt](https://github.com/instruktlabs/kiln/blob/main/docs/reviews/2026-09-22-linux-and-opencode-v2.md).
Cline CLI 3.0.64 is an additional experimental route: Kiln CLI plus native image-file
loading completed a correction, but Cline's MCP adapter serializes image results
as text before inference. Do not treat those MCP results as visual review or
increase text limits to carry base64. See the
[reproduction and supported route](https://github.com/instruktlabs/kiln/blob/main/docs/reviews/2026-09-22-cline-image-qualification.md).
OpenCode 2.0.14 preserves standard MCP images in captured provider requests.
OpenCode 2.2.0 does too, both in default Code Mode (`execute` calling
`tools.kiln_workspace.kiln_render`) and with per-server `codemode: false`. A loopback
Responses API mock received the Kiln PNG as `input_image` inside `function_call_output`,
byte-identical in both modes. In 2.2.0 `--format json` output the image is at
`part.state.metadata.content`; there is no `state.attachments` field.
Hermes 0.21.4 preserves MCP images as cached files; its vision tool can load them
for the main model when that route supports images. Activated Cline VS Code 4.1.20
tests preserve MCP images in Legacy and reproduce the CLI defect in Next/SDK.
The shared SDK conversion is implicated, not every Cline implementation. See the
[cross-harness evidence and limits](https://github.com/instruktlabs/kiln/blob/main/docs/reviews/2026-09-22-mcp-image-cross-harness.md).

## Cline CLI and Next: image review

Cline CLI 3.0.64 and VS Code 4.1.20 Next/SDK lose MCP image typing before the
model request. Track [Cline #14421](https://github.com/cline/cline/issues/14421).
The tested Legacy extension preserves MCP images. Retest a future upstream fix
with the retained reproduction before treating the affected path as qualified.

For the affected clients, explicitly use Kiln's CLI for image-producing operations,
then load the resulting PNG with Cline's native image reader (`read_files` in the
tested CLI/Next implementation). In an existing Kiln asset workspace:

```sh
node kiln.mjs render asset.kiln.js --out asset.glb --views asset.png --render gpu --json
```

Ask Cline to read `asset.png` as an image before evaluating it. Read the command's
`viewFidelity` receipt as well: GPU material fidelity and successful image delivery
are separate checks. A shell command that prints PNG/base64 data is not image
loading. CPU views remain useful for geometry but cannot confirm textured materials.

MCP can still provide Discovery, source access, edits and saves. When combining it
with CLI rendering, use the same workspace, installation, source/program revision
and requirements binding. The CLI writes the PNG on the client machine even when
the GPU renderer is remote. This workflow uses existing interfaces; Kiln has no
Cline-specific response envelope, automatic client detection or silent fallback.
No `--harness cline` bootstrap option is currently provided.

## Shared tools versus the built-in agent

For your own harness and model, use the generated workspace's CLI/MCP setup and
shared skills. Strands is optional and adds no context to that workflow. Its
`kiln-native-workflow` skill is registered only inside Kiln's built-in agent;
workspace setup never installs it. Do not copy that skill or its `kiln_finish`
protocol into an external harness. See [native workflow boundaries](runtime.md#optional-native-strands-workflow)
when explicitly choosing built-in generation instead.

## One owner per tool

The thing that makes updates flaky is not a missing package manager. It is two owners of one
binary.

Measured on the development machine: `codex` existed three times -- a root-owned
`sudo npm -g` install at `/usr/bin/codex` (0.153.4), an orphaned copy in an inactive nvm tree
(0.139.0), and a current one in the user prefix. `codex doctor` reported `PATH entries (5)`.
A shell wrapper pinned the oldest of them, so `npm i -g` upgraded a binary that never ran.

Every CLI here ships its own updater. Use it, and keep one install per tool.

| harness | canonical install | upgrade | install family |
| --- | --- | --- | --- |
| agy | Antigravity installer | `agy update` | vendor self-updater |
| claude | `curl -fsSL https://claude.ai/install.sh \| bash` | `claude update` | vendor self-updater |
| opencode | `curl -fsSL https://opencode.ai/install \| bash` | `opencode upgrade` | vendor self-updater |
| cursor-agent | `curl https://cursor.com/install -fsS \| bash` | `cursor-agent update` | vendor self-updater |
| codex | `curl -fsSL https://chatgpt.com/codex/install.sh \| sh`, or `npm i -g @openai/codex` | `codex update` | either; it detects which |
| copilot | `npm i -g @github/copilot`, or brew/winget/install script | `copilot update` | either |
| hermes | `git clone` + venv | `hermes update` | git checkout |

Two notes worth keeping:

- **npm and a self-updater can coexist, but only one of them.** `codex doctor` prints
  `install method` and `managed by npm: yes|no`, then adapts `codex update` to match. An
  npm install in a single prefix is therefore fine. Two npm installs in two prefixes is not.
- **`codex doctor` is the only self-diagnosing harness here.** Run it first when codex
  misbehaves; it reports install consistency, PATH duplicates, auth, and disk.

## Headless invocation

Verified against the versions in the footer. The traps are not stylistic -- each one fails
*before* the model reads the brief, and most fail silently.

| harness | non-interactive | prompt position | unattended tool grant | working directory |
| --- | --- | --- | --- | --- |
| agy | `--print=TEXT` | **attached to the flag** | print mode | `--add-dir` |
| claude | `-p` then `TEXT` | positional; `-p` selects print mode | `--permission-mode acceptEdits` + `--allowedTools`; `--mcp-config` + `--strict-mcp-config` | `--add-dir` |
| codex | `exec TEXT` | positional after `exec` | `--approve-for-me` | `--cd` |
| opencode | `run --standalone TEXT` | positional | `--auto` | `PWD`, then process CWD |
| copilot | `-p TEXT` | flag value | `--allow-all-tools` | `-C` and `--add-dir` |
| cursor-agent | `-p` then `TEXT` | **positional; `-p` is a boolean** | `--force --approve-mcps --trust` | `--workspace` |
| hermes | `-z TEXT` | flag value | none; `-z` resolves prompts | process CWD only |

The ones that cost real time:

- **agy `--print` takes the next argument as its prompt.** Write `--print=TEXT`, or end the
  command with `--print TEXT`; with a space and another flag after `--print`, Go's flag
  package reads that flag as the prompt and ignores what you typed.
- **cursor-agent needs three separate grants.** `--force` allows tool calls, `--approve-mcps`
  approves the server, `--trust` accepts the workspace. An unapproved MCP server is gated
  independently of tool permission, so `--force` alone leaves the Kiln tools unreachable.
- **copilot's `--allow-all-tools` is required, not hardening.** Its own help says so. Without
  it a `-p` run has no terminal to prompt on and stops at the first tool.
- **`codex exec` pins the approval policy to `never`,** under which an MCP call is not asked
  about, it is refused. `--approve-for-me` is the flag that both selects a workspace-write
  sandbox and moves approval to `on-request`. The workspace's `codex.mjs` adds it to a new run
  unless you pass `--sandbox`; `exec resume` has no such flag. Codex 0.170.0 also appends piped
  stdin to the prompt, so close stdin for a headless run.
- **Claude Code `-p` ignores an untrusted directory's `.mcp.json` and `.claude/settings.json`.**
  A dispatch sandbox or fresh workspace is untrusted, so the server and the tool grant both go
  on the command line. Without `--strict-mcp-config` a user-level Kiln registration can serve a
  different checkout; with no Kiln server at all, 2.1.322 answered a dispatch in 17 s without a
  tool call.
- **Disable other Kiln servers for Codex.** A user-level `kiln` in `codex mcp list` runs the
  checkout it names, beside the workspace's `kiln_workspace`. `-c mcp_servers.NAME.enabled=false`
  turns it off for one run; `scripts/harness.mjs` does that for every enabled Kiln server it finds.
  A dispatch sandbox is a `create-workspace.mjs` workspace for its harness, served by this
  checkout's `dist/`, so run `bun run build:runtime` first.
- **OpenCode 2.2 reads `PWD` before the process working directory.** `opencode run` uses
  `process.env.PWD ?? process.cwd()`, and POSIX shells and Git Bash export `PWD`. A launcher
  that sets only `cwd` sends OpenCode to the caller's directory: it skips the workspace's
  `opencode.json`, so the model never sees the Kiln tools. `scripts/harness.mjs` sets `PWD` to
  the child's working directory; set it yourself when you launch OpenCode another way.
- **A bare temp directory is not a trusted directory.** codex needs `--skip-git-repo-check`;
  cursor-agent needs `--trust`.
- **An older Claude Code does not know newer model ids.** On 29 September 2026 a driver's
  pinned Claude Code 2.1.280 rejected the 5.5 models that 2.1.284 accepted. A driver that
  installs its own copy must pin a release that knows the requested model; one short
  `smoke:harness` turn shows the refusal before a batch spends time.

## OpenCode V2 storage and completion

`run --standalone` gives the command a private server; `XDG_CONFIG_HOME` selects
configuration. Neither alone isolates the persistent session database. OpenCode
documents `XDG_DATA_HOME` and `OPENCODE_DB` as database-location controls, and stores
provider sign-ins in that database too. Use a separately prepared data location
for concurrent independent servers or nested headless authors. Verify model access
there first; do not copy credentials or silently switch providers to make it work.
[OpenCode V2 provider storage](https://dev.opencode.ai/v2/docs/cli/providers/#storage).

In the October 13 Windows trials, an OpenCode 2.0.14 client reported a provider
reasoning-item error after server-restart notices while descendant work continued.
This does not establish the restart's root cause. Retain the client exit, native
session outcome and child-process results separately. Before retrying, check the
actual processes and saved outputs; a disconnected client is not a stopped author.
Export native sessions after they become idle so evidence collection does not
start another server against an active database.

## Long-running sessions and compaction

Keep automatic compaction enabled. It is a normal continuation boundary, not a reason for a
headless run to stop. Before that boundary -- or simply after every meaningful asset revision --
have the agent update `KILN_PROGRESS.md` with the active goal, current `programRef`, files changed,
validation and render results, unresolved errors, and the exact next action. The generated
workspace `AGENTS.md` carries this instruction so it survives every harness's summary mechanism.

The handoff defaults to `KILN_PROGRESS.md` at the workspace root. A host whose edit permissions
are scoped to one folder should place it inside an editable folder at setup:
`kiln-init <workspace> --progress-file src/KILN_PROGRESS.md`. The path is workspace-relative,
ends in `.md` and cannot be absolute, contain `..`, or name `AGENTS.md`, `START.md`, `.kiln/` or
a skills folder. Setup records it in `.kiln/workspace.json` and names it in `AGENTS.md` and
`START.md`; `--check`, `--upgrade` and `--repair` keep it, so it is never a conflicting edit.
`--upgrade --progress-file PATH` moves an existing workspace's handoff. Do not edit the guide to
move it: a local edit becomes a conflict the next time an upgrade changes the guide.

`333000` tokens is a useful **large-context evaluation ceiling**, not a portable default. Apply it
only after confirming that the selected model exposes more than 333k usable context. A 128k or 200k
route needs its native lower trigger. When the window is unknown, leave the harness default alone.
Do not set a fake `model_context_window` merely to make a threshold fit.

| harness | default and manual behavior | public control | safe headless policy |
| --- | --- | --- | --- |
| claude | automatic; interactive `/compact` | Claude Code 2.1.269 exposes `--autocompact auto` or `--autocompact 100k` through `1M` | use `--autocompact 333k` only for a confirmed larger window; otherwise `auto` |
| codex | automatic model default; interactive `/compact` | `model_auto_compact_token_limit`; scope is `total` (default) or `body_after_prefix` | use the per-run overrides below for a confirmed larger window; otherwise omit both |
| hermes | automatic at the lower of its ratio and absolute thresholds; `/compress` is manual | `compression.threshold`, `compression.threshold_tokens`, and `compression.target_ratio` in `config.yaml` | `compression.threshold_tokens: 333000` is a no-later-than ceiling, but Kiln never edits the user-global Hermes config |
| opencode | automatic by default; interactive `/compact` (`/summarize` alias) | v1 exposes `compaction.auto`, `compaction.prune`, and `compaction.reserved`, not a portable absolute trigger | retain native automatic compaction; do not set `OPENCODE_DISABLE_AUTOCOMPACT` |
| copilot | automatic background compaction starts around 80%; the CLI waits for it near 95%; `/compact` is manual | no public Copilot CLI threshold setting; `--context` selects a window tier, not its trigger | retain native automatic compaction |
| cursor-agent | automatically summarizes near a full context; `/summarize` is canonical and `/compress` is its alias | no public threshold override; `preCompact` hooks observe rather than replace it | retain native automatic compaction |
| agy | public CLI documentation exposes context inspection, but not the trigger or summary policy | no supported compaction setting or command found | treat it as opaque, retain native behavior, and rely on the progress note |

Codex's supported one-run spelling is:

```sh
codex exec \
  -c model_auto_compact_token_limit=333000 \
  -c 'model_auto_compact_token_limit_scope="total"' \
  YOUR_PROMPT
```

Hermes's equivalent persistent configuration is:

```yaml
compression:
  enabled: true
  threshold_tokens: 333000
```

The Hermes ratio threshold still wins when it is lower. Because `config.yaml` also belongs to the
operator's provider and credential profile, generated Kiln launchers explain this setting but do
not mutate it.

The controls above were checked against the versions in the footer and their vendor documentation:
[Claude Code CLI](https://code.claude.com/docs/en/cli-usage),
[Codex configuration](https://developers.openai.com/codex/config-reference),
[Hermes configuration](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/configuration.md),
[OpenCode configuration](https://dev.opencode.ai/docs/config/),
[Copilot context management](https://docs.github.com/en/copilot/concepts/agents/copilot-cli/context-management),
[Cursor summarization](https://docs.cursor.com/en/agent/chat/summarization), and
[Antigravity CLI](https://antigravity.google/docs/cli-reference?app=cli). An absent control is
recorded as absent or opaque rather than inferred from another harness.

## Where each harness reads MCP config

`create-workspace.mjs` writes the spelling the chosen harness actually reads. The filenames
overlap; the contents do not.

| harness | workspace config | shape |
| --- | --- | --- |
| claude | `.mcp.json` | `mcpServers.<name>` |
| copilot | `.mcp.json` | `mcpServers.<name>` with `type: "local"` and `tools: ["*"]` |
| cursor-agent | `.cursor/mcp.json` | `mcpServers.<name>` |
| agy | `.agents/mcp_config.json` | `mcpServers.<name>` |
| codex | `.codex/config.toml`, read only once `$CODEX_HOME/config.toml` marks the project trusted | the same values as per-invocation `-c mcp_servers.<name>.…` from `codex.mjs`, so no trust entry is needed |
| opencode | `opencode.json` | `mcp.<name>` with `type: "local"` and `command` as an array |
| hermes | **none** -- config is `$HERMES_HOME`-rooted | one user-level `hermes mcp add`; the workspace supplies `--in` and the program store |

**Codex reads a project's `.codex/config.toml` only for a trusted project, and Hermes has no
project-local configuration at all.** Measured on Codex 0.160.0 under an empty `$CODEX_HOME`
(2026-10-01): `codex mcp list` from a directory holding `.codex/config.toml` lists nothing until
the home's `config.toml` carries `[projects."<path>"] trust_level = "trusted"`, and lists the
server after it. Everything else Codex reads is `$CODEX_HOME`-rooted: `-c` overrides
`~/.codex/config.toml`, `-p <name>` layers `$CODEX_HOME/<name>.config.toml`, and `-C`/`--cd`
changes the working directory. Hermes reads only `$HERMES_HOME`, and `hermes mcp add` has no
scope flag -- confirmed against upstream HEAD, not just the installed build.

So a workspace configures them **per invocation**, through a generated launcher. Codex takes
nested TOML overrides, which is complete without a trust entry: the server is registered for
that run and nothing is written, so `$CODEX_HOME` keeps its configuration and its
authentication; the generated `.codex/config.toml` carries the same values for a reader and
for a project the user chooses to trust. Hermes
has no equivalent for MCP servers, so registering the server is one user-level command that
`START.md` prints; the launcher still supplies the project directory and retargets the program
store through the environment, so one registration serves every workspace.

The rule both follow, and the one to apply to the next harness like them: **a workspace may add
configuration to an invocation, but it must not replace the home that holds credentials.**
Redirecting `HERMES_HOME` at a workspace is what broke hermes -- that single variable resolves
the config path *and* the `.env` path, and `hermes config path` / `hermes config env-path`
report them separately, which is how to check any harness for the same trap.

Two flag notes that cost a run each. Hermes' `--skills` takes skill *names* resolved against
configured sources, not a directory; a path fails the whole run with `Unknown skill(s)`.
And `--ignore-rules` suppresses the workspace's own `AGENTS.md` along with user-level rules,
so it is opt-in rather than part of the documented command.

Copilot and Claude Code read the same *filename* and not the same *contents*: `copilot mcp
add` writes `type: "local"` plus an explicit tool filter where Claude writes `type: "stdio"`
and no filter. The generated Copilot config is the one Copilot's own CLI produced, because a
config a harness cannot read does not announce itself -- the agent simply answers as though
the tools were never mentioned.

**A server named `kiln` may be a different installation, and there is now a way to check.**
Two on one development machine: `~/.cursor/mcp.json` named `kiln` and pointed at an extracted
0.6.0 package -- present, not a git checkout -- while the checkout beside it was 0.7.0; and
`~/.codex/cache/codex_apps_tools/` held a cached `kiln_local` tool namespace. Both were local
leftovers rather than anything this repository ships, but both answer tool calls without
announcing what they are.

Call `kiln_discover` with `{ capabilities: true }` and compare `capabilities.engine` --
`version` and `installUrl` -- against `runtime` in `.kiln/workspace.json`, and
`execution.buildIdentity` against its `buildIdentity` ([identities](runtime.md#what-a-build-identity-covers)). Workspaces also
register under their own `kiln_workspace` name. Report a mismatch rather than silently
substituting it.

A workspace carries one skill registry, the directory its harness reads, beside the maintained
`skills/`. Measured in the installed binaries on 2026-10-01: Claude Code 2.1.287 names
`.claude/skills` (and `.agents/skills`, so a workspace that carried both registered every
skill twice); Codex 0.160.0 names `.agents/skills` and `.codex/skills`; Agy 1.2.14 names
`.agents/skills`; OpenCode 2.0.14 names only the `skills.paths` key, which its generated
`opencode.json` points at `skills/`. A Claude workspace set up with `--skill-delivery mcp`
carries no registry: its `kiln_workspace` server serves the skills over MCP (see
[Skills over MCP](#skills-over-mcp)), and `skills/` stays as an unregistered copy for
`claude -p` and the Agent SDK. Documented rather than measured here: `copilot skill
--help` lists `.github/skills/`, `.agents/skills/` and `.claude/skills/`, and Cursor's project
skill paths are `.agents/skills/` and `.cursor/skills/` with `.claude/skills/` supported as
legacy, so both get `.agents/skills/`. cursor-agent additionally applies a project-root
`AGENTS.md` as a rule, alongside `.cursor/rules/`. `kiln-init --check` reports the second
registry a 0.9 workspace carried as `retired`, and `--upgrade` removes it when unchanged.

Claude Code 2.1.287 loads `AGENTS.md` as project instructions only where the project has no
`CLAUDE.md`; its `instructionFiles` setting can load `CLAUDE.md` alone or both, and in the
both-files mode "a file CLAUDE.md already imports or links to is not loaded twice" (the
binary's own description). So the generated `CLAUDE.md` is the one-line import `@AGENTS.md`:
one copy of the guide in context under every setting.

## Protocol revisions and each harness's switch

The stdio server serves three revisions of the protocol: **2026-07-28**, which has no
handshake and carries the protocol version and client capabilities in every request's
`_meta`, and the two handshake revisions **2025-11-25** and **2025-06-18**, opened with
`initialize`. The library decides the era from the opening message; Kiln adds one rule of
its own: a request that carries neither a protocol version nor a preceding `initialize` is
answered `-32602` with both ways in, rather than being served as a 2025 session.
`src/__tests__/mcp-conformance.test.ts` drives the built bundle with raw JSON-RPC under all
three and is part of `bun run test`.

Generated workspaces leave each harness on its default. Where a harness has a switch, the
after-fix sessions of the v1 readiness cycle run it with the switch on:

| harness | default | switch to 2026-07-28 |
| --- | --- | --- |
| Claude Code 2.1.287 | `initialize` at 2025-11-25 | `MCP_PROTOCOL_NEGOTIATION=auto` and `MCP_SDK_GENERATION=v2` in the environment |
| Codex 0.159.3 | `initialize` at 2025-06-18 | `-c features.mcp_2026_07_28=true` and `CODEX_MCP_PROTOCOL_VERSION=2026-07-28` |
| OpenCode 2.0.14 | `legacy` | per server, `protocol: "2026-07-28"` (or `auto`) in `opencode.json` |
| Antigravity 1.2.14 | 2026-07-28 | none needed |

Under 2026-07-28 the definition answers are cacheable: `server/discover`, `tools/list`,
`resources/list`, `resources/templates/list` and the viewer page read are `public` with a
one-day `ttlMs`, because they are fixed for a build and a new build restarts the process;
asset and project reads are `private` with `ttlMs: 0`. No `listChanged` is advertised, so a
`subscriptions/listen` acknowledges no list-changed notifications.

The entry answers these before it loads the engine: `dist/mcp-server.mjs` carries the
protocol library and a generated manifest of the definitions, and loads
`dist/mcp-engine.mjs` on the first call that needs it. Codex gives an optional server one
second before it goes on without its tools; 0.9.0 took 1.1 to 1.7 s to the first answer and
lost the race, and the thin entry answers in about a quarter of a second after process start.

## Skills over MCP

The stdio server can serve the packaged skills over MCP: the Skills extension
(`io.modelcontextprotocol/skills`, SEP-2640) with `skills/list`, `skills/get` and
`resources/read` of `skill://<name>/<file>` URIs, each file listed with its SHA-256 digest
and size. `src/mcp-skills.ts` decides at startup whether to serve them; the first match wins:

1. `KILN_MCP_SKILLS=on` or `off`. Any other value serves none.
2. A managed workspace, found through `KILN_WORKSPACE` or `KILN_PROGRAM_STORE` (never the
   working directory), serves them only when its `.kiln/workspace.json` records
   `skillDelivery: "mcp"`. A workspace made before the option keeps its skills on disk and
   sees no second copy.
3. Otherwise they are served: a server added by hand, where nothing registers the skills.

Kiln's plugins and the engine checkout's `.mcp.json` set `KILN_MCP_SKILLS=off`, because
they load the same skills from disk. The skills are fixed for a build: no `listChanged`,
no `directoryRead`, and `public` one-day cache fields on 2026-07-28 sessions. Each
`SKILL.md` is also listed in `resources/list`, so a client without the extension can read
it as an ordinary resource. With skills on, the server instructions name
`skill://kiln-author-asset/SKILL.md` instead of the `skills/` folder.
`src/__tests__/mcp-skills-conformance.test.ts` drives the built bundle in both eras and
checks every file with the SDK's own `SkillsClient`.

Host support on 28 November 2026:

| host | skills over MCP |
| --- | --- |
| Claude Code 2.1.332 | public beta: terminal, JetBrains, Desktop local sessions and the VS Code extension; only on a 2026-07-28 session; not in `claude -p`, the Agent SDK, cloud sessions or with an API key; Team and Enterprise need an admin to turn it on |
| VS Code GitHub Copilot 1.147 | on by default, with per-server consent (`chat.agentHost.mcpSkills.enabled`); not a Kiln workspace harness |
| OpenCode 2.4.2 | behind the `mcp_skills` flag, off in releases; a server that offers skills no longer has its instructions injected |
| Codex 0.172.0 | not supported ([Codex issue 48000](https://github.com/openai/codex/issues/48000)); lists resources |
| Gemini CLI, Cursor, Antigravity, Windsurf, Zed | no support found |

Measured here on 28 November 2026: Claude Code 2.1.332, signed in on a Pro plan, opened the
built Kiln server (registered at local scope, no workspace) with `server/discover`, logged
`Found 6 skills via skills/list` under `--debug=mcp`, and listed all six in `/skills` as
`<server>:kiln-author-asset` and so on, marked `mcp`, at about 50 to 100 tokens each. A
`/skills` opened at startup can draw before the servers connect; open it again. The same
session sent no `skills/list` to a server it had not confirmed on 2026-07-28. The rest of
the table is from the hosts' documentation and release notes. Claude Code names
the skills `<server>:<skill>`, so a workspace sees `kiln_workspace:kiln-author-asset`; it
reads a skill's supporting files through `ReadMcpResourceTool`, and its limits are 100
skills per server, 100 KB per text file and 400 KB per skill, which
`src/__tests__/mcp-skills.test.ts` holds. It can skip asking a stdio server for the newer
revision for seven days; `MCP_PROTOCOL_NEGOTIATION=auto` asks again. `/mcp` shows a
Protocol row once a server speaks 2026-07-28.

## Running the checks

Three tools, cheapest first. None is part of `bun run test`: they spend provider quota and
need CLIs that CI does not have.

```bash
# 1. Can this harness reach the tools at all? One short turn each.
bun run smoke:harness                          # every CLI on PATH
bun run smoke:harness -- --harness copilot     # one

# 2. Can it author an asset? Keeps brief, transcript, source, GLB, views.
node scripts/dispatch-asset.mjs --harness opencode --model PROVIDER/MODEL \
  --name water-tower "A steel water tower on a riveted lattice frame"

# 3. What went over the wire? Transparent stdio proxy, for payload questions.
node scripts/observe-mcp.mjs
```

`smoke:harness` skips a harness whose binary is absent rather than failing it, and the parent
process runs the engine over whatever program came back -- the child's own claim of success is
the one piece of evidence that proves nothing.

Before trusting a new OpenCode model id, confirm image support with
`node scripts/check-vision.mjs PROVIDER/MODEL` (it reads OpenCode's model catalogue), then confirm the harness actually forwards
the images. Provider metadata alone verifies neither.

### Reading a result honestly

- A quota or authentication failure is not a measure of asset quality.
- An interrupted run is not a completed asset.
- `viewFidelity.materialFaithful: false` means a CPU view: evidence about shape, not
  material. Judge colour and roughness only from a GPU render.
- The prompt should *be* the brief. Writing the brief to a file and telling the agent to read
  it adds two failure modes that have nothing to do with Kiln -- the agent needs working file
  tools, and its working directory has to be right.

## Excluded

- **Gemini CLI.** Google switched it off for individual tiers on 18 June 2026 and replaced it
  with Antigravity CLI (`agy`). It now fails at startup with
  `IneligibleTierError: This client is no longer supported for Gemini Code Assist for
  individuals`. Only enterprise Code Assist licences and paid API keys still reach it, so it
  has no adapter. Use `agy` for Gemini models.
- **The VS Code Copilot Chat extension.** A GUI, not a headless harness. It matters anyway
  because it shares the `copilot` CLI's schema validator: a JSON Schema 2020-12 tuple renders
  as `prefixItems` plus `items: false`, which that validator rejects with `tool parameters
  array type must have items`, disabling the tool before the model sees it. The `copilot`
  adapter is the standing reproduction for that class of breakage without an editor open.

## Adding a harness

1. Add an entry to `HARNESSES` in [scripts/harness.mjs](https://github.com/instruktlabs/kiln/blob/main/scripts/harness.mjs): `bin`,
   `defaultModel` (`null` when account entitlement is unknowable), `probe`, `argv`, and
   `fallbackModels`. Record *why* each flag is there.
2. Add its MCP config spelling to `managedFiles` in
   [scripts/create-workspace.mjs](../scripts/create-workspace.mjs) and its name to the
   `harnesses` list beside it.
3. Add a case to the workspace test in
   [src/\_\_tests\_\_/workspace-bootstrap.test.ts](https://github.com/instruktlabs/kiln/blob/main/src/__tests__/workspace-bootstrap.test.ts)
   asserting the generated config names the runtime's `dist/mcp-server.mjs`.
4. Run `bun run smoke:harness -- --harness <name>` before trusting it with a brief.

Prefer a `defaultModel` of `null` over a guess. A model id hardcoded here overrides a working
operator configuration, and a harness that rejects an unentitled id fails before the brief.

## Verified on

13 September 2026, Linux, `KILN_RENDER=cpu` for the engine gates.

agy 1.2.2 · claude 2.1.269 · codex 0.154.0 · copilot 1.0.83 · cursor-agent 2026.09.10-fd3934a
· hermes 0.21.2 · opencode 1.18.30 · node 22.23.2 · bun 1.4.2 · npm 12.0.2

18 November 2026, Windows 11, for the Claude Code and Codex headless notes and dispatch
sandboxes: claude 2.1.322 · codex 0.170.0. The other harnesses were not rerun.

28 November 2026, Windows 11, for Skills over MCP: claude 2.1.332 · codex 0.172.0 ·
opencode 2.4.2.
