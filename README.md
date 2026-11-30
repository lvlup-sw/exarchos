<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/public/brand/remit/dark-lockup.svg">
  <img src="docs/public/brand/remit/light-lockup.svg" alt="Remit" width="300">
</picture>

# Verify an agent's work against the design you approved

Remit is a local design verifier for coding agents. Before work starts, it records what you approved and what evidence will count. When the agent returns, it checks the result against those terms and records a receipt you can inspect.

**Release status.** This README describes the `v3.0.0-rc.1` candidate on this branch. The CLI and plugin still use the name **Exarchos**. The latest published release is **v2.15.0**. [Published releases](https://github.com/lvlup-sw/exarchos/releases) · [Candidate qualification](https://github.com/lvlup-sw/exarchos/issues/2144) · [Remit rename](https://github.com/lvlup-sw/exarchos/issues/2316)

## What a verification looks like

Suppose you approve a storage refactor with one condition: existing receipts must still export byte for byte. The agent can choose the implementation. If someone edits the rule in the repository halfway through the refactor, which version applies? The verifier uses the rule you approved before work began.

| Step | What happens |
| --- | --- |
| **Prepare** | The coordinator calls `exarchos prepare` with the approved typed plan and verification profile. The CLI creates a versioned **capsule** that binds tasks to their requirements, applicable rules, scope, and evidence criteria. |
| **Carry out the work** | The agent harness chooses workers, manages worktrees, runs the implementation and review, and lands the changes. Each worker receives its task context. The harness owns Git and pull requests. |
| **Settle** | The coordinator calls `exarchos settle` with the capsule version and a batch of claims and evidence. The CLI checks the observed Git state against the frozen terms and records each finding in the local history. |

In this example, an export from the approved fixture gives the reviewer something concrete to compare. If the evidence supports only part of the work, the receipt identifies the unresolved tasks. The coordinator can submit a correction. A material change to the design goes back for a decision and, when approved, a new capsule.

The normal workflow takes one prepare call and one settle call. Workers use their harness tools between them. The local SQLite store retains the evidence and receipts across sessions. Replaying an old receipt restores its recorded result. [Workflow and replay qualification](https://github.com/lvlup-sw/exarchos/issues/1927) · [Rule binding and critic qualification](https://github.com/lvlup-sw/exarchos/issues/1930)

## Install

These installers select a **published** CLI release. Use the [v2.15.0 README](https://github.com/lvlup-sw/exarchos/blob/v2.15.0/README.md) for that release's commands. The v3 workflow below requires the candidate CLI. The installers need Node.js 20 or later on your path to verify the signed release manifest.

**macOS or Linux**

```sh
curl -fsSL https://lvlup-sw.github.io/exarchos/get-exarchos.sh | bash
```

**Windows PowerShell**

```powershell
irm https://lvlup-sw.github.io/exarchos/get-exarchos.ps1 | iex
```

Check the installed version with `exarchos --version`. Before upgrading from v2, close older sessions and back up the state directory. The v3 store upgrade is one-way. The upgrade notes cover plugin-managed and custom stores, retired registrations, catalog changes, and resuming historical work. [v3 upgrade instructions](CHANGELOG.md#v300-rc1-upgrade)

## Try the v3 workflow

From your project root, run `exarchos onboard --dry-run` to preview the project setup, then `exarchos onboard` to apply it. Run `exarchos doctor` to check the installation.

The optional plugin gives the agent skills for designing, planning, delegating and reviewing work. It reads the skill instructions from the installed CLI. In Claude Code, add it with:

```text
/plugin marketplace add lvlup-sw/.github
/plugin install exarchos@lvlup-sw
```

For a feature, start with `/exarchos:ideate`. Work through the requirements and rationale, then review the typed plan with `/exarchos:plan`. Once you approve it, `/exarchos:delegate` guides the harness through preparation, implementation, review and settlement. For an example of the document you approve, see the [worked plan](content/design/skills/plan/references/worked-example.md).

For a CLI integration, inspect the schemas for your installed version. They describe the inputs your coordinator supplies and the outcomes it must handle.

```sh
exarchos describe prepare --json
exarchos describe settle --json
```

Once the coordinator has the approved request, it runs `exarchos prepare --input prepare-request.json --json`. After the harness lands the work and collects evidence, it runs `exarchos settle --input settle-request.json --json`. The [delegation skill](content/delivery/skills/delegate/SKILL.md) shows how to build both request files.

For test generation, install the optional helper with `exarchos testgen get`. Run `exarchos testgen describe --json` to see supported frameworks. The test-campaign skill covers choosing an oracle, reviewing the generated patch, and collecting evidence. Read it with `exarchos skills get test-campaign`.

## Build and contribute

Use Node.js 20 or later and the [pinned Bun version](.bun-version). From a source checkout:

```sh
npm ci
npm run build
npm run typecheck
npm run test:run
```

The native binaries are built under `dist/bin/`. On Linux x64, for example, run `./dist/bin/exarchos-linux-x64 --version`. See the [contribution guide](CONTRIBUTING.md) for development and the [Apache 2.0 license](LICENSE) for terms.
