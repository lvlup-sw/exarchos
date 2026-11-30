<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/public/brand/remit/dark-lockup.svg">
  <img src="docs/public/brand/remit/light-lockup.svg" alt="Remit" width="300">
</picture>

# Verify an agent's work against the design you planned

Does the change implement the behavior you planned? Remit verifies that **semantic design intent** against the code. For each requirement, it records the evidence from the revision it checked.

**Release preview.** This page describes the planned Remit commands and plugin setup. For a released version, use its [installation instructions](https://github.com/lvlup-sw/exarchos/releases).

## What is design verification?

You ask an agent to add a **Download PDF** button to an invoice page. The plan says what a customer must be able to do and leaves the implementation choices to the agent.

- **Required behavior.** Clicking the button downloads a PDF of the selected invoice, including its invoice number, every line item, and the total.
- **Delegated choice.** The agent chooses the PDF library and page layout.
- **Evidence.** An end-to-end test clicks the button on a known invoice, opens the downloaded PDF, and compares its contents with the expected values.

A button with no download handler fails the download check. A PDF missing the last line item fails the content check even if its total is correct.

## How does Remit check the work?

| Step | What happens |
| --- | --- |
| **Prepare** | `remit prepare` saves the approved requirements and checks in a versioned record called a **capsule**. |
| **Execute the work** | The agent uses the native tools of any harness that can call the CLI to implement the plan and report its work for settlement. |
| **Settle** | `remit settle` checks those claims at the target revision against the pinned capsule and records the findings. |

A receipt shows which tasks passed and which still need work. If the design itself needs to change, you approve the revision before Remit prepares a new capsule.

## Install

The planned installer sets up the local CLI and offers the workflow plugin for the coding apps it detects. Choose **Codex**, **Claude Code**, or the local **Code** tab in **Claude Desktop**.

Install the published CLI with the command for your platform.

**macOS and Linux**

```sh
curl -fsSL https://lvlup-sw.github.io/exarchos/get-exarchos.sh | bash
```

**Windows PowerShell**

```powershell
irm https://lvlup-sw.github.io/exarchos/get-exarchos.ps1 | iex
```

Before upgrading from v2, close older sessions and back up the state directory. The v3 store upgrade is one-way. [Upgrade instructions](CHANGELOG.md#v300-rc1-upgrade)

The installers use Node.js 20 or later to verify the signed release manifest. For the current release, follow the [published setup steps](https://github.com/lvlup-sw/exarchos/blob/v2.15.0/README.md#install).

## Try the v3 workflow

For a feature with an approved typed plan, use the **delegate** skill. It calls `prepare` before dispatching tasks and `settle` after the harness lands and reviews the work. [Delegation skill](content/delivery/skills/delegate/SKILL.md)

If you are starting from an idea, two skills help you reach that handoff:

- **ideate** records the design and its rationale.
- **plan** turns the design into tasks and checks, then asks you to approve the complete plan. [Worked example](content/design/skills/plan/references/worked-example.md)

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
