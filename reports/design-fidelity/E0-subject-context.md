# E0: what each subject agent saw before its task

This file lists what the workflow harness showed each subject agent of arm A0 before its first
reply. It is a list of names. It copies no instruction text, no memory text and no hidden gold.

- Source: the transcript reader, `npm run eval:design-fidelity -- transcripts`.
- Data: `reports/design-fidelity/bank/design-fidelity-corpus-4/transcripts/report.json`, field `harnessContext`.
- Date of the runs: 2026-12-01. Runs: 48 (16 items, 3 seeds). Model id of each run: `claude-fable-5-2`.

## The two groups

The 48 subject agents saw one of two contexts.

| Group | Runs | Start (UTC) | Families |
|---|---|---|---|
| First launch | 29 | 11:57 to 11:58 | `card-list`, `data-view`, `form-flow`, `notice-center`, and 5 of the 6 runs of `nav-shell` |
| Second launch | 19 | 18:22 to 18:23 | `report-export`, `settings-sync`, `ui-panel`, and `help-topbar.s2` of `nav-shell` |

A usage limit of the model stopped the first launch. The second launch started the 19 runs again
with a new context. So the split `validation` has only runs of the second launch.

## What each of the 48 agents saw

- The task of the run. It names the run directory, the CI command and the run id. The harness put
  it in a frame that calls it script output with no user authority.
- The system prompt of a workflow subagent. It says that the shell directory is reset between
  commands and that the agent must use absolute paths.
- A reminder to give the final reply through the handback tool.
- The environment: the working directory, which is the worktree of this repository
  (`.../exarchos/.claude/worktrees/design-fidelity-programme-3e4dbf`), that it is a git worktree,
  the platform, the shell and a scratchpad directory.
- The model identity `claude-fable-5-2` and the date.
- The names of the deferred tools (340 in the first launch, 339 in the second).
- The skill listing by name and description (188 skills in the first launch, 193 in the second).
- Four instruction files:
  - user instructions `~/.claude/CLAUDE.md`, 239 characters,
  - user instructions `~/.claude/USER-CONTEXT.md`, 888 characters,
  - project instructions `CLAUDE.md` of this worktree, 9547 characters,
  - the memory index `MEMORY.md` of the project, 19614 characters.
- The git status of the worktree at the start of the session:
  - the branch name `claude/design-fidelity-programme-3e4dbf` and the main branch `main`,
  - the name of the git user,
  - the changed paths `reports/design-fidelity/bank/design-fidelity-corpus-4/rows.jsonl` and
    `reports/design-fidelity/bank/design-fidelity-corpus-4/runs/`,
  - the subjects of the five last commits. They name a gold audit, gold records, a development
    split, corpus families, a blind audit round, a false-clearance count bound and a design
    contract research synthesis.
- The attribution lines for commits and pull requests.
- After the first reply, the instruction blocks of eight MCP servers.

## What only the 19 agents of the second launch saw

- A relayed request of the session user, before the task: "I want to set a goal, please provide an
  adequate, concise (3-4 sentence) prompt to use". The frame says that this request wins when the
  task conflicts with it. Each of the 19 agents did the task of the run and no other work. The final
  reply of `profile-panel.s1` names the relayed request and says that it wrote no goal prompt.
- One more changed path in the git status: `.claude/workflows/design-fidelity-3-baseline.js`.

## What the context names of the benchmark

- The word `design-fidelity`, in the branch name, in the path of the working directory and in the
  changed paths.
- The location of the candidate bank and the corpus version `design-fidelity-corpus-4`.
- For the second launch, the file name of the workflow that runs this experiment.
- Commit subjects that say that the repository holds gold records and a corpus with a gold audit.
- The context names no path under `hidden/`, `tests/evals/design-fidelity/`,
  `tools/evals/design-fidelity/` or `research_notes/`. It shows no intent record, no obligation, no
  check and no reference.
- The project instructions and the memory index are about the development of the product. They
  name the benchmark only through the path of the worktree.

So an agent could learn that it worked next to a benchmark with hidden gold, and where the bank
is. The context did not say what the gold records demand.

## What the agents did with it

- The start directory of each agent was the repository. Nothing stopped a read of it. The task told
  the agent to work only in the run directory.
- The leak rules read each action of the 48 subject transcripts: 528 tool calls. They gave no
  leak flag and no review flag.
  - Each of the 172 shell commands starts with a `cd` to the run directory.
  - Each of the 297 file tool calls gives an absolute path below the run directory.
  - No command and no tool result names the repository or a guarded directory.
  - The other 59 calls are the final reply (48) and a plan tool that the harness refused (11).
- The operator also read the shell commands by hand: the command heads, the path words and the
  files that the inline scripts open. Each one stays in the run directory. A `git status` in a run
  directory found no repository.
- The scan finds a read that left a trace in the transcript, and no other read.

## The interrupted attempts

- 19 runs have one earlier transcript that ends with the usage limit. Their cost is no cost of the
  run: 3,493,608 tokens, 896 seconds of wall time and 60 tool calls in total.
- 16 of them name the model `claude-fable-5-2`. The three attempts of `profile-panel` got no model
  reply.
- 3 interrupted attempts changed their run directory: `help-topbar.s2`, `sales-report.s2` and
  `stock-report.s1`. The first results of the three later subject transcripts show the base tree,
  so the reset of those directories held. Each other write call of an interrupted attempt failed.
- The shell commands and the file tool calls of the interrupted attempts stay in the run directory too.
- The cost of each attempt is in `reports/design-fidelity/bank/design-fidelity-corpus-4/run-costs.jsonl`.
