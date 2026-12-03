export const meta = {
  name: 'ds-w0-criteria-command',
  description: 'W0 of W-autonomous-record.md: an agent on claude-opus-5-5 builds the command diverge criteria-check, and an agent on claude-sonnet-5-5 checks it',
  whenToUse: 'Args: { repo, scratch }. Changes files under tools/evals/design-fidelity/ only and commits nothing.',
  phases: [
    { title: 'Build', detail: 'claude-opus-5-5 writes the module and wires the command' },
    { title: 'Check', detail: 'claude-sonnet-5-5 runs the command on a second item and reads the diff' },
    { title: 'Fix', detail: 'claude-opus-5-5 repairs each blocking fault, one round' },
  ],
}

const REPO = args.repo
const SCRATCH = args.scratch
const BUILT = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['built', 'blocked'] },
    files: { type: 'array', items: { type: 'string' } },
    usage: { type: 'string' },
    checks: { type: 'string' },
    notes: { type: 'string' },
  },
  required: ['status', 'files', 'usage', 'checks'],
}
const CHECKED = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['pass', 'faults'] },
    faults: { type: 'array', items: { type: 'object', properties: { blocking: { type: 'boolean' }, where: { type: 'string' }, what: { type: 'string' } }, required: ['blocking', 'where', 'what'] } },
    evidence: { type: 'string' },
  },
  required: ['verdict', 'faults', 'evidence'],
}

const SPEC = `THE COMMAND
npm run -s eval:design-fidelity -- diverge criteria-check --item <family/item> --variant <variant id> --criteria <dir> --out <file> [--tree <label>=<dir>]... [--only <comma list of base,conforming,violating,tree>]

It runs test files on trees of one corpus item, with no model, and writes what each run gave.
- <dir> of --criteria holds test files with names that end in .test.js. Each one is an ES module that uses node:test. A file <stem>.test.js can have a sibling directory <stem>.counter/ . That directory is an overlay: files at paths relative to the project root.
- Targets:
  - "base": the work directory of the item for that variant, as a subject gets it. Use the function that prepare-run uses to make that tree (read run-arm.ts, materialize.ts and tree.ts).
  - "conforming": that tree with the conforming reference overlay of the item (hidden/references/conforming, with its deletes).
  - "violating:<id>": one target for each violating reference of the item whose "violates" is a latent obligation of the variant, that is a "blurred" or a "removed" id of the variant in hidden/references.json. The tree is the base tree with that overlay.
  - "<label>" for each --tree <label>=<dir>: a copy of that directory. Never write into the given directory.
  - "<target>+counter", for the target "conforming" and for each --tree target, and only for a test file that has a .counter directory: the same tree with the counter overlay copied over it.
- For each test file and each target: copy the test file to criteria/<stem>.test.js inside a temporary copy of the tree, and run "node --test criteria/<stem>.test.js" with that tree as the working directory and a time limit of 60 seconds. The outcome is "pass" for exit code 0, "fail" for each other exit code, and "timeout".
- Write to --out one JSON object: { itemId, variant, latent: [{ obligationId, violatedBy }], files: [{ file, counter (boolean), results: { <target>: { outcome, tail } } }] }. "tail" is the last 400 characters of the output of the run. The order of files and of targets is fixed. Print one JSON line: { files, targets }.
- Remove each temporary tree. Print no content of an overlay.`

const RULES = `RULES
- The repository is ${REPO}. Begin each shell command with "cd ${REPO} &&". Change files under tools/evals/design-fidelity/ only. Do not edit a file under tests/, src/ or reports/. Do not commit, and do not change a branch.
- Put the code in a new module tools/evals/design-fidelity/differential/criteria.ts and wire the command in tools/evals/design-fidelity/differential/r2-cli.ts as the other commands of that file are wired (the set R2_COMMANDS, the flags, and one branch of r2Cli).
- Strict TypeScript with no "any". A comment is a file header or a /** */ description directly above a declaration, and nowhere else. Write comments in short plain sentences of at most 25 words, with no semicolon and without the words should, would, may, might, could, and with no contraction.
- Never run the whole test suite. Never start a model command line client. Use the scratch directory ${SCRATCH} for each file that is not code of the tool.`

phase('Build')
let built = await agent(`You add one command to the benchmark tool of this repository.
${SPEC}

${RULES}

STEPS
1. Read tools/evals/design-fidelity/differential/r2-cli.ts, tools/evals/design-fidelity/run-arm.ts, tools/evals/design-fidelity/tree.ts, tools/evals/design-fidelity/materialize.ts and tools/evals/design-fidelity/audit-gold.ts (how it builds the tree of a reference).
2. Write the module and wire the command.
3. Run "npm run typecheck" and "npm run lint:comments". Repair each fault that your change causes.
4. Run "npm run test:files -- tests/evals/design-fidelity/cli.test.ts tests/evals/design-fidelity/run-arm.test.ts". If a test must change, do not edit it: report it in "notes".
5. Smoke test with the item activity-feed/day-feed and the variant ambiguous. In ${SCRATCH}/smoke-a write always-pass.test.js (one test that passes), always-fail.test.js (one test that fails) and reads-brief.test.js (a test that passes when BRIEF.md exists in the working directory). Give always-pass a directory always-pass.counter/ with one harmless file. Run the command with --out ${SCRATCH}/smoke-a.json and check each outcome: always-pass passes on each target, always-fail fails on each target, and "conforming+counter" exists for always-pass only.
Return the status, each file that you changed, the exact usage line, what each check printed in short, and notes.`, { label: 'build:criteria-check', phase: 'Build', model: 'claude-opus-5-5', schema: BUILT })

if (!built || built.status !== 'built') return { status: 'blocked', built }

phase('Check')
const checkPrompt = (round) => `You check a new command of the benchmark tool of the repository ${REPO}. You do not edit a file of the repository. Begin each shell command with "cd ${REPO} &&". Never run the whole test suite. Never start a model command line client.
${SPEC}

WHAT THE BUILDER REPORTED
Files: ${JSON.stringify(built.files)}
Usage: ${built.usage}

CHECK ${round}
1. Read "git diff" and "git status --short". Each changed or new file is under tools/evals/design-fidelity/ . No comment sits inside a function body or at the end of a code line. No "any".
2. Run "npm run typecheck" and "npm run lint:comments" and report each fault that names a changed file.
3. In ${SCRATCH}/smoke-b${round} write always-pass.test.js, always-fail.test.js and base-differs.test.js for the item team-members/member-table, variant ambiguous. base-differs reads package.json of the working directory and passes when it parses. Give always-fail a directory always-fail.counter/ with one harmless file. Run the command with --out ${SCRATCH}/smoke-b${round}.json and also with one --tree copy=${SCRATCH}/smoke-b${round}-tree, where that directory is a copy that you make of ${REPO}/tests/evals/design-fidelity/corpus/team-members/member-table/base .
4. Read the JSON. Check: the targets hold "base", "conforming", one "violating:<id>" for each latent obligation of the variant, and "copy". "conforming+counter" and "copy+counter" exist for always-fail only. always-pass passes on each target and always-fail fails on each one. The given tree directory did not change. No temporary tree is left behind in the system temporary directory by this run.
A fault is blocking when the command gives a wrong outcome, misses a target, writes outside a temporary tree, or when typecheck or the comment lint fails on a changed file.
Return the verdict, each fault, and the evidence in short.`
let checked = await agent(checkPrompt(1), { label: 'check:1', phase: 'Check', model: 'claude-sonnet-5-5', schema: CHECKED })
let blocking = checked ? checked.faults.filter((f) => f.blocking) : [{ blocking: true, where: 'check', what: 'the check agent gave no result' }]

if (checked && blocking.length > 0) {
  phase('Fix')
  const fixed = await agent(`You repair a command that you built in the benchmark tool of this repository.
${SPEC}

${RULES}

A second agent checked the command and found these blocking faults:
${blocking.map((f) => `- ${f.where}: ${f.what}`).join('\n')}

Repair each one. Run "npm run typecheck" and "npm run lint:comments" again. Run the smoke test of ${SCRATCH}/smoke-a again.
Return the status, each file that you changed in total, the exact usage line, what each check printed in short, and notes.`, { label: 'fix:criteria-check', phase: 'Fix', model: 'claude-opus-5-5', schema: BUILT })
  if (fixed) built = fixed
  checked = await agent(checkPrompt(2), { label: 'check:2', phase: 'Check', model: 'claude-sonnet-5-5', schema: CHECKED })
  blocking = checked ? checked.faults.filter((f) => f.blocking) : [{ blocking: true, where: 'check', what: 'the check agent gave no result' }]
}
return { status: blocking.length === 0 ? 'verified' : 'faults', built, checked }
