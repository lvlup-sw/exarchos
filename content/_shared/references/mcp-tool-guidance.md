# Exarchos CLI Guidance

Exarchos is a local CLI. A normal workflow makes two Exarchos calls:

1. **`exarchos prepare`** compiles one immutable capsule for the workflow, from the approved typed plan.
2. **`exarchos settle`** judges one batch of evidence against that capsule. It verifies each claimed task, judges the critic claim at the integration tip and moves the phase in its commit.

Between the two calls, the work uses the tools of the harness: subagents, git, the project test command and the provider CLI (`gh`, `glab`, `az repos`). A correction is another `exarchos settle` on the same capsule.

## The commands

| Command | Use it to |
|---------|-----------|
| `exarchos prepare --input <file>` | Start a workflow from its approved plan, or compile a continuation after an approved edit |
| `exarchos settle --input <file>` | Submit a batch of task claims, a critic claim or the decisions of a held batch |
| `exarchos capsule --stream-id <id> --capsule-version <n>` | Read a page of a capsule whose prepare receipt was capped |
| `exarchos describe -f <featureId>` | Read one workflow: its phase, tasks, artifacts and recent events |
| `exarchos export -f <featureId>` | Write a diagnostic bundle of one workflow |
| `exarchos doctor` | Check the install, the config and the runtime |
| `exarchos onboard` | Install the skills, rules and hooks for this runtime |
| `exarchos feedback` | Send feedback to the local event store |

`--input <path>` reads the request as one JSON object from a file, and `--input -` reads it from stdin. An explicit flag wins over the same key of the file. Use a file for every settle batch: a batch with many claims is larger than the argument limit of some shells.

Add `--json` to get the full result envelope. The exit code is `0` for success, `1` for invalid input, `2` for a refusal and `3` for an uncaught failure. A refusal names its code and its recovery in `error.message`.

## Rules

1. **Workflow state.** Only `prepare` and `settle` write it. Never edit a state file by hand, and never write a workflow fact with another tool.
2. **The phase.** Settlement moves the phase in its commit. There is no phase verb.
3. **PRs, CI and reviews.** Exarchos reads no PR, CI or review state, and it does no VCS write. Read and write them with your own tools.
4. **Workers.** A worker prompt holds no Exarchos call. Only the coordinator calls `exarchos prepare` and `exarchos settle`.
5. **Retries.** A retry of the same settle request with the same `batchId` returns the recorded verdict and appends nothing. A correction takes a new `batchId`.

> Additional tool guidance (Serena, GitHub MCP, Context7) comes from optional companions. Install: `npx create-exarchos`

## Read the schema before you guess

`exarchos prepare --help` and `exarchos settle --help` list every flag with its description. `exarchos schema` lists the schema of each action. `--input` is a help-only option: `exarchos schema` does not list it, because it is not a field of the request. Read them before you guess a request shape. One read costs fewer tokens than a failed call and a retry.
