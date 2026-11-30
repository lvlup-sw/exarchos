<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/public/brand/remit/dark-lockup.svg">
  <img src="docs/public/brand/remit/light-lockup.svg" alt="Remit" width="300">
</picture>

# Verify an agent's work against the design you planned

Remit verifies **semantic design intent** by checking each requirement against evidence from a specific Git revision. Its receipt shows which tasks passed and which still need work.

## What is design verification?

Imagine you ask an agent to add a **Download PDF** button to an invoice page.

- **Required behavior.** Clicking the button downloads a PDF of the selected invoice, including its invoice number, every line item, and the total.
- **Delegated choice.** The agent chooses the PDF library and page layout.
- **Evidence.** An end-to-end test clicks the button on a known invoice, opens the downloaded PDF, and compares its contents with the expected values.

## How does Remit check the work?

`remit prepare` compiles the approved plan into a **capsule**. The same capsule supplies task packets to the agent and fixes the criteria that `remit settle` uses to judge the result.

![Settle checks the harness’s claims at the target revision against the requirements pinned by prepare and records the findings in a receipt.](docs/public/brand/remit/verification-handoff.svg)

| Step | What happens |
| --- | --- |
| **Prepare** | `remit prepare` pins the approved requirements, tasks, and checks in a versioned capsule. |
| **Execute the work** | Agents carry out the tasks using the native tools of any harness that can call the CLI. |
| **Settle** | `remit settle` checks the harness’s claims against that capsule at the target revision and records which tasks passed or still need work. |

If the design changes during implementation, you approve the revised requirements before Remit prepares a new capsule.

## Install

**Release preview.** This page uses the planned `remit` command name. The planned installer offers the workflow plugin for **Codex**, **Claude Code**, and local **Code** sessions in **Claude Desktop**. The commands below install the published CLI and require Node.js 20 or later to verify its signed release manifest.

**macOS and Linux**

```sh
curl -fsSL https://lvlup-sw.github.io/exarchos/get-exarchos.sh | bash
```

**Windows PowerShell**

```powershell
irm https://lvlup-sw.github.io/exarchos/get-exarchos.ps1 | iex
```

Before upgrading from v2, close older sessions and back up the state directory. The v3 store upgrade is one-way. [Upgrade instructions](CHANGELOG.md#v300-rc1-upgrade)

## From your design to a capsule

Start with the design you already have: an issue, a sketch, a prototype, or a specification. In the proposed plugin workflow, you give your agent that artifact and ask it to **prepare this design**.

1. **Extract the intent.** The agent identifies what users must be able to do and which decisions you leave open. If the artifact is ambiguous, it asks you to resolve the specific question.
2. **Review the decomposition.** For each requirement, the agent proposes a task and an observable check. For the PDF button, one check clicks it, opens the download, and compares its contents with the invoice.
3. **Prepare the capsule.** You approve that decomposition and its checks. The agent passes the approved typed plan to `remit prepare` and gives the resulting task packets to your harness.

After execution, the coordinator calls `remit settle` with the capsule version and task results. The receipt tells you what the evidence supports.

For a CLI integration, inspect the request and response schemas for your installed version:

```sh
remit describe prepare --json
remit describe settle --json
```

Pass each request file with `--input`, for example `remit prepare --input prepare-request.json --json`.

## Build and contribute

Use Node.js 20 or later and the [pinned Bun version](.bun-version). From a source checkout:

```sh
npm ci
npm run build
npm run typecheck
npm run test:run
```

The build writes native binaries to `dist/bin/`. See the [contribution guide](CONTRIBUTING.md) and [Apache 2.0 license](LICENSE).
