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

![Prepare sends task packets to your harness and pins the capsule for settle. Settle checks the harness’s claims at the target Git revision and records a receipt.](docs/public/brand/remit/verification-handoff.svg)

Agents execute the work using the native tools of any harness that can call the CLI. The coordinator submits their claims with the capsule version for settlement.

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

## Bring your own design

Start with the artifact your team already uses: an issue, a mockup, a design document, or a prototype. Remit’s handoff is an approved **typed plan** in the checkout. Decompose the design into requirements, tasks, and checks, then approve that plan and its verification profile before calling `prepare`. [Plan format and worked example](content/design/skills/plan/references/worked-example.md)

Use whichever skills help with that handoff:

- **Clarify intent.** Use **ideate** when you still need to work out the requirements or record a design decision.
- **Decompose a design.** Use **plan** to map requirements to tasks, dependencies, and acceptance criteria. Your own process can produce the same typed record.
- **Verify an implementation.** With an approved plan, **delegate** calls `prepare`, coordinates work in your harness, and calls `settle` with the results. [Delegation skill](content/delivery/skills/delegate/SKILL.md)

For a CLI integration, inspect the request and response schemas for your installed version:

```sh
remit describe prepare --json
remit describe settle --json
```

Pass each request file with `--input`, for example `remit prepare --input prepare-request.json --json`. For optional test generation, install the helper with `remit testgen get` and read the guide with `remit skills get test-campaign`.

## Build and contribute

Use Node.js 20 or later and the [pinned Bun version](.bun-version). From a source checkout:

```sh
npm ci
npm run build
npm run typecheck
npm run test:run
```

The build writes native binaries to `dist/bin/`. See the [contribution guide](CONTRIBUTING.md) and [Apache 2.0 license](LICENSE).
