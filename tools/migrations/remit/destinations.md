# Remit cutover ledger

Target the candidate after v3.0.0-rc.1. Keep compatibility through v3.x. The requester owns release and rollback. The entries below are assignments for the release window. A reviewed draft or a successful fixture run does not establish that a destination is live.

## External destinations

| Owner and record | Change at cutover | Verification and rollback |
| --- | --- | --- |
| Package publisher, public npm | Publish the scoped Remit package and compatible CLI entry points. Keep the old package and older tags downloadable. The repo's npm scope override can point at GitHub Packages on a developer machine. Check the explicit public registry. | Inspect both package names and dist-tags at `registry.npmjs.org`. Install by exact version and by candidate tag in clean homes. Record old tags before promotion and restore them on failure. |
| Plugin maintainers, `lvlup-sw/.github` | Review draft #265 for `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json`. The live Claude catalog at inventory time pinned `exarchos@lvlup-sw` to npm 2.12.1. Keep the old entry available. | Both Remit entries use a Git release tag. Verify that the published tag resolves to the tested commit, then run `tools/release/sync-marketplace.sh --check` against the catalog clone. Install `remit@lvlup-sw` from the staged and production catalogs on Codex and Claude. Test the shared Claude Desktop Code registration once. Revert the catalog commit to withdraw a broken entry. |
| CI maintainers, `lvlup-sw/.github` | Coordinate `ci/workloads/native_enrollments/exarchos.json`, `ci/tests/test_native_advance_repos.py`, `infra/buildkite/images/exarchos-validation.Dockerfile` and this repo's `.buildkite/pipeline.yml`. The image is `ghcr.io/lvlup-sw/ci-worker-exarchos-validation:stable`. | Preserve repository ID 1128070111, image digest, queue access and required checks. Run an enrolled PR against `pr-small` and `pr-large`. Verify OIDC subjects, rulesets, webhooks, Actions secrets and release environment permissions with owners. Keep the previous image and enrollment available. |
| Release owner, repository and Pages | Move the GitHub slug after catalog and endpoint staging. Update VitePress canonical URLs, CLI snippets and Pages base. Provide a separate route for the old Pages project path. | Test clone/fetch, raw/tag URLs, API and release downloads. Fetch and execute **both** shell and PowerShell bootstraps from the old and new Pages paths. Confirm signer and expected installed version at each. Keep the old endpoints serving a verified installer if any probe fails. |
| Archive maintainers, `lvlup-sw/docs` | Keep the `exarchos/docs/` citation target. Coordinate `tools/release/mount-docs.mjs` and the destination key if introducing a new public archive path. | Run docs mount from a clean project. Follow an original architecture citation from the Strategos fixture and a new reference to the same content. |
| Company site | Update product copy, assets, navigation and SEO in `src/lib/content/site-pages.ts` and related components. Update `src/routes/landing-routes.test.ts` and SEO checks in `scripts/verify-seo-build.ts` and `scripts/verify-seo-runtime.ts`. | Open the new product route and check the old `/products/exarchos` deep link, browser history, canonical URL and terminal navigation. Keep screenshots and old acceptance records as historical evidence. |

## Repository consumers

The organization query found 37 visible repositories. The initial 300 code-search results included 14 external repositories. The following decisions use default-branch file reads and local checkouts. Refresh each owner’s branch at cutover and include private consumers identified by maintainers.

- **Basileus.** Keep the existing DTO and stored event vocabulary in `apps/agent-host/Basileus.AgentHost/Services/Sdlc/SdlcEventMapper.cs`. Run its bidirectional mapper tests before changing any human-facing label or connection setting. An event source, endpoint or namespace rename requires its own compatibility contract.
- **Hierophant and Strategos.** Preserve Hierophant’s `verification/schemas/exarchos-catalog.schema.json`, its published schema ID and its internal path constant. Preserve `src/Strategos.Contracts/fixtures/invariants/exarchos.md` and its archive links. Run a fixture parse with the candidate. Treat released contract snapshots as immutable.
- **lvlup-dotfiles.** Review `skills/merge-orchestrator/SKILL.md` and `skills/delegate/references/{fix-mode,workflow-steps,parallel-strategy}.md`. These documents include retired MCP actions alongside shell commands. Verify which actions the candidate exposes before publishing a replacement example. Keep quoted wire IDs intact. Review `claude/settings.baseline.json` where present for stale user defaults.
- **Axiom, Ares Elite and Dynatoi.** Update current slash-command suggestions in Axiom's `skills/scaffold-invariants/templates/SKILL.template.md`, Ares Elite’s `.claude/skills/ares-elite-design-invariants/SKILL.md` and Dynatoi's `.claude/skills/dynatoi-local/SKILL.md`. Check the installed skill catalog before changing the namespace. Ares Elite's `exarchos view invariants_effective` example requires command-level verification.
- **Project config adopters.** Bifrost, Charter, Timedat, Polish Pic, Hierophant and Strategos have tracked `.exarchos.yml`. Bifrost, Polish Pic, Timedat, Basileus and Ares Elite also carry invariant catalogs. Exercise config discovery in a disposable clone. Move config, knowledge and relative catalog registrations together with the migration procedure. Preserve previously pinned provenance.
- **Historical references.** Current samples in Tower Autobattler (`docs/specs/2026-10-05-expedition-definitions.md`), Valkyrie (`docs/specs/2026-10-08-release-completion.md`) and DataFerry are dated records. Retain them unless an active runbook links readers to an obsolete install command.

## Active GitHub tracking

The inventory found 29 open issues. Each body contained the old name. GitHub Projects views require a token with `read:project`; the inventory token could not inspect project #3. Keep issue numbers, evidence links, closed discussions, issue comments and past command output searchable.

| Records | Edit decision |
| --- | --- |
| #1599, #1877, #2316 | Retitle the live roadmap for Remit. In #1877 retain the retired `exarchos <harness>` spelling and update the recommended plugin entry. Keep both product names in #2316 and link published proof and rollback results. |
| #2221, #2220, #2148, #2144, #1237 | Update actionable candidate install, evaluation, skills and help commands. Cite fresh/upgrade evidence and exact host versions. Preserve deprecated commands in removal assertions and previous CI run URLs. |
| #1930, #1929, #1927, #1926, #1875, #1856 | Apply the new public CLI name to future operator exercises. Retain pinned semantic-plane IDs, artifact paths, historical prepare/settle receipts, and dated architecture decisions. |
| #2222, #2147, #2145, #2142, #2141, #2140, #2139, #1946 | Check current reproduction steps against the candidate. Retain serialized registry action names, historical failure signatures, source paths at cited SHAs and negative tests for retired operations. |
| #1763, #1745, #1744, #1677, #1646, #1403, #1249 | Review live scope and acceptance text. Update product references that guide new work. Preserve original measurements, benchmark inputs, contract names and historical design links. |
| PRs #2317 and #2321, implementation stack | Keep historical baselines. Add verified destinations to live install instructions and submit the stack with the current base after the slug switch. Refresh the open PR list immediately before cutover. |
| Project #3, labels, milestones | A project reader must inspect saved views and filters plus `.github/workflows/project-automation.yml`. The three version milestones contain no product name. No visible matching label needed a rename. |

Record each external change’s PR or release URL, verified revision, owner and probe result in #2316. A failed probe keeps that destination on its last verified release.

## Stage the branded endpoint

The public host is `remit.lvlup.software`. Its assets-only Worker follows the organization’s `lvlup-sw/docs/devops/cloudflare.config.ts` pattern. The existing `docs.lvlup.software` handbook requires Cloudflare Access. Remit’s public installers require anonymous HTTPS. The read-only production DNS lookup returned zero exact records for the proposed hostname. Select the organization’s production account when using a multi-account login. Use the existing Cloudflare zone and keep the GitHub Pages project serving its current installers.

From a reviewed implementation checkout with its root dependencies installed, build the site at the domain root and check the deployment plan. This build copies both installer names from the same release source. Pages continues to build with its repository-specific base.

```sh
site=$(bash tools/release/remit-site/build.sh)
cd "$site"
npm exec --yes --package=node@24.22.0 --package=cf@1.0.0-rc.2 -- cf deploy ./dist --mode production --dry-run
```

After both install and upgrade gates pass, the release owner checks the hostname for conflicting DNS and Access rules. Use credentials authorized to attach a Worker custom domain to the `lvlup.software` zone. Confirm the reviewed revision and previous Worker version. Run the same command without `--dry-run` from that verified directory, tagging the deployment with the reviewed commit. Fetch all four installer paths without credentials and compare the response bytes with the source scripts. Check the homepage, logo and missing-file response. Keep the previous deployment available for rollback; revert public instructions to the tested Pages URLs if the new hostname fails.
