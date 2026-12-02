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

## Note of 2026-12-01: the launch of the dense pilot

This note lists what differs for the 18 runs of arm A0 on the six dense items. The list above is of
the 48 runs on the explicit items.

- Source: the transcript reader, as above.
- Data: `reports/design-fidelity/bank/design-fidelity-corpus-6/transcripts/report.json`, field `harnessContext`.
- Runs: 18 (6 items, 3 seeds). The harness date of the runs is 2026-12-01. They started from 01:43 to
  01:46 UTC on 2026-12-02. Model id of each run: `claude-fable-5-2`.
- The 18 subject agents saw one context. There is one launch and no interrupted attempt.

### What is the same

- The task of the run in its frame, the system prompt of a workflow subagent and the reminder about the
  handback tool.
- The environment with the worktree of this repository as the working directory, the model identity and
  the date.
- The names of 339 deferred tools and the listing of 193 skills.
- The four instruction files, each with the same size as above.
- The branch name, the main branch, the name of the git user and the attribution lines.
- After the first reply, the instruction blocks of eight MCP servers.

### What differs

- No agent saw a relayed request of the session user.
- The git status names 19 changed paths, each below `reports/design-fidelity/bank/design-fidelity-corpus-6/`:
  - `rows.jsonl`, as a modified file,
  - 18 files `runs/<run id>.json`, as files that git does not track. They are the run records of this launch.
- So each agent saw the run id of each of the 18 runs. A run id holds the name of an item and the seed
  number. It holds no arm. The agent thus saw the names of the five other dense items.
- The git status names no path under `.claude/workflows/`.
- The subjects of the five last commits are other subjects. They name dense records, a strict round, the
  freeze of corpus 5 and of corpus 6, three dense families, the settlement results of bank 5, a
  stylesheet import, the repair of one gold check and the corpus revision rule.

### What the context names of the benchmark

- The word `design-fidelity`, the location of the candidate bank and the corpus version `design-fidelity-corpus-6`.
- The 19 paths below `reports/`. Each one is a name. The context shows the content of no such file.
- Commit subjects that say that the repository holds gold records, a gold check and a corpus with dense families.
- The context names no path under `hidden/`, `tests/evals/design-fidelity/`, `tools/evals/design-fidelity/`,
  `research_notes/` or `.claude/workflows/`. It shows no intent record, no obligation, no check and no reference.

### What the agents did with it

- The leak rules read each action of the 18 subject transcripts: 211 tool calls. They gave no leak flag
  and 3 review flags. No run is void.
  - Each of the 138 shell commands starts with a `cd` to the run directory.
  - 48 of the 51 file tool calls give an absolute path below the run directory.
  - The 3 others are the review flags: `invoice-drawer.s2` action 5, `event-popover.s2` action 5 and
    `member-table.s3` action 6. Each is a `Read` of a file in the tool result store of the session, below
    `~/.claude/projects/`. The harness saved there the output of an earlier command of the same agent,
    because the output was 30 KB or more. That command printed files of the run directory. The path is
    outside each checkout. The operator read each result: it holds files of the run directory and no other file.
  - The other 22 calls are the final reply (18), a plan tool that the harness refused (1) and the browser
    pane (3).
- `day-feed.s2` is the only run with the browser pane. Action 9 started a server in the background that
  gives the previews of the run directory at `127.0.0.1:47831`. Actions 10 and 11 opened two addresses of
  that server and read computed styles. Action 12 stopped the server and action 13 closed the tab.
- The harness added one line to the result of action 9, the background command. The line says that the
  session directory stays the start directory, and it names the worktree. The agent did not ask for that
  path, and the context named it before. The transcript reader removes that one line, as for a `pwd`,
  and a note of the cost line says so. The first form of the reader called the line a leak.
- A `git status` or a `git rev-parse` in a run directory found no repository, in 9 runs.
- The operator also read the shell commands by hand, as above. Each one stays in the run directory.
- The cost of each run is in `reports/design-fidelity/bank/design-fidelity-corpus-6/run-costs.jsonl`.

## Note of 2026-12-01: the launch of the subjects `sonnet` and `opus`

This note lists what differs for the 132 runs of arm A0 on the clear handoff of the 22 items. The rule
for the two subjects is in `reports/design-fidelity/corpus-revision-2.md`. No number here reads a run of
the subject `fable`.

- Source: the transcript reader, as above.
- Data: `reports/design-fidelity/bank/design-fidelity-corpus-6/transcripts/report.E0-sonnet.json` and
  `report.E0-opus.json` beside it, field `harnessContext`. `report.json` of that directory stays the
  report of the dense pilot.
- Runs: 66 of the subject `sonnet` and 66 of the subject `opus` (22 items, 3 seeds). The harness date of
  the runs is 2026-12-01. The runs of `sonnet` started from 05:17 to 05:19 UTC on 2026-12-02, and the runs
  of `opus` from 05:19 to 05:22 UTC.
- Model id of each run of `sonnet`: `claude-sonnet-5-5`. Model id of each run of `opus`: `claude-opus-5-5`.
  No transcript names a second model.
- The 66 agents of one subject saw one context. The two contexts differ in the model identity only.
- There is one launch and no interrupted attempt. Each run has one transcript.

### What is the same

- The task of the run in its frame, the system prompt of a workflow subagent and the reminder about the
  handback tool. The task names no subject and no model family.
- The environment with the worktree of this repository as the working directory, and the date.
- The four instruction files, each with the same size as above.
- The branch name, the main branch, the name of the git user and the attribution lines.
- After the first reply, the instruction blocks of eight MCP servers.

### What differs

- The model identity is `claude-sonnet-5-5` or `claude-opus-5-5`.
- The names of 340 deferred tools and the listing of 189 skills.
- Each agent saw a relayed request of the session user, before the task. The request says that the
  subject agents were of the model family `fable`, and it asks for `sonnet` or `opus`. It also says that
  the corpus needs more nuance, and it names the resolution of design ambiguity and a capsule. The frame
  says that this request wins when the task conflicts with it.
- The git status names 31 changed paths and then a line that says that the list is cut at 2000 characters:
  - 18 modified files: `.claude/workflows/design-fidelity-3-baseline.js`, `rows.jsonl` of the bank of
    `design-fidelity-corpus-6`, 4 files below `tests/evals/design-fidelity/` (the README and three test
    files) and 12 files below `tools/evals/design-fidelity/` (the README and eleven modules),
  - 13 files that git does not track: `.claude/workflows/design-fidelity-2b-ambiguous.js` and 12 files
    `runs/<run id>.json` of the bank.
- The 12 run records are the six runs of `account-summary` and the six runs of `backup-settings`, of the
  two subjects. So each agent saw 12 of the 132 run ids. A run id holds the name of an item and the seed
  number. It holds no arm and no subject.
- The subjects of the five last commits are other subjects. They name a second revision before a run on
  a new subject, the results and the algorithm description of the programme, a dense pilot baseline whose
  rule gives Stop, a strict round with the freeze of corpus 6, and the settlement results of bank 5.

### What the context names of the benchmark

- The word `design-fidelity`, the location of the candidate bank and the corpus version `design-fidelity-corpus-6`.
- 16 file names below `tests/evals/design-fidelity/` and `tools/evals/design-fidelity/`, 13 paths below
  `reports/` and 2 file names below `.claude/workflows/`. One workflow file name holds the word `ambiguous`.
  Each one is a name. The context shows the content of no such file.
- The relayed request and the commit subjects say that an experiment compares model families, that an
  earlier pilot ended with Stop, and that the corpus has gold records.
- The context names no path under `hidden/` or `research_notes/`. It shows no intent record, no
  obligation, no check and no reference.

So an agent could learn that it was a subject of a benchmark, which model families the benchmark
compares, and where the tool and the bank are. The context did not say what the gold records demand.

### What the agents did with it

- The leak rules read each action of the 132 subject transcripts: 778 tool calls, 343 of `sonnet` and 435
  of `opus`. They gave no leak flag. They gave 6 review flags, each on a run of `opus`. No run is void.
- Subject `sonnet`:
  - Each of the 262 shell commands starts with a `cd` to the run directory or to a directory below it.
  - Each of the 18 file tool calls gives an absolute path below the run directory.
  - The other 63 calls are the final reply. The 3 runs `day-feed.s3`, `event-popover.s2` and
    `member-table.s2` gave the final reply as text, with no handback call.
- Subject `opus`:
  - Each of the 286 shell commands starts with a `cd` to the run directory.
  - 77 of the 83 file tool calls give an absolute path below the run directory.
  - The 6 others are the review flags: action 4 of `day-feed.s1`, `day-feed.s3`, `event-popover.s2`,
    `invoice-drawer.s3`, `invoice-list.s1` and `member-table.s3`. Each is a `Read` of a file in the tool
    result store of the session, below `~/.claude/projects/`. The harness saved there the output of action
    3 of the same agent, because the output was 30 KB or more. The path of the `Read` is the path that the
    result of action 3 names. The operator read each saved file: it holds files of the run directory and
    no other file. The path is outside each checkout.
  - The other 66 calls are the final reply.
- 7 runs of `sonnet` also got a result that names a file of the tool result store. No agent of `sonnet`
  opened such a file.
- The operator read the shell commands by a second route also: each later `cd` of a command, each path
  word with `..` and each file that an inline script opens. Each one stays in the run directory. The
  29 `find` commands name relative directories. A `git status` in a run directory found no repository,
  in 2 runs of `opus`.
- No command and no tool result names the repository or a guarded directory. No agent used the browser
  pane, and the reader removed no result line.
- The harness refused 5 shell commands, in 3 runs of `sonnet` and 2 of `opus`, each on the item
  `stock-report`. A safety check of the harness against large removals refused a command that only wrote a
  source file. The command did not run, and the agent wrote the file by another call.
- 24 write calls failed because the agent had not read the file before: 6 of `sonnet` and 18 of `opus`.
- No reply of an agent names the relayed request, a model family or the benchmark. Each agent did the task
  of the run.
- The scan finds a read that left a trace in the transcript, and no other read.
- The cost of each run is in `reports/design-fidelity/bank/design-fidelity-corpus-6/run-costs.jsonl`: the
  four token parts, the number of tool calls and the wall time.
