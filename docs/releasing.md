# Publishing Kiln

This is the maintainer runbook for `@instruktlabs/kiln`. npm publishing access is
configured. The [verified publication record](../.github/published-candidate.json)
identifies the current qualified registry release. Follow-up changes need
a new version and the qualification process below. Development, registry publication,
hosted deployment and directory acceptance have separate evidence requirements.
The [October 7 release status](reviews/2026-10-07-release-status.md) is historical.

The official hosted application has its own private `instruktlabs/kiln-hosted`
repository, dependency lockfile, CI and deployment runbooks. Its source and
credentials do not belong in public package archives or artifacts. This public
repository retains the npm release workflow, local integrations, public hosted
plugin metadata and generic engine qualification. A private application merge
does not authorize a package release or public service deployment.

## Kiln 2.0.0

The release workflow now takes its package from `kiln2/`. The project root still builds 1.x. Use the Kiln 2 workflow run ID for **Prepare npm release**. The 1.x candidate cannot satisfy this workflow.

1. Review the saved asset evidence, site build and fresh installations. Check the exact commit on main in both CI and Kiln 2. Ensure all jobs pass. Keep the announcement separate until the registry serves 2.0.
2. Download the `kiln2-candidate` archive from the successful main push in Kiln 2. Check the tarball's SHA-256 against the job output. Linux, Windows and macOS must have installed the same bytes offline and saved the same model.
3. Select **verify** in **Prepare npm release**, supply that run ID and digest and inspect the review artifact. Confirm version 2.0.0, public access and tag `latest`. Only the owner can authorize staging. The environment and trusted publishing instructions below still apply.
4. After owner approval and publication, check a fresh installation with the unversioned package name. Check that `@instruktlabs/kiln@1` still resolves to a 1.x release in a separate folder. Only then release the site and public getting-started changes.

## Previous 1.x qualification procedure

These steps document the earlier process. Future 1.x maintenance needs a separate release decision so it cannot move the default installation back to 1.x.

1. Complete the release contract, consumer documentation, notices and changelog.
   Align `package.json`, `server.json`, engine metadata and the `engineVersion` pin in
   `plugins/kiln-engine.release.json`, then rebuild the runtime. The local plugin's
   own `version` changes when its manifest, executable or guidance changes; it can
   advance independently while retaining the same published engine. Generate and
   review the local bundle with `scripts/package-local-plugin.mjs`. A version
   change creates a new candidate, not permission to republish an existing version.
2. Review the changes and obtain authorization to merge. After merging, wait for
   **every** job in `.github/workflows/ci.yml` to pass on that exact main commit.
   PR receipts are useful during development but cannot authorize a release.
3. Download `node-package-candidate` from that run and record the archive SHA-256.
   Do not repack it. CI installs this same archive on Windows, macOS arm64/x64 and
   the Linux Node matrix, checks consumer declarations and executes software Vulkan.
4. Dispatch **Prepare npm release** from main, with the CI run ID, reviewed digest
   and mode **verify**. The workflow checks repository identity, commit, job results,
   archive contents and every required receipt. Development versions, missing or
   expired artifacts, digest drift and skipped checks fail. This mode has no npm
   publishing access. Download its `npm-release-review` artifact for review.

The dispatch commit must equal the CI commit. If main moves before dispatch,
qualify its new candidate instead. Qualification artifacts expire; if necessary,
rerun CI and review its newly produced archive and digest. Never substitute a local
rebuild. The [preparation script](../scripts/prepare-npm-release.mjs) and its tests
define the required matrix; update them together with any intentional CI change.

## Establish publishing access

Reuse the existing `instruktlabs` npm organization and the owner's verified
`matthew-kissinger` account. Passwords and security-key challenges belong in npm's
browser flow. Keep recovery material outside the repository and logs. A local npm
login is needed for owner review/promotion; CI will use short-lived OIDC credentials.

Configure GitHub environment **npm-release** with the sole required reviewer
`matthew-kissinger`, administrator bypass disabled, and deployments restricted to
protected branches. Keep owner self-review available: this repository's owner may
both dispatch and approve a release. The workflow itself restricts execution to
main. Verify these settings before dispatching mode **stage**; the script refuses
an unprotected environment rather than accepting an implicit environment creation.

This GitHub environment was created and read back on 6 October 2026 with the
settings above; see the execution record. Recheck it before staging. npm's
stage-only trusted publisher and mandatory package 2FA were configured and verified
the same day. Run `37477014656` subsequently completed the first OIDC stage.

First-time npm staging creates a public `0.0.0-stage` placeholder. It therefore
requires explicit authorization against the reviewed candidate. The staged code
stays private until promotion. Do not stage a dummy package to reserve the name.
Source: [npm staged publishing](https://docs.npmjs.com/staged-publishing/).

If npm still requires an existing package before adding its trusted publisher,
bootstrap using the **qualified RC archive** and the owner's local login:

```sh
npm stage publish /absolute/path/to/instruktlabs-kiln-1.0.0-rc.N.tgz --ignore-scripts --access public --provenance=false --tag next --registry=https://registry.npmjs.org --json
```

This is an external write, not a dry run. Retain its `stageId`; do not approve this
bootstrap stage. The explicit provenance override is only for local bootstrap,
which cannot issue a GitHub build attestation. npm 12.2.0 gives explicit CLI flags
precedence over `publishConfig`. After configuring trust, reject the bootstrap by
stage ID with owner 2FA before CI stages the same version. Do not overwrite a stage
or reuse a published version. If npm provides a supported package-free trust setup
at execution time, prefer that and record the actual path used.

In npm's package settings, bind a GitHub trusted publisher to:

| Field | Value |
| --- | --- |
| Owner | `instruktlabs` |
| Repository | `kiln` |
| Workflow filename | `release.yml` |
| Environment | `npm-release` |
| Permission | `npm stage publish` only |

Leave direct publishing and dist-tag management disabled. Require package 2FA and
disallow token publishing; do not add an `NPM_TOKEN` secret. Configure trust shortly
before use because unvalidated configurations expire after 48 hours. Verify the
first successful OIDC stage rather than treating saved settings as proof.
Sources: [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/),
[trust configuration expiry](https://github.blog/changelog/2026-10-02-unvalidated-npm-trusted-publishing-configurations-now-expire/).

## Stage and promote

Dispatch the same reviewed candidate with mode **stage**. Review the verification
artifact, then approve the GitHub environment. The second job downloads and checks
the original CI artifacts again before staging the exact tarball. It does not
install package dependencies, rebuild the package, or execute its lifecycle scripts.
RC versions use `next`; stable 1.x versions use `latest`. The job retains `npm-stage.json` and the
full candidate evidence in `npm-staged-candidate`.

On a logged-in maintainer machine, use the returned **stage ID**:

```sh
npm stage view STAGE_ID --json
npm stage download STAGE_ID --json
```

Compare the downloaded archive's SHA-256 with `review.json` and inspect package,
version, tag, contents and provenance. If a staging command times out, inspect the
stage list before retrying; a missing response does not prove nothing was staged.
Reject an incorrect stage. Only after owner approval and its browser 2FA:

```sh
npm stage approve STAGE_ID
```

The workflow never approves stages. npm makes this an owner action, and staged
tags cannot be changed in place. Source: [npm stage CLI](https://docs.npmjs.com/cli/v12/commands/npm-stage/).

## Publish to the official MCP registry

The repository root holds `server.json` and `package.json` carries `mcpName`
(`io.github.instruktlabs/kiln`). A test keeps both names and both versions equal to the
package version, so the version bump in step 1 of qualification includes `server.json`
(its top-level `version` and `packages[0].version`). `server.json` is deliberately not
in the npm archive: `mcp-publisher` reads the repository copy, and the registry checks
the published package's `mcpName`, so adding it would change the qualified archive for no
benefit. The listing starts the server with `npx @instruktlabs/kiln mcp`; the unscoped
package name selects the `kiln` executable, which is why `kiln mcp` exists.

This is a manual owner step, after `npm stage approve` has made the version public on
npm and its publication is verified, because the registry fetches the package from npm:

```sh
mcp-publisher validate
mcp-publisher login github
mcp-publisher publish
curl "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.instruktlabs/kiln"
```

`login github` is GitHub's device flow in the owner's browser; it needs the owner to be
an owner of the `instruktlabs` organization to claim `io.github.instruktlabs/*`. Install
`mcp-publisher` from a release of
[modelcontextprotocol/registry](https://github.com/modelcontextprotocol/registry/releases)
and verify its Sigstore bundle as the
[registry's workflow guide](https://modelcontextprotocol.io/registry/github-actions.md) shows.
Re-publish after every npm release. The registry is in preview and may reset data.
Automation is not added: the guide's OIDC path (`login github-oidc`) needs no stored
secret, but it would have to run after the owner approves the staged package, so it would be
a separate manually dispatched workflow, and it is left until the manual path has worked once.

## Directory submissions

Maintainer checklist for listings; each step is a form or an account action the owner
takes. Confirmed means read from the directory's own current documentation on 2026-11-18.

- **Claude Code plugin directory (confirmed).** Open the developer portal at
  `claude.ai/directory/manage`, **Submit new**, **Plugin bundle**. One submission per
  plugin folder: use repository `instruktlabs/kiln` and plugin path `plugins/kiln-engine`.
  Run `claude plugin validate ./plugins/kiln-engine` first and read the
  [pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist.md).
  The portal needs the owner's GitHub account connected on claude.ai with push access, then
  Validate, listing details, data-handling answers, compliance acknowledgements and
  **Submit for review**. A reviewer publishes the first passing version. Raise
  `plugin.json` `version` with each release. `kiln-hosted` is invite-only; submit it only if
  that is intended. Docs: [Submit your plugin](https://claude.com/docs/plugins/submit.md).
  The issue names `claude.ai/settings/plugins/submit`; that route is not in the current docs.
- **Codex plugin directory (confirmed, with a mismatch).** The current process is on
  [developers.openai.com/codex/submit-plugins](https://developers.openai.com/codex/submit-plugins):
  an OpenAI organization owner uploads a plugin ZIP at `platform.openai.com/plugins` under a
  verified publisher identity, fixes automated checks, connects a **remote** MCP server over a
  public HTTPS endpoint, and supplies five positive and three negative test cases plus a video.
  Local or desktop-only plugins follow a separate process
  (`developers.openai.com/plugins/deploy/desktop-only`), which was not read. Kiln's local
  plugin has no remote server, so confirm that route before preparing a ZIP. ZIPs with
  lifecycle hooks or app references cannot be submitted.
- **Glama (not confirmed from official docs).** Glama's pages were not readable. Public
  pull requests on other servers describe a `glama.json` at the repository root naming
  maintainer GitHub usernames, then the claim started from the listing while signed in.
  Check Glama's support page before relying on that.
- **Smithery (not confirmed from official docs).** `smithery.ai/docs/build/publish` returned
  404. Secondary reports say local stdio servers are published as an MCPB bundle
  (`smithery mcp publish ./server.mcpb -n org/name`) and that `smithery.yaml` is no longer
  read. Kiln has no MCPB bundle; decide whether to build one before submitting.
- **mcp.so (not confirmed).** `mcp.so/submit` refused automated fetches. Submit by hand with
  the GitHub URL.
- **PulseMCP.** It takes no direct submissions and reads the official registry, so check it
  after the registry entry appears.
- **Stale listings.** Four third-party entries still name `matthew-kissinger/kiln`; they
  belong to those sites' owners or need a request to them.

## Registry scans and provenance

**npm provenance is already attested.** `release.yml` stages with `npm stage publish
--provenance` in a job with `id-token: write`, `package.json` sets `publishConfig.provenance`
and `prepare-npm-release.mjs` asserts that setting. Version 1.8.0's registry metadata links
a SLSA provenance attestation naming this repository, `refs/heads/main` and
`.github/workflows/release.yml`. No workflow change is needed, and none was made.

**HOL registry scan (read 2026-11-18, commit 9dfba816).** The scan page lists one
medium finding and six informational ones. The medium one is `DEPENDENCY_LOCKFILE_MISSING`
(operational-security), reported twice with the page giving no file path: "package.json is
present without a corresponding lockfile or pinned dependency snapshot." The informational
ones are the five `PLUGIN_JSON_INTERFACE_ASSET_*` manifest checks (privacyPolicyURL,
termsOfServiceURL, composerIcon, logo, screenshots: "must use HTTPS or point to a safe
in-repo asset") and `CODEXIGNORE_MISSING`. Provenance scores 80; its listed factors are
plugin root `.`, source repository, source commit, publisher and owner verified, and
"Agent Plugins 1.0: Not detected".

The local scanner with the same rule (`plugin-scanner` 3.0.123 and 3.59.0, `checks/operational_security.py`)
only looks for a lockfile beside a `package.json` at the scanned root and accepts
`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock` or `bun.lockb`. The repository
root has `package.json` and `bun.lock`, and `.github/workflows/plugin-security.yml` scans `.`,
so the repository itself should pass. The finding therefore most likely comes from how HOL's
registry reads the repository, whose file inventory lists `package.json` and no lockfile. This
could not be reproduced locally and the cause is unconfirmed. Adding a second root
`package-lock.json` would give two lockfiles that drift from `bun.lock`, so none was added. The
local plugin installs `@instruktlabs/kiln@<exact version>` with `--save-exact` and
`--ignore-scripts` into a runtime store and records the SHA-256 of the `package-lock.json`
that install writes (`kiln-runtime.json`), so its install is already pinned. After the next
release, re-read the HOL page; if the finding persists, ask HOL which file it scanned.

## Verify publication and recover

Read the public registry metadata and independently fetch the published archive;
compare its digest with the approved candidate. Run clean registry installs on the
supported platform matrix and exercise SDK, CLI, MCP, workspace setup/upgrade and
local plugin flows. Verify the public provenance statement's repository, workflow
and commit. Retain registry URL, version/tag, digest, run IDs, installed receipts
and the owner's approval. Create the approved GitHub release/tag with matching
notes and archive identity only after these checks.

Update `.github/published-candidate.json` from the verified publication receipt.
The website reads that same record for its version labels, release/download links
and generated share cards; there is no separate site version to edit. Its CI runs
when the record changes. A site build reflects the recorded published release,
not an unreleased `package.json` bump. Review and deploy the resulting site build
through the normal site publication process.

Publication failure does not authorize a rebuild under an existing version. Before
promotion, reject and replace an incorrect stage. After publication, stop rollout
and prepare a newly versioned correction; consider deprecation or tag changes only
with explicit approval. Do not assume npm unpublish is available or an appropriate
rollback. Hosted rollback and vendor review remain independently tracked.
