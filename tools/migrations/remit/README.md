# Remit migration inventory and execution plan

[Issue #2316](https://github.com/lvlup-sw/exarchos/issues/2316) defines the upgrade. [PR #2317](https://github.com/lvlup-sw/exarchos/pull/2317) supplies the brand assets and README. The migration has two users to qualify. A new user must install Remit and finish a design verification. An existing user must be able to finish the same workflow through either command and verify an earlier receipt.

## Reproduce the inventory

The baseline is `bbf12bcf32182fb1621887aed9529b1b1f8fa37d` on PR #2317. Of 2,766 tracked files, 1,347 contain the old name in any case and 26 contain it in the path. The union is **1,351 files**. The command below emits one JSON record per file with its path, content match type and pathname match flag. Supply the implementation tip to refresh it at rehearsal.

```sh
bash tools/migrations/remit/inventory.sh bbf12bcf32182fb1621887aed9529b1b1f8fa37d > /tmp/remit-inventory.jsonl
git grep -hoE 'EXARCHOS_[A-Z0-9_]+' bbf12bcf3 -- src | sort -u
```

Four paths match only by name: the PR template under `.exarchos/`, the root logo, and the generated capsule and extension schema filenames. The active source file `src/workflow/feedback.ts` contains NUL bytes. Text-only scans miss it.

| Content matches | Count | Treatment |
| --- | ---: | --- |
| Shipped source | 286 | Review public inputs, runtime paths and persisted identifiers separately. |
| Tests | 646 | Update live expectations alongside each component. Keep original upgrade inputs and historical traces. |
| Tools and scripts | 120 | Review release machinery, lints, conformance inventories, eval harnesses and migration hashes. |
| Authored content | 62 | Change commands, instructions, rules and generator inputs at source. |
| Rendered content and skill stubs | 171 | Regenerate and compare with the clean build. |
| Root files | 19 | Review user docs, manifests, lockfile, CI/lint config, project instructions and ignore rules. Preserve release history. |
| GitHub and Buildkite | 14 | Review workflow jobs, reusable callers, image coordinates, project routing and templates. |
| App directories and binding | 19 | Audit Claude, Codex, Cursor, OpenCode and binding projections against each host’s support status. |
| Project data and docs | 10 | Cover the tracked knowledge/config tree, published site, diagrams and archive mount. |

During execution, record a disposition for each remaining match: public rename, transitional alias, stable protocol, generated output or archival evidence. A single file can contain several kinds. Include new runbook and compatibility references when comparing against this baseline.

## Implementation boundaries

| Owner | Entry points and coupled consumers | Acceptance evidence |
| --- | --- | --- |
| Runtime identity | CLI entry in `src/adapters/cli/cli.ts`, registry/dispatch, help and doctor. Classify the 24 environment tokens as user settings, build inputs or private controls. Inspect family prefix filters in `src/verbs/doctor/checks/env-variables.ts` and the child environment in `src/verbs/verification/check-executor.ts`. | Both binaries accept the same arguments, exit status and JSON. Test old-only, new-only, both and explicit overrides. Keep `WORKFLOW_STATE_DIR` effective and isolate both generations of store variables during verification. |
| Runtime data | `src/utils/paths.ts`, `src/config/load-exarchos-config.ts`, `src/storage/legacy-state.ts`, doctor, onboard and install identity. Trace worktree and repo config, definitions, knowledge, home/XDG roots, task/team caches and install-state overrides. | Migrate a consistent SQLite snapshot including WAL and associated evidence directories. Exercise active writers, divergent roots, custom paths, cross-device transfer, interruption, repeated runs, ownership and restore. Both names reopen the same IDs. |
| Protocol and evidence | `src/registry/tools.ts`, prepare/settle action IDs, `src/contract/contract-authority.lock.json`, capsule/extension schemas, `src/workflow/capsule/prepared-custody.ts` and `src/verbs/prepare/bind-knowledge.ts`. Definitions and pinned rule paths embed the name. | Preserve serialized IDs, hashes, event rows, fixture bytes and provenance. Version any new wire spelling and exercise the old reader. Extend `tests/process/{parity-prepare-settle,legacy-store-upgrade}.test.ts` and replay tests. Keep a prepare-capable v3 binary distinct from the v2 upgrade fixture. |
| Plugin and skills | Both plugin manifests, `manifest.json`, `binding/standard/block.md`, `content/`, `src/install/{build-skills,runtimes,operations}/`, `tools/release/{build-plugin-stubs,codegen-runtimes,sync-marketplace}.*`. Preserve `tools/migrations/legacy-skill-render-hashes.json` for installed-file recognition. | Regenerate `rendered/`, `skills/` and embedded runtimes. Preserve edited user files. Remove only managed legacy registrations. Test Codex, Claude Code and Claude Desktop local Code sessions, including shared settings and recovery after one host fails. |
| Native distribution | `package{,-lock}.json`, `src/install/release/`, `src/install/testgen-component.ts`, `tools/release/` build targets, manifest, trust pin, offline bundle and Bash/PowerShell bootstraps. npm exposes a release verifier. The main CLI ships as a native binary. | Pair CLI and Testgen across Darwin/Linux x64 and arm64 plus Windows x64. Verify original signed assets against their original identity and verify new signatures/checksums. Reject mismatched and tampered artifacts. Exercise CLI-only install and explicit host selection. |
| Build and release | `.github/workflows/{ci,release,signed-native-proof,fresh-install-smoke,windows-nightly}.yml`, `.buildkite/pipeline.yml`, version sync, release tags, package provenance and external image/queue enrollment. | Build, typecheck, version and render guards, npm pack inspection, conformance and full test suite. Attach hosted install and rollback evidence by OS, artifact and revision. Record credential names/owners only. |
| Documentation | Root README, ONBOARDING, SECURITY, CONTRIBUTING, AGENTS, CLAUDE, templates, architecture pages, brand assets, VitePress config, Pages workflow and `tools/release/mount-docs.mjs`. Preserve changelog history. | Build the site and test both project paths, raw links, pinned release links and both installer URLs. Run the docs skeleton and README validation suites. Keep old archive citations resolvable and add a searchable “formerly Exarchos” note. |

## Off-repository changes

At inventory time, all 29 open issue bodies mentioned Exarchos. Three titles contained the name (#1599, #1877 and #2316). PR #2317 was the sole open PR. The three version milestones and label names/descriptions contained no matching names. Refresh these lists immediately before cutover. Update active commands, destinations and acceptance criteria while preserving issue IDs, historical comments and completed releases.

| Destination | What to verify before changing the default |
| --- | --- |
| `lvlup-sw/.github` | The Claude marketplace maps the plugin ID to the npm package. Stage and exercise both registrations and the Codex catalog. Update `ci/workloads/native_enrollments/exarchos.json`, its pipeline and queues, plus the digest-pinned GHCR worker and its Dockerfile. |
| `lvlup-sw/docs` and Pages | Coordinate the archive’s `exarchos/` key and mount tool. Stage a bridge for the old Pages project URL. Fetch both shell and PowerShell scripts at both addresses and run verifier-backed installs. GitHub repo redirects and Pages require separate probes. |
| Contract and product consumers | Inspect Strategos fixtures, Hierophant’s catalog schema, company-site terminal routes and tests, and lvlup-dotfiles delegation/merge skills. Check project configs in bifrost, charter, timedat and polish-pic plus references in basileus, dynatoi, tower-autobattler and valkyrie. Classify historical references before editing. |
| Remaining discovery | The first 300 organization search results identified 14 external repositories among 37 visible repos. GitHub rate-limited pagination. Local checkouts also suggest ares-elite-platform, claude-bootstrap, axiom and DataFerry. At cutover enumerate authorized repository trees and inspect current default branches for consumers and pinned refs. Record inaccessible repos. |
| Tracking and release operations | Inspect project #3 saved views and automation with a project reader. The inventory token lacked that scope. Confirm old/new repo slug, npm and marketplace ownership, executable collisions, environments, OIDC, webhooks, rulesets and repository-scoped CI settings with their owners. |

## Run the workflow

Use the workflows skill from the implementation checkout with [workflow.json](workflow.json). Pass this plan to the skill runner’s `check` or `start` command. Each stage prompt includes its expected output and verification. Keep the run database local. Record commit IDs, artifact digests and test results in each checkpoint.

1. Pin the names, compatibility rules and old test inputs once. Start three isolated implementation workers for runtime, plugin and native distribution. The coordinator can stage external destinations alongside them.
2. Integrate the work on linear gh-stack layers above the planning PR. Keep the shared bootstrap scripts with the native owner until integration. Run upgrade and install proofs independently against the same build.
3. Rehearse the combined release. Switch live endpoints only in the approved window. On a failed probe, restore the previous default package/catalog entries and signed download endpoints. Exercise the data restore with the original binary.
4. Retire aliases in the announced breaking release after the compatibility period. Keep the historic signing and receipt checks available.

The workflow requires an owner for live publication and rollback, access to supported host runners, and read access for the external inventory. Record missing evidence at its stage so a local fixture cannot stand in for a hosted release proof.
