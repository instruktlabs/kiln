# Skill delivery

A workspace gets Kiln's skills in one of two ways. Setup records the choice in
`.kiln/workspace.json`, and the workspace's `kiln_workspace` server reads it there.

- `--skill-delivery workspace` is the default and the only choice for harnesses
  other than Claude Code. Setup copies the skills into the workspace and registers
  them in the directory the harness reads. They load everywhere, including
  `claude -p` and the Agent SDK, and change only when the workspace is upgraded.
- `--skill-delivery mcp` (Claude Code only) has the `kiln_workspace` server serve
  the skills over MCP, the open Skills over MCP extension. They always match the
  installed engine, and nothing is registered on disk, so each skill appears once.
  Claude Code lists them as `kiln_workspace:kiln-author-asset` and so on, and asks
  before loading each one.

## When to offer MCP delivery

Ask the user, unless they already said, when the harness is `claude`. Keep the
default when nobody can answer, for example in an unattended setup. Mention the
limits so the user can choose:

- It needs Claude Code 2.1.332 or later, signed in with a Claude plan. On Team and
  Enterprise plans an admin turns Skills over MCP on.
- `claude -p`, the Agent SDK, cloud sessions and API-key logins load no MCP
  skills. Setup therefore still keeps an unregistered `skills/` copy, and the
  workspace's AGENTS.md tells those runs to read it.

## Switching an existing workspace

Stop the workspace's harness session, then run setup from the desired installation
with `--check`, then `--upgrade`, adding `--skill-delivery mcp` or
`--skill-delivery workspace`. Switching to MCP removes the unchanged registered
copies; an edited registered copy stops the switch, with nothing changed, until the
user preserves it. `--repair` keeps the recorded choice and refuses the flag. The
plugin helper passes the same flag; an older pinned engine refuses it.

## Checking it works

In Claude Code, `/skills` lists the `kiln_workspace:` skills. If it lists none:

1. Open `/mcp` and select `kiln_workspace`. A Protocol row means the server speaks
   the protocol revision that carries skills; without one, Claude Code is using
   the older revision with this server.
2. Claude Code can skip asking a stdio server for the newer revision for seven
   days. Start it once with `MCP_PROTOCOL_NEGOTIATION=auto` to ask again.
3. `claude --debug=mcp` logs what the server advertised.

## Servers registered by hand

A `kiln_workspace` server registered without setup serves the packaged skills over
MCP unless its environment sets `KILN_MCP_SKILLS=off`. Set `off` when skill copies
are registered for the same harness, so each skill appears once. Kiln's plugins set
it, because they load the same skills from disk.
