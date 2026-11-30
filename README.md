<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/public/brand/remit/dark-lockup.svg">
  <img src="docs/public/brand/remit/light-lockup.svg" alt="Remit" width="300">
</picture>

# Verify an agent's work against the design you approved

A design gives an agent both obligations and choices. Remit verifies **semantic design intent** by checking whether the agent preserved the required behavior while making those choices. Each finding ties a requirement to evidence from a specific Git revision.

**Release preview.** This page uses the planned `remit` command name. For commands you can run today, use the instructions for your installed release. [Published releases](https://github.com/lvlup-sw/exarchos/releases) · [v3.0.0-rc.1 qualification](https://github.com/lvlup-sw/exarchos/issues/2144) · [Rename and installation rollout](https://github.com/lvlup-sw/exarchos/issues/2316)

## What is design verification?

Consider a change to receipt storage. The agent can choose a new database layout. The approved compatibility rule requires each receipt in a specified set of historical fixtures to export exactly the same bytes after the change. A test exports each fixture at the candidate commit and compares it with its approved reference file. Even a trailing newline changes the result.

That rule expresses an **invariant**. The database layout is a **delegated choice**. Verification ties the claim “these fixtures still export identically” to the comparison results, the revision tested, and the rule the reviewer approved. A later edit to the rule applies only after a new approval.

![Prepare pins the criteria. The harness returns evidence from implementation. Settle compares both.](docs/public/brand/remit/design-verification.svg)

| Step | What happens |
| --- | --- |
| **Prepare** | The coordinator calls `remit prepare` with the approved typed plan and verification profile. The CLI creates a versioned **capsule** that binds tasks to their requirements, applicable rules, scope, and evidence criteria. |
| **Carry out the work** | The agent harness chooses workers, manages worktrees, runs the implementation and review, and lands the changes. Each worker receives its task context. The harness owns Git and pull requests. |
| **Settle** | The coordinator calls `remit settle` with the capsule version and a batch of claims and evidence. The CLI checks the observed Git state against the frozen terms and records each finding in the local history. |

If the evidence supports only part of the work, the receipt identifies the unresolved tasks. The coordinator can submit a correction. A material change to the design goes back for a decision and, when approved, a new capsule.

The normal workflow takes one prepare call and one settle call. Workers use their harness tools between them. The local SQLite store retains the evidence and receipts across sessions. Replaying an old receipt restores its recorded result. [Workflow and replay qualification](https://github.com/lvlup-sw/exarchos/issues/1927) · [Rule binding and critic qualification](https://github.com/lvlup-sw/exarchos/issues/1930)

## Install

Start with the **workflow plugin** in your coding app. It supplies the design, planning, delegation, and review skills. Those skills call a separately installed local CLI.

1. Install the CLI for your published release using the [macOS/Linux script](https://lvlup-sw.github.io/exarchos/get-exarchos.sh) or the [Windows PowerShell script](https://lvlup-sw.github.io/exarchos/get-exarchos.ps1). The scripts require Node.js 20 or later to verify the signed release manifest. See the [published installation commands](https://github.com/lvlup-sw/exarchos/blob/v2.15.0/README.md#install).
2. Enable the plugin in the app you use. The current bootstrap scripts install the CLI only. Automatic plugin registration across apps is part of the [installation rollout](https://github.com/lvlup-sw/exarchos/issues/2316).

| App | Plugin setup |
| --- | --- |
| **Claude Code** | Add the `lvlup-sw/.github` marketplace with `/plugin marketplace add lvlup-sw/.github`. Open `/plugin` and select the workflow plugin under its published name. |
| **Claude Desktop** | Open a local project in the **Code** tab. Enable the plugin through the plugin menu. Local Code sessions share Claude Code’s user settings. [Desktop guide](https://code.claude.com/docs/en/desktop) |
| **Codex** | The candidate includes Agent Skills for Codex. Codex marketplace distribution and end-to-end qualification are tracked in the [distribution plan](https://github.com/lvlup-sw/exarchos/issues/1877) and [runtime qualification](https://github.com/lvlup-sw/exarchos/issues/2221). |

Before upgrading from v2, close older sessions and back up the state directory. The v3 store upgrade is one-way. [v3 upgrade instructions](CHANGELOG.md#v300-rc1-upgrade)

## Try the v3 workflow

In your coding app, start with the **ideate** skill to write down the requirements and rationale. Use **plan** to identify which decisions the agent can make and how each requirement will be checked. Review the plan, then use **delegate** to guide the harness through preparation, implementation, review, and settlement. [Worked plan](content/design/skills/plan/references/worked-example.md)

For a CLI integration, inspect the schemas for your installed version. They describe the inputs your coordinator supplies and the outcomes it must handle.

```sh
remit describe prepare --json
remit describe settle --json
```

Once the coordinator has the approved request, it runs `remit prepare --input prepare-request.json --json`. After the harness lands the work and collects evidence, it runs `remit settle --input settle-request.json --json`. The [delegation skill](content/delivery/skills/delegate/SKILL.md) shows how to build both request files.

For test generation, install the optional helper with `remit testgen get`. Run `remit testgen describe --json` to see supported frameworks. The test-campaign skill covers choosing an oracle, reviewing the generated patch, and collecting evidence. Read it with `remit skills get test-campaign`.

## Build and contribute

Use Node.js 20 or later and the [pinned Bun version](.bun-version). From a source checkout:

```sh
npm ci
npm run build
npm run typecheck
npm run test:run
```

The build writes native binaries to `dist/bin/`. See the [contribution guide](CONTRIBUTING.md) and [Apache 2.0 license](LICENSE).
