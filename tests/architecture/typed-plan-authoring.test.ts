/** Verify the shipped local authoring path and its typed handoff. */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { collectCanonicalSkillSet } from '../../src/install/install-skills.js';
import { toCamel } from '../../src/adapters/cli/schema-to-flags.js';
import { DesignArgumentsSchema } from '../../src/projections/views/design-units/read-schema.js';
import { prepareActions } from '../../src/registry/actions/orchestrate/prepare.js';
import { lifecycleViewActions } from '../../src/registry/actions/view/lifecycle.js';
import { evaluatePlanCoverage, evaluatePlanExploration } from '../../src/workflow/design-record/plan-checks.js';
import { PrepareIntentSchema } from '../../src/verbs/prepare/intent.js';
import { readDesignRecord } from '../../src/workflow/design-record/read.js';
import { DesignPlanSchema } from '../../src/workflow/design-record/schema.js';
import { validateDesignRecord } from '../../src/workflow/design-record/validate.js';
import { roleOf } from '../../tools/audit/core/call-shape/census.js';
import { extractSites } from '../../tools/audit/core/call-shape/extract.js';
import { readLiveCallShapeInputs } from '../../tools/audit/core/call-shape/measure.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const CONTENT = path.join(ROOT, 'content');
const RENDERED = path.join(ROOT, 'rendered');
const AUTHORING = ['ideate', 'plan'];
const AUTHORING_FILES = [
  'ideate/SKILL.md',
  'ideate/references/constraint-anchoring.md',
  'ideate/references/design-template.md',
  'ideate/references/worked-example.md',
  'plan/SKILL.md',
  'plan/references/rationalization-refutation.md',
  'plan/references/spec-template.md',
  'plan/references/spec-tracing-guide.md',
  'plan/references/task-template.md',
  'plan/references/testing-strategy-guide.md',
  'plan/references/worked-example.md',
];
const DELEGATE = path.join(CONTENT, 'delivery/skills/delegate');
const DELEGATE_RECIPES = ['SKILL.md', 'references/worked-example.md'];
const registry = readLiveCallShapeInputs(ROOT).registry;
const prepare = prepareActions.find((action) => action.name === 'prepare');
const DESIGN_REF = 'docs/specs/2026-02-28-add-email-validation.md';

const READ_ONLY_CITATION = /^(?:https?:|#|\.?\/?(?:docs|\.remit)\/)/;
const PROSE_RECIPE = /\b(?:ask|assign|delegate|dispatch|have|call|run|invoke|execute|use)\b[^.!?\n]{0,160}\b(?:(?:remit[_ -])?workflow[_ .:-]+(?:init|get|update|checkpoint|transition|describe)|(?:initialize|init|update|checkpoint|transition|start)\b[^.!?\n]{0,40}\b(?:the\s+)?(?:remit\s+)?(?:workflow|stream|phase)|check_[a-z_]+)\b/i;
const CLI_RECIPE = /\bremit\s+(?:workflow|orchestrate|event|view)\b/;
const MCP_METADATA = /^\s*mcp-server:\s*remit\s*$/m;
const LEGACY_TASK_KEYS = 'testingStrategy|exampleTests|propertyTests|benchmarks|characterizationRequired|properties|performanceSLAs|acceptanceTestRef';
const LEGACY_TASK_ASSIGNMENT = new RegExp(
  String.raw`\b(${LEGACY_TASK_KEYS})["']?\s*:\s*(?:true|false|\{|\[)|\b(?:assign|set|add|include|populate)\s+\x60(${LEGACY_TASK_KEYS})\x60`,
  'gi',
);

function read(file: string): string {
  return readFileSync(file, 'utf8');
}

function sourceSkills(): Map<string, string> {
  const index = new Map<string, string>([['_shared', path.join(CONTENT, '_shared')]]);
  for (const domain of readdirSync(CONTENT)) {
    const base = path.join(CONTENT, domain, 'skills');
    if (!existsSync(base)) continue;
    for (const name of readdirSync(base)) {
      const directory = path.join(base, name);
      if (existsSync(path.join(directory, 'SKILL.md'))) index.set(name, directory);
    }
  }
  return index;
}

/** Resolve the references and skill invocations that a reader can follow. */
function edges(file: string, markdown: string, skills: ReadonlyMap<string, string>): string[] {
  const refs = new Set<string>();
  const skillDir = (name: string): string => skills.get(name) ?? path.join('missing-skill', name);
  for (const [, name, relative] of markdown.matchAll(/@skills\/([\w-]+)\/([\w./-]+\.md)\b/g)) {
    if (name !== undefined && relative !== undefined) refs.add(path.join(skillDir(name), relative));
  }
  for (const [, target] of markdown.matchAll(/\]\((?!@skills\/)([^\s)#]+\.md)(?:#[^\s)]*)?\)/g)) {
    if (target !== undefined && !READ_ONLY_CITATION.test(target)) refs.add(path.resolve(path.dirname(file), target));
  }
  for (const [, target] of markdown.matchAll(/`((?:references\/)?[\w.-]+\.md)`/g)) {
    if (target !== undefined) refs.add(path.resolve(path.dirname(file), target));
  }
  for (const match of markdown.matchAll(/\{\{CHAIN next="([\w-]+)"|skill:\s*"remit:([\w-]+)"|Invoke the remit:([\w-]+) skill|Invoke the `([\w-]+)` skill/gi)) {
    const name = match.slice(1).find(Boolean);
    if (name !== undefined) refs.add(path.join(skillDir(name), 'SKILL.md'));
  }
  for (const [, name] of markdown.matchAll(/(?:\/remit:|\{\{COMMAND_PREFIX\}\})([\w-]+)/g)) {
    if (name !== undefined) refs.add(path.join(skillDir(name), 'SKILL.md'));
  }
  return [...refs];
}

function inspect(roots: readonly string[], skills: ReadonlyMap<string, string>, readSource = read) {
  const visited = new Set<string>();
  const findings: string[] = [];
  const pending = [...roots];
  for (const file of pending) {
    if (visited.has(file)) continue;
    visited.add(file);
    if (!existsSync(file)) {
      findings.push(`${file}: unresolved authoring reference`);
      continue;
    }
    const markdown = readSource(file);
    for (const site of extractSites(markdown, registry)) {
      if (site.status === 'harness' || (site.status === 'registered' && roleOf(site.call, registry) === 'read')) continue;
      findings.push(`${file}:${site.line}: ${site.call}`);
    }
    for (const recipe of [PROSE_RECIPE, CLI_RECIPE, MCP_METADATA]) {
      const match = recipe.exec(markdown);
      if (match) findings.push(`${file}: ${match[0]}`);
    }
    for (const match of markdown.matchAll(LEGACY_TASK_ASSIGNMENT)) {
      findings.push(`${file}: unsupported typed task key ${match[1] ?? match[2]}`);
    }
    pending.push(...edges(file, markdown, skills));
  }
  return { visited, findings };
}

function commandPaths(directory: string) {
  return AUTHORING.map((name) => path.join(directory, `${name}.md`));
}

function assertAuthoringGraph(roots: readonly string[], skills: ReadonlyMap<string, string>) {
  const expected = AUTHORING_FILES.map((file) => {
    const [name, ...relative] = file.split('/');
    if (name === undefined) throw new Error(`Expected a skill path: ${file}`);
    const directory = skills.get(name);
    if (directory === undefined) throw new Error(`Missing authoring skill: ${name}`);
    return path.join(directory, ...relative);
  });
  const { visited, findings } = inspect(roots, skills);
  expect(findings).toEqual([]);
  expect([...visited].sort()).toEqual([...roots, ...expected].sort());
}

/** An authoring path holds no call that changes state. It can read, as the plan skill reads the current design units. */
it('Authoring_AllReferencedPlanPaths_HaveNoWorkflowCall', () => {
  const canonical = sourceSkills();
  assertAuthoringGraph(commandPaths(path.join(CONTENT, 'design/commands')), canonical);
  const runtimeNames = readdirSync(path.join(CONTENT, 'harness/runtimes'))
    .filter((file) => file.endsWith('.yaml')).map((file) => path.basename(file, '.yaml'));
  expect(runtimeNames).toEqual(['claude', 'codex', 'copilot', 'cursor', 'generic', 'opencode']);
  for (const runtime of runtimeNames) {
    const installed = collectCanonicalSkillSet(path.join(RENDERED, 'skills'));
    const skills = new Map(installed.map(({ name, dir }) => [name, dir]));
    const aliases = path.join(RENDERED, 'command-aliases', runtime);
    const roots = commandPaths(path.join(RENDERED, 'commands'));
    if (existsSync(aliases)) roots.push(...commandPaths(aliases));
    assertAuthoringGraph(roots, skills);
    const ideate = read(path.join(skills.get('ideate') ?? '', 'SKILL.md'));
    expect(ideate).toMatch(/Load `@skills\/plan\/SKILL\.md` with the spec path and selected depth/);
    for (const file of AUTHORING_FILES.filter((file) => file.includes('/references/'))) {
      const [name, ...relative] = file.split('/');
      expect(read(path.join(skills.get(name ?? '') ?? '', ...relative))).toBe(
        read(path.join(canonical.get(name ?? '') ?? '', ...relative)),
      );
    }
  }
});

/** A workflow call in an authoring skill is a finding, and a read beside it is not. */
it('Authoring_WorkflowCallInThePlanSkill_IsAFindingAndARead_IsNot', () => {
  const roots = commandPaths(path.join(CONTENT, 'design/commands'));
  const skills = sourceSkills();
  const plan = path.join(CONTENT, 'design/skills/plan/SKILL.md');
  const clean = inspect(roots, skills);
  expect(clean.visited.has(plan)).toBe(true);
  expect(read(plan)).toMatch(/^remit design --files /m);
  const seeded = inspect(roots, skills, (file) =>
    file === plan ? `${read(file)}\n\`remit design -q "refund"\`\n\n\`remit prepare --input prepare-request.json\`\n` : read(file));
  const lines = read(plan).split('\n').length;
  expect(seeded.findings).toEqual([`${plan}:${lines + 3}: remit.prepare`]);
});

it('Authoring_RejectsUnsupportedTaskKeyRecipesInReferencedGuide', () => {
  const roots = commandPaths(path.join(CONTENT, 'design/commands'));
  const guide = path.join(CONTENT, 'design/skills/plan/references/testing-strategy-guide.md');
  const skills = sourceSkills();
  const clean = inspect(roots, skills);
  expect(clean.visited.has(guide)).toBe(true);
  expect(clean.findings).toEqual([]);

  const badRecipes = [
    'Assign `propertyTests: false` for content tasks.',
    'A task can use `propertyTests: true` alongside its test layer.',
    'Assign `characterizationRequired: true` for an existing behavior.',
    'Add `testingStrategy` to each task.',
  ];
  const seeded = inspect(roots, skills, (file) =>
    file === guide ? `${read(file)}\n${badRecipes.join('\n')}\n` : read(file));
  expect(seeded.findings).toEqual([
    `${guide}: unsupported typed task key propertyTests`,
    `${guide}: unsupported typed task key propertyTests`,
    `${guide}: unsupported typed task key characterizationRequired`,
    `${guide}: unsupported typed task key testingStrategy`,
  ]);
});

function templateFences(source: string, marker: string, language: string) {
  const fence = new RegExp(`^${marker}${language}\\n([\\s\\S]*?)\\n${marker}$`, 'gm');
  return [...source.matchAll(fence)].map((match) => match[1] ?? '');
}

function authoredMarkdown(): string {
  const references = path.join(CONTENT, 'design/skills/plan/references');
  const [spec] = templateFences(read(path.join(references, 'spec-template.md')), '````', 'markdown');
  const tasks = templateFences(read(path.join(references, 'task-template.md')), '```', 'json');
  expect(tasks).toHaveLength(2);
  if (!spec?.includes('__TASK_OBJECTS__')) throw new Error('The spec template needs a task insertion marker.');
  return spec.replace('[Feature Name]', 'Validate imports').replace('__TASK_OBJECTS__', tasks.join(',\n    '));
}

function typedSnapshot(markdown: string) {
  const parsed = readDesignRecord(Buffer.from(markdown), DESIGN_REF);
  if (parsed.kind !== 'typed') throw new Error(`Expected typed Markdown: ${JSON.stringify(parsed)}`);
  return parsed.snapshot;
}

it('Templates_AuthoredTypedExample_Parses', () => {
  const deep = authoredMarkdown();
  const standard = deep.replace(/^### Exploration\n[\s\S]*?(?=^### Alternatives)/m, '');
  const thin = standard.replace(/^### Chosen Approach\n[\s\S]*?(?=^### DR-1)/m, '')
    .replace(/^### Technical Design\n[\s\S]*?(?=^## Decomposition)/m, '');
  expect(new Set([deep, standard, thin]).size).toBe(3);
  for (const markdown of [thin, standard, deep]) {
    const snapshot = typedSnapshot(markdown);
    expect(validateDesignRecord(snapshot).passed).toBe(true);
    expect(snapshot.requirements).toEqual(['DR-1', 'DR-2']);
    expect(snapshot.definitions.map(({ id }) => id)).toEqual(snapshot.requirements);
    expect(snapshot.tasks.map(({ span: _span, ...task }) => task)).toEqual([
      {
        id: 'T-01', title: 'Validate required fields', implements: ['DR-1'], blockedBy: [],
        files: ['src/import/validate.ts'], testFiles: ['tests/acceptance/import-required.test.ts'],
        riskTier: 'medium', boundaryTouching: false, testLayer: 'acceptance', parallelizable: true,
        acceptance: ['Report the first missing required field before writing the record.'],
        instructions: 'Validate required fields before any persistence. Cover a record with a missing field.',
      },
      {
        id: 'T-02', title: 'Reject duplicate identifiers', implements: ['DR-2'], blockedBy: ['T-01'],
        files: ['src/import/import.ts'], testFiles: ['tests/integration/import-duplicates.test.ts'],
        riskTier: 'high', boundaryTouching: true, testLayer: 'integration', parallelizable: false,
        acceptance: ['Report a duplicate identifier and persist only the first record.'],
        instructions: 'Reuse the required-field validator. Verify the import boundary with two records that share an identifier.',
      },
    ]);
    expect(evaluatePlanCoverage(snapshot).edges).toEqual([
      { requirementId: 'DR-1', taskId: 'T-01' }, { requirementId: 'DR-2', taskId: 'T-02' },
    ]);
    expect(evaluatePlanExploration(snapshot).passed).toBe(markdown === deep);
  }
  const secondFence = '\n```remit-plan-v1\n{}\n```\n';
  expect(readDesignRecord(Buffer.from(deep + secondFence), DESIGN_REF).kind).toBe('invalid');
  const demonstration = '\n> ```remit-plan-v1\n> {}\n> ```\n';
  expect(typedSnapshot(deep + demonstration).tasks).toHaveLength(2);
  expect(typedSnapshot(deep + '\n ').digest).not.toBe(typedSnapshot(deep).digest);
});

/**
 * The template writes the answers to the open points into the typed plan block only.
 * Each status has an example, and no Markdown section repeats the list.
 */
it('Templates_AuthoredDecisions_AreTypedInThePlanBlockOnly', () => {
  const markdown = authoredMarkdown();
  const snapshot = typedSnapshot(markdown);
  expect(validateDesignRecord(snapshot).passed).toBe(true);
  expect(snapshot.decisions?.map(({ span: _span, ...decision }) => decision)).toEqual([
    expect.objectContaining({ id: 'D-1', status: 'approved', appliesTo: ['DR-1'], round: 1 }),
    expect.objectContaining({ id: 'D-2', status: 'answered', answer: 'Compare without case.', appliesTo: ['DR-2'], round: 1 }),
    expect.objectContaining({ id: 'D-3', status: 'delegated', appliesTo: ['T-02'], round: 1 }),
  ]);
  expect(snapshot.decisions?.[0]).not.toHaveProperty('answer');
  expect(markdown).not.toMatch(/^#+ Decisions\b/m);
  expect(markdown).not.toMatch(/^\| ID \| Question \|/m);
  const empty = markdown.replace(/"decisions": \[[\s\S]*?\n {2}\]/, '"decisions": []');
  expect(empty).not.toBe(markdown);
  const emptySnapshot = typedSnapshot(empty);
  expect(validateDesignRecord(emptySnapshot).passed).toBe(true);
  expect(emptySnapshot.decisions).toEqual([]);
  const unanswered = markdown.replace('"answer": "Compare without case.", ', '');
  expect(validateDesignRecord(typedSnapshot(unanswered)).findings).toEqual([
    expect.objectContaining({ code: 'INVALID_DECISION_STRUCTURE', decisionIds: ['D-2'] }),
  ]);
});

/**
 * The plan, oneshot and delegate skills name one source for the decisions: the typed list, then the task context.
 * No skill tells the agent to keep or copy a Markdown Decisions section.
 */
it('Skills_Decisions_HaveOneTypedSource', () => {
  const plan = read(path.join(CONTENT, 'design/skills/plan/SKILL.md'));
  const oneshot = read(path.join(CONTENT, 'delivery/skills/oneshot/SKILL.md'));
  const delegate = read(path.join(DELEGATE, 'SKILL.md'));
  const prompt = read(path.join(DELEGATE, 'references/implementer-prompt.md'));
  expect(plan).toMatch(/into the `decisions` list of the plan block/);
  expect(plan).toMatch(/write an empty `decisions` list/);
  expect(oneshot).toMatch(/into the `decisions` list before you take the digest/);
  expect(oneshot).toMatch(/taskContext\.boundKnowledge\.decisions/);
  expect(delegate).toMatch(/`taskContext\.boundKnowledge\.decisions` holds/);
  expect(delegate).toMatch(/`taskContext\.boundKnowledge\.delegatedChoices` holds each `delegated` point/);
  expect(delegate).toMatch(/`decisions\.unbound`/);
  expect(prompt).toMatch(/boundKnowledge\.decisions\[\]\.text/);
  for (const [name, body] of Object.entries({ plan, oneshot, delegate, prompt })) {
    expect(body, name).not.toMatch(/Decisions (?:section|heading)/);
    expect(body, name).not.toMatch(/\bcopy into each packet the rows\b/);
  }
  const [example] = templateFences(oneshot, '```', 'json').filter((block) => block.includes('"workflow"'));
  if (example === undefined) throw new Error('The oneshot skill needs its typed plan example.');
  const parsed = DesignPlanSchema.safeParse(JSON.parse(example));
  expect(parsed.success).toBe(true);
  expect(parsed.data?.decisions).toEqual([]);
});

/** The flags of each `remit design` command of a text, as the argument names of the design action. */
function designFlagsOf(text: string): string[] {
  const design = lifecycleViewActions.find((action) => action.name === 'design');
  if (design === undefined) throw new Error('Missing registered design action.');
  const aliases = new Map<string, string>(Object.entries(design.cli?.flags ?? {}).flatMap(([name, flag]): [string, string][] =>
    flag.alias === undefined ? [] : [[`-${flag.alias}`, name]]));
  return [...text.matchAll(/remit design ([^`\n]+)/g)].flatMap((match) =>
    (match[1] ?? '').split(/\s+/).filter((token) => token.startsWith('-') && token !== '--json')
      .map((token) => (token.startsWith('--') ? toCamel(token.slice(2)) : aliases.get(token) ?? token)));
}

/**
 * Before it asks, the plan skill reads the current design units for the files of the change one time.
 * It states each live decision as settled and asks no question about it, and it proposes a `supersedes` for each replaced unit.
 */
it('Plan_ReadsTheCurrentUnitsOnceBeforeItAsks', () => {
  const plan = read(path.join(CONTENT, 'design/skills/plan/SKILL.md'));
  const readAt = plan.indexOf('```bash\nremit design --files <file>,<file> --json\n```');
  const settled = plan.indexOf('**A live decision is settled.**');
  const questions = plan.indexOf('Send at most 12 of these points in one message');
  expect(readAt).toBeGreaterThan(-1);
  expect(readAt).toBeLessThan(settled);
  expect(settled).toBeLessThan(questions);
  expect(plan).toMatch(/Do not ask about its point again\. State it in the message as settled/);
  expect(plan).toMatch(/that no live decision settles/);
  expect(plan).toMatch(/\*\*A unit that the change replaces gets a proposed `supersedes`\.\*\*/);
  expect(plan).toMatch(/Planning makes no call that changes state\. Its one Remit call is the read of the current design units\./);
  expect(designFlagsOf(plan).sort()).toEqual(['current', 'files', 'path']);
  for (const key of designFlagsOf(plan)) expect(Object.keys(DesignArgumentsSchema.shape)).toContain(key);
});

/**
 * The plan skill proposes a check for a rule over inputs. It takes the limits of the domain and shows the table as the default.
 * The template example of a check is a sound decision, and the approval digest covers each expected value of its table.
 */
it('Plan_RuleOverInputs_GetsAProposedCheckWithATable', () => {
  const plan = read(path.join(CONTENT, 'design/skills/plan/SKILL.md'));
  const template = read(path.join(CONTENT, 'design/skills/plan/references/spec-template.md'));
  const proposal = plan.indexOf('**A rule over inputs gets a proposed check.**');
  expect(proposal).toBeGreaterThan(plan.indexOf('Send at most 12 of these points in one message'));
  expect(proposal).toBeLessThan(plan.indexOf('The user replies one time in plain words.'));
  expect(plan).toMatch(/Take the inputs at the limits of the input domain/);
  expect(plan).toMatch(/The `propertyRef` of the testgen request of the build is the reference of the decision\./);
  expect(plan).toMatch(/Add a row on each side of each threshold/);
  expect(plan).toMatch(/a short table of these cases, for example `0 gives 0, 99 gives 99, 100 gives 99\+, 1000 gives 99\+`/);
  expect(plan).toMatch(/The user corrects a row in plain words/);
  expect(plan).toMatch(/A point that fixes one value has no domain\. It gets no check, or a `test` check/);
  expect(plan).toMatch(/Write the corrected table into the `check` of its decision, so that the approval covers each expected value\./);
  const [example] = templateFences(template, '```', 'json').filter((block) => block.includes('"check"'));
  if (example === undefined) throw new Error('The spec template needs an example of a check.');
  const markdown = authoredMarkdown().replace('"decisions": [\n', `"decisions": [\n    ${example.replace(/\n\s*/g, ' ')},\n`);
  const snapshot = typedSnapshot(markdown);
  expect(validateDesignRecord(snapshot)).toEqual({ passed: true, findings: [] });
  expect(snapshot.decisions?.[0]?.check).toMatchObject({ kind: 'testgen', cases: [{ input: '0' }, { input: '99' }, { input: '100' }, { input: '1000' }] });
  const edited = markdown.replace('{ "input": "100", "expected": "99+" }', '{ "input": "100", "expected": "100" }');
  expect(edited).not.toBe(markdown);
  expect(typedSnapshot(edited).digest).not.toBe(snapshot.digest);
});

/** The delegate skill builds each worker packet from the design read of its task, and the worker makes no call. */
it('Delegate_PacketComesFromTheDesignReadOfTheTask', () => {
  const delegate = read(path.join(DELEGATE, 'SKILL.md'));
  const prompt = read(path.join(DELEGATE, 'references/implementer-prompt.md'));
  const extraction = delegate.split('### Task extraction\n')[1]?.split('\n## ')[0] ?? '';
  expect(extraction).toContain('```bash\nremit design -f <featureId> -t <taskId> --json\n```');
  expect(extraction).toMatch(/the worker makes no call and reads no design file/);
  expect(delegate).toMatch(/A worker makes no Remit call\./);
  expect(designFlagsOf(extraction)).toEqual(['featureId', 'taskId']);
  expect(prompt).toMatch(/## Design Units\n\[The design read of the task/);
  expect(prompt).toMatch(/make no Remit call, and read no design file/);
  expect(prompt).toMatch(/"decision": "D-3"/);
});

/**
 * The pull request skill writes the Design Decisions section from the decisions export of the workflow, one bullet for each decision.
 * The mirror for Claude Code holds the same text, and the read names only arguments that the design action takes.
 */
it('WritePr_DesignDecisionsComeFromTheExport', () => {
  const skill = read(path.join(ROOT, '.agents/skills/write-pr/SKILL.md'));
  expect(read(path.join(ROOT, '.claude/skills/write-pr/SKILL.md'))).toBe(skill);
  const before = skill.split('## Before you write\n')[1]?.split('\n## ')[0] ?? '';
  expect(before).toContain('```bash\nremit design -f <featureId> --export decisions --json\n```');
  expect(designFlagsOf(before).sort()).toEqual(['export', 'featureId']);
  expect(DesignArgumentsSchema.safeParse({ featureId: 'feat', export: 'decisions' }).success).toBe(true);
  const section = skill.split('### Design Decisions (descriptive)\n')[1]?.split('\n### ')[0] ?? '';
  expect(section).toMatch(/^When the export holds decisions, write this section from the export, not from memory\./m);
  expect(section).toMatch(/one bullet for each decision of the export, in the order of the export/);
  expect(section).toMatch(/Do not leave out a decision of the export, and do not add a decision that it does not hold\./);
});

/** The final report of the delegate and oneshot skills lists each delegated point with the choice, so the person can correct one in words. */
it('FinalReport_ListsEachDelegatedPointWithTheChoice', () => {
  const delegate = read(path.join(DELEGATE, 'SKILL.md'));
  const oneshot = read(path.join(CONTENT, 'delivery/skills/oneshot/SKILL.md'));
  const report = delegate.split('### The final report\n')[1]?.split('\n## Corrections')[0] ?? '';
  expect(report).toMatch(/lists each delegated point of the plan, with what the workers chose/);
  const finish = oneshot.split('## Step 5: Finish\n')[1]?.split('\n## Anti-patterns')[0] ?? '';
  expect(finish).toMatch(/lists each delegated point of the plan, with what you chose/);
  for (const text of [report, finish]) {
    expect(text).toContain('## Delegated choices\n\n- D-');
    expect(text).toMatch(/from the `rationale` entries of the settled claim/);
    expect(text).toMatch(/The person can correct a choice in plain words\./);
  }
});

/**
 * A correction never edits a unit. Before settle it is a deviation. After settle it is a new workflow whose decision supersedes the earlier unit.
 * Neither skill prepares the settled workflow again or writes a design revision, and the history read names only arguments that the design action takes.
 */
it('Correction_AfterSettle_IsANewWorkflowThatSupersedesTheEarlierUnit', () => {
  const delegate = read(path.join(DELEGATE, 'SKILL.md'));
  const oneshot = read(path.join(CONTENT, 'delivery/skills/oneshot/SKILL.md'));
  const correction = delegate.split('### A correction from the person\n')[1]?.split('\n---\n')[0] ?? '';
  const finish = oneshot.split('## Step 5: Finish\n')[1]?.split('\n## Anti-patterns')[0] ?? '';
  expect(correction).toMatch(/\| Before settle \| A deviation, in the loop that exists\./);
  expect(correction).toMatch(/\| After settle \| A new workflow with a new feature ID\. Its plan holds a decision with a `supersedes` that names the earlier unit/);
  expect(finish).toMatch(/\*\*Before settle\*\*, the correction is a deviation, in the loop that exists\./);
  expect(finish).toMatch(/\*\*After settle\*\*, the correction is a new workflow with a new feature ID\. Its plan holds a decision with a `supersedes` that names the earlier unit/);
  for (const text of [correction, finish]) {
    expect(text).toMatch(/A unit is never edited\. A new decision supersedes it/);
    expect(text).toMatch(/Do not prepare the settled workflow again: prepare refuses/);
    expect(text).toMatch(/Do not write a design revision for the correction/);
    expect(text).toContain('remit design --history <earlier featureId>#<decision id> --json');
    expect(designFlagsOf(text)).toEqual(['history']);
  }
  expect(DesignArgumentsSchema.safeParse({ history: 'earlier#D-1' }).success).toBe(true);
});

const initialBytes = authoredMarkdown();
const editedBytes = initialBytes.replace('persists them.', 'persists or indexes them.');
const sha256 = (markdown: string) => createHash('sha256').update(markdown).digest('hex');
const digests = new Map([
  ['approvedFileSha256', sha256(initialBytes)],
  ['approvedCurrentFileSha256', sha256(editedBytes)],
  ['approvedVerificationProfileSha256', 'a'.repeat(64)],
]);

/** Replace each digest input of a recipe, written as a quoted placeholder, with its digest. */
function withDigests(block: string): string {
  let text = block;
  for (const [name, digest] of digests) text = text.replaceAll(`"<${name}>"`, JSON.stringify(digest));
  return text;
}

/** The prepare request files of a recipe: each JSON block with an `intent`, parsed by the registered prepare schema. */
function recipes(relative: string) {
  if (prepare === undefined) throw new Error('Missing registered prepare schema.');
  const source = read(path.join(DELEGATE, relative));
  const blocks = templateFences(source, '```', 'json').filter((block) => block.includes('"intent"'));
  expect(blocks).toHaveLength(2);
  return blocks.map((block) => {
    const input: unknown = JSON.parse(withDigests(block));
    const parsed = prepare.schema.parse(input);
    return { featureId: parsed.featureId, repoRoot: parsed.repoRoot, intent: PrepareIntentSchema.parse(parsed.intent) };
  });
}

it('Delegate_BootstrapRetry_KeepsEntryIntent', () => {
  for (const file of DELEGATE_RECIPES) {
    const [first] = recipes(file);
    expect(first).toMatchObject({
      intent: {
        mode: 'bootstrap', workflowType: 'feature', baseRef: expect.any(String), designRef: expect.stringMatching(/^docs\/specs\//),
        designDepth: 'standard', approval: { decision: 'approved', designDigest: typedSnapshot(initialBytes).digest },
      },
    });
    const source = read(path.join(DELEGATE, file));
    expect(source).toMatch(/resend the identical saved bootstrap request/i);
    expect(source).toMatch(/original approval and depth/i);
  }
});

it('Delegate_PlanEdit_UsesCompileMode', () => {
  for (const file of DELEGATE_RECIPES) {
    const [first, continuation] = recipes(file);
    expect(continuation).toMatchObject({
      featureId: first?.featureId, repoRoot: first?.repoRoot,
      intent: {
        mode: 'compile', designDepth: 'standard', designRef: first?.intent?.designRef,
        approval: { decision: 'approved', designDigest: typedSnapshot(editedBytes).digest },
      },
    });
    expect(continuation?.intent?.approval.designDigest).not.toBe(first?.intent?.approval.designDigest);
    expect(read(path.join(DELEGATE, file))).toMatch(/approv(?:e|al)[^.]+(?:new|edited)[^.]+bytes/i);
  }
});
