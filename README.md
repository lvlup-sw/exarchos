<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/public/brand/remit/dark-lockup.svg">
  <img src="docs/public/brand/remit/light-lockup.svg" alt="Remit" width="300">
</picture>

# Verify an agent's work against the design you planned

Remit helps you verify that an agent's work fulfills the **semantic design intent** captured in an approved plan. It prepares tasks and checks from the plan, then evaluates the agent's results and evidence. A receipt records what passed and what needs attention.

## What is design verification?

Imagine you ask an agent to add a **Download PDF** button to an invoice page.

- **Required behavior.** Clicking the button downloads a PDF of the selected invoice, including its invoice number, every line item, and the total.
- **Delegated choice.** The agent chooses the PDF library and page layout.
- **Evidence.** An end-to-end test clicks the button on a known invoice, opens the downloaded PDF, and compares its contents with the expected values.

## How does Remit check the work?

`remit prepare` compiles the approved plan into a versioned **capsule**. The capsule gives the agent task packets and pins the checks that `remit settle` uses to evaluate the results.

![Settle checks the harness’s claims at the target revision against the requirements pinned by prepare and records the findings in a receipt.](docs/public/brand/remit/verification-handoff.svg)

| Step | What happens |
| --- | --- |
| **Prepare** | `remit prepare` pins the approved requirements, tasks, and checks in a versioned capsule. |
| **Execute the work** | Agents carry out the tasks using the native tools of any harness that can call the CLI. |
| **Settle** | `remit settle` checks the harness's claims and evidence against the capsule, runs the applicable checks, and records the outcome. |

If the design changes during implementation, review and approve the revised requirements. Remit prepares a new capsule when the revision affects the work being settled.

## Install

The installer verifies the signed release, installs the Remit CLI, and offers the workflow plugin for the coding apps it detects. Choose Codex, Claude Code, or both. Local Code sessions in Claude Desktop use the Claude Code registration. The installer requires Node.js 20 or later.

**macOS and Linux**

```sh
curl -fsSL https://remit.lvlup.software/get-remit.sh | bash
```

**Windows PowerShell**

```powershell
irm https://remit.lvlup.software/get-remit.ps1 | iex
```

For a CLI-only install, pass `--cli-only` to the shell script or `-CliOnly` to the PowerShell script. In unattended installs, the default registers the plugin for all detected hosts. To add a host later, run `remit plugin install --targets codex` or `remit plugin install --targets claude-code`.

Run `remit --version` and `remit doctor` to check the installation. For an existing workflow store, follow the [upgrade instructions](CHANGELOG.md#remit-candidate-upgrade).

## From your design to a capsule

Start with a design: an issue, a sketch, a prototype, or a specification. Give it to your agent and ask it to **prepare this design**.

1. **Extract the intent.** The agent identifies what users must be able to do and which decisions you leave open. If the artifact is ambiguous, it asks you to resolve the specific question.
2. **Review the decomposition.** The agent proposes tasks and observable checks for the requirements. For the PDF button, one check clicks it, opens the download, and compares its contents with the invoice.
3. **Prepare the capsule.** You approve that decomposition and its checks. The agent passes the approved typed plan to `remit prepare` and gives the resulting task packets to your harness.

After execution, the coordinator calls `remit settle` with the capsule version, a batch ID, and the task results. The receipt records the outcome and any findings. The quality of the result depends on the approved checks and the evidence they examine.

For a CLI integration, inspect the request and response schemas for your installed version:

```sh
remit describe prepare --json
remit describe settle --json
```

Pass a request file with `--input`, for example:

```sh
remit prepare --input prepare-request.json --json
```

## Build and contribute

Use Node.js 20 or later and the [pinned Bun version](.bun-version). From a source checkout:

```sh
npm ci
npm run build
npm run typecheck
npm run test:run
```

The build writes native binaries to `dist/bin/`. See the [contribution guide](CONTRIBUTING.md) and [Apache 2.0 license](LICENSE).
