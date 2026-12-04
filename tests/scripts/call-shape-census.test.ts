// The call-shape extractor and census over hand-built fixtures.
//
// The live census shows only that the current skills resolve. These cases show that the census can fail.
// The census gives an error for a counted action that the registry does not serve, and for a path with nothing to count.
// It also gives an error when a path names a removed call, and when no path and no exclusion names a new call.
//
// A workflow call in an authoring skill and a runbook fetch in any skill are errors too.
// A read is a call that the registry marks read-only. It is counted apart, and an authoring skill can hold it.

import { describe, it, expect } from 'vitest';
import { extractSites, type RegistrySnapshot } from '../../tools/audit/core/call-shape/extract.js';
import {
  buildCallShapeCensus,
  roleOf,
  type CensusInputs,
  type CensusModel,
  type WorkflowModel,
} from '../../tools/audit/core/call-shape/census.js';

const REGISTRY: RegistrySnapshot = {
  counts: { tools: 2, visibleTools: 2, actions: 7 },
  tools: [
    { name: 'fixture_gates', hidden: false, actions: ['check_gate', 'describe', 'finish', 'runbook'], reads: ['describe'] },
    { name: 'fixture_state', hidden: false, actions: ['describe', 'transition', 'update'], reads: ['describe'] },
  ],
};

const SKILL_PATH = 'fixture/SKILL.md';

const FIXTURE = [
  '# Fixture skill',
  '',
  'Fetch the chain: `fixture_gates({ action: "runbook", id: "fixture-chain" })`',
  '',
  '```typescript',
  'mcp__plugin_remit_remit__fixture_gates({',
  '  action: "check_gate",',
  '  target: "one"',
  '})',
  '```',
  '',
  'For each task, load `@skills/implementer/SKILL.md`.',
  '',
  'Record it via `fixture_state update` with the result.',
  '',
  '```text',
  'action: "transition", target: "done"',
  '```',
  '',
  'On failure, re-run: `fixture_gates({ action: "check_gate", target: "two" })`',
  '',
].join('\n');

/** The census fixture: the extractor fixture with no runbook fetch, so its lines keep their numbers. */
const CENSUS_FIXTURE = FIXTURE.replace(
  'Fetch the chain: `fixture_gates({ action: "runbook", id: "fixture-chain" })`',
  'The chain has no runbook.',
);

const WORKFLOW: WorkflowModel = {
  id: 'fixture',
  skills: ['fx'],
  boundary: { label: 'transition to done', cite: { source: 'fx', needle: 'target: "done"' } },
  normal: [
    { kind: 'site', ref: { source: 'fx', call: 'fixture_gates.check_gate', at: 'target: "one"' } },
    { kind: 'site', ref: { source: 'fx', call: 'native:load-skill:implementer', at: '@skills/implementer/' }, per: 'perTask' },
    { kind: 'site', ref: { source: 'fx', call: 'fixture_state.update', at: '`fixture_state update`' } },
    { kind: 'site', ref: { source: 'fx', call: 'fixture_state.transition', at: 'action: "transition"' } },
  ],
  exceptions: [
    {
      id: 'gate-fails',
      label: 'the gate fails and is re-run',
      trigger: { source: 'fx', needle: 'On failure, re-run:' },
      through: 'fixture_gates.check_gate',
      extra: [{ kind: 'site', ref: { source: 'fx', call: 'fixture_gates.check_gate', at: 'target: "two"' } }],
      reentersNormalPath: false,
      why: 'one re-run',
    },
  ],
  conditional: [],
  excluded: [],
};

function modelWith(workflow: WorkflowModel, authoring: readonly string[] = []): CensusModel {
  return { sources: { fx: SKILL_PATH }, authoring, workflows: [workflow] };
}

function inputsFor(text: string): CensusInputs {
  return { sourceTexts: { [SKILL_PATH]: text }, registry: REGISTRY };
}

describe('call-shape extractor', () => {
  it('CallShapeExtractor_EachSpelling_IsLocatedWithItsToolAndAction', () => {
    const sites = extractSites(FIXTURE, REGISTRY).map(({ line, endLine, call, pattern, status }) => ({
      line,
      endLine,
      call,
      pattern,
      status,
    }));
    expect(sites).toEqual([
      { line: 3, endLine: 3, call: 'fixture_gates.runbook', pattern: 'call-expression', status: 'registered' },
      { line: 6, endLine: 9, call: 'fixture_gates.check_gate', pattern: 'call-expression', status: 'registered' },
      { line: 12, endLine: 12, call: 'native:load-skill:implementer', pattern: 'skill-handoff', status: 'harness' },
      { line: 14, endLine: 14, call: 'fixture_state.update', pattern: 'tool-verb-span', status: 'registered' },
      { line: 17, endLine: 17, call: 'fixture_state.transition', pattern: 'bare-action-key', status: 'registered' },
      { line: 20, endLine: 20, call: 'fixture_gates.check_gate', pattern: 'call-expression', status: 'registered' },
    ]);
  });

  it('CallShapeExtractor_ProseSpellings_ResolveOrFlagWithoutCountingMentions', () => {
    const text = [
      '`remit:fixture_state` `action: "transition"` after review.',
      'Then `fixture_state` `set` the phase.',
      'A bare `action: "describe"` names no single tool.',
      'Manual `fixture_state` calls are not needed.',
      '```bash',
      'git push',
      '```',
      'The coordinator can use a subagent. Load `@skills/review/SKILL.md` after execution.',
    ].join('\n');
    expect(extractSites(text, REGISTRY).map(({ line, endLine, call, status }) => ({ line, endLine, call, status }))).toEqual([
      { line: 1, endLine: 1, call: 'fixture_state.transition', status: 'registered' },
      { line: 2, endLine: 2, call: 'fixture_state.set', status: 'unregistered' },
      { line: 3, endLine: 3, call: '?.describe', status: 'ambiguous' },
      { line: 5, endLine: 7, call: 'native:Bash', status: 'harness' },
      { line: 8, endLine: 8, call: 'native:load-skill:review', status: 'harness' },
    ]);
  });
});

describe('call-shape extractor inside fences', () => {
  it('CallShapeExtractor_TokensInsideAShellFence_AreOneHarnessCallNotSeveral', () => {
    const text = [
      '```bash',
      'echo \'fixture_gates({ action: "finish" })\'',
      'echo \'action: "update"\'',
      '```',
      '',
      '```typescript',
      'fixture_gates({ action: "finish" })',
      '```',
    ].join('\n');
    const sites = extractSites(text, REGISTRY);
    expect(
      sites.map(({ line, endLine, call, pattern }) => ({ line, endLine, call, pattern })),
    ).toEqual([
      { line: 1, endLine: 4, call: 'native:Bash', pattern: 'shell-fence' },
      { line: 7, endLine: 7, call: 'fixture_gates.finish', pattern: 'call-expression' },
    ]);
  });
});

describe('call-shape census', () => {
  it('CallShapeCensus_FixtureModel_CountsLoopsAsFormulas', () => {
    const { census, errors } = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(WORKFLOW));
    expect(errors).toEqual([]);
    const [workflow] = census.workflows;
    expect(workflow?.normal.calls.map((call) => `${call.call}/${call.role}/${call.per}`)).toEqual([
      'fixture_gates.check_gate/workflow/once',
      'native:load-skill:implementer/native/perTask',
      'fixture_state.update/workflow/once',
      'fixture_state.transition/workflow/once',
    ]);
    expect(workflow?.normal.counts.workflow).toEqual({ fixed: 3, perTask: 0, perPr: 0, formula: '3', atUnit: 3 });
    expect(workflow?.normal.counts.native.formula).toBe('1*tasks');
    expect(workflow?.normal.counts.read.formula).toBe('0');
    expect(workflow?.exceptions[0]?.counts.workflow.formula).toBe('2');
    expect(census.summary.map((row) => row.workflow)).toEqual(['fixture']);
    expect(census.sites[SKILL_PATH]?.every((site) => site.dispositions.length > 0)).toBe(true);
  });

  it('CallShapeCensus_CountedUnknownAction_IsRefusedNotCounted', () => {
    const seeded = CENSUS_FIXTURE.replace('action: "check_gate",\n  target: "one"', 'action: "check_gatee",\n  target: "one"');
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      normal: [
        { kind: 'site', ref: { source: 'fx', call: 'fixture_gates.check_gatee', at: 'target: "one"' } },
        ...WORKFLOW.normal.slice(1),
      ],
      exceptions: [],
      excluded: [
        {
          ref: { source: 'fx', call: 'fixture_gates.check_gate', at: 'target: "two"' },
          kind: 'restatement',
          why: 'fixture',
        },
      ],
    };
    const { errors } = buildCallShapeCensus(inputsFor(seeded), modelWith(workflow));
    expect(errors.filter((error) => error.startsWith('UNREGISTERED_STEP'))).toHaveLength(1);
  });

  it('CallShapeCensus_StaleSpellingExcludedByName_IsReportedAsAFinding', () => {
    const text = `${CENSUS_FIXTURE}Old spelling: \`fixture_state\` \`set\`.\n`;
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      excluded: [
        {
          ref: { source: 'fx', call: 'fixture_state.set', at: 'Old spelling' },
          kind: 'stale-unregistered',
          why: 'fixture',
        },
      ],
    };
    const { census, errors } = buildCallShapeCensus(inputsFor(text), modelWith(workflow));
    expect(errors).toEqual([]);
    expect(census.findings.unregisteredSites.map((site) => `${site.call}@${site.line}`)).toEqual(['fixture_state.set@21']);
  });

  it('CallShapeCensus_RemovedCall_FailsToResolveRatherThanCountingZero', () => {
    const removed = CENSUS_FIXTURE.replace(
      '```typescript\nmcp__plugin_remit_remit__fixture_gates({\n  action: "check_gate",\n  target: "one"\n})\n```\n',
      '',
    );
    const { errors } = buildCallShapeCensus(inputsFor(removed), modelWith(WORKFLOW));
    expect(errors.some((error) => error.startsWith('UNRESOLVED_SITE_REF'))).toBe(true);
  });

  it('CallShapeCensus_NewCallNobodyPlaced_IsReportedUndispositioned', () => {
    const added = `${CENSUS_FIXTURE}Also run \`fixture_gates({ action: "finish" })\`.\n`;
    const { errors } = buildCallShapeCensus(inputsFor(added), modelWith(WORKFLOW));
    expect(errors).toEqual([
      'UNDISPOSITIONED_SITE fixture/SKILL.md:21 fixture_gates.finish is on no path and excluded by no judgement',
    ]);
  });

  it('CallShapeCensus_NormalPathWithNoWorkflowCall_IsRefusedAsVacuous', () => {
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      normal: [WORKFLOW.normal[1] ?? WORKFLOW.normal[0]!],
      exceptions: [],
      excluded: [
        { ref: { source: 'fx', call: 'fixture_gates.check_gate', at: 'target: "one"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'fixture_gates.check_gate', at: 'target: "two"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'fixture_state.update', at: '`fixture_state update`' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'fixture_state.transition', at: 'action: "transition"' }, kind: 'restatement', why: 'fixture' },
      ],
    };
    const { errors } = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(workflow));
    expect(errors.some((error) => error.startsWith('EMPTY_NORMAL_PATH fixture'))).toBe(true);
  });

  it('CallShapeCensus_PathCountedOnlyFromMentions_IsRefusedAsUnlocated', () => {
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      normal: [
        {
          kind: 'mention',
          call: 'fixture_gates.finish',
          cite: { source: 'fx', needle: 'On failure, re-run:' },
          why: 'counted without the extractor locating anything',
        },
      ],
      exceptions: [],
      excluded: [
        { ref: { source: 'fx', call: 'fixture_gates.check_gate', at: 'target: "one"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'native:load-skill:implementer', at: '@skills/implementer/' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'fixture_state.update', at: '`fixture_state update`' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'fixture_state.transition', at: 'action: "transition"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'fixture_gates.check_gate', at: 'target: "two"' }, kind: 'restatement', why: 'fixture' },
      ],
    };
    const { census, errors } = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(workflow));
    expect(census.workflows[0]?.normal.counts.workflow.atUnit).toBe(1);
    expect(errors).toEqual([
      'NORMAL_PATH_UNLOCATED fixture: no call on the normal path was located in its source, so the count does not depend on the extractor reading it',
    ]);
  });

  it('CallShapeCensus_ExceptionThroughACallRepeatedOnThePath_IsRefusedAsAmbiguous', () => {
    const gateTwo = { source: 'fx', call: 'fixture_gates.check_gate', at: 'target: "two"' };
    const exception: WorkflowModel['exceptions'][number] = {
      id: 'gate-fails',
      label: 'the gate fails',
      trigger: { source: 'fx', needle: 'On failure, re-run:' },
      through: 'fixture_gates.check_gate',
      extra: [],
      reentersNormalPath: false,
      why: 'fixture',
    };
    const once: WorkflowModel = {
      ...WORKFLOW,
      exceptions: [exception],
      excluded: [{ ref: gateTwo, kind: 'restatement', why: 'fixture' }],
    };
    const twice: WorkflowModel = {
      ...WORKFLOW,
      normal: [...WORKFLOW.normal, { kind: 'site', ref: gateTwo }],
      exceptions: [exception],
    };
    expect(buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(once)).errors).toEqual([]);
    expect(buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(twice)).errors).toEqual([
      'EXCEPTION_THROUGH_AMBIGUOUS fixture:exception:gate-fails: fixture_gates.check_gate occurs 2 times on the normal path',
    ]);
  });

  /** A runbook fetch in a skill is refused, because the plane has no runbook for a skill to fetch. */
  it('CallShapeCensus_RunbookFetch_IsRefused', () => {
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      excluded: [
        { ref: { source: 'fx', call: 'fixture_gates.runbook', at: 'id: "fixture-chain"' }, kind: 'restatement', why: 'fixture' },
      ],
    };
    const { errors } = buildCallShapeCensus(inputsFor(FIXTURE), modelWith(workflow));
    expect(errors).toEqual(['RUNBOOK_FETCH fixture/SKILL.md:3: no skill fetches a runbook']);
  });

  /** An authoring source holds no call that changes state, so each workflow call in it is refused by its line. */
  it('CallShapeCensus_WorkflowCallInAnAuthoringSkill_IsRefused', () => {
    const { errors } = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(WORKFLOW, ['fx']));
    const refusal = 'an authoring skill holds no call that changes state';
    expect(errors).toEqual([
      `AUTHORING_WORKFLOW_CALL fixture/SKILL.md:6 fixture_gates.check_gate: ${refusal}`,
      `AUTHORING_WORKFLOW_CALL fixture/SKILL.md:14 fixture_state.update: ${refusal}`,
      `AUTHORING_WORKFLOW_CALL fixture/SKILL.md:17 fixture_state.transition: ${refusal}`,
      `AUTHORING_WORKFLOW_CALL fixture/SKILL.md:20 fixture_gates.check_gate: ${refusal}`,
    ]);
  });

  /** A read in an authoring source passes, and the census counts it apart from the workflow calls. */
  it('CallShapeCensus_ReadInAnAuthoringSkill_IsAllowedAndOutsideTheWorkflowCount', () => {
    const authored = 'Before the questions, read the units with `fixture_state describe`.\n';
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      skills: ['au', 'fx'],
      normal: [{ kind: 'site', ref: { source: 'au', call: 'fixture_state.describe', at: 'read the units' } }, ...WORKFLOW.normal],
    };
    const model: CensusModel = { sources: { au: 'author/SKILL.md', fx: SKILL_PATH }, authoring: ['au'], workflows: [workflow] };
    const inputs: CensusInputs = { sourceTexts: { 'author/SKILL.md': authored, [SKILL_PATH]: CENSUS_FIXTURE }, registry: REGISTRY };
    const { census, errors } = buildCallShapeCensus(inputs, model);
    expect(errors).toEqual([]);
    expect(census.workflows[0]?.normal.counts.workflow.atUnit).toBe(3);
    expect(census.workflows[0]?.normal.counts.read).toEqual({ fixed: 1, perTask: 0, perPr: 0, formula: '1', atUnit: 1 });
    expect(census.sites['author/SKILL.md']?.map((site) => `${site.call}/${site.role}`)).toEqual(['fixture_state.describe/read']);
  });

  /** A call is a read only when the registry marks its action read-only. The name of the action decides nothing. */
  it('CallShapeCensus_RoleOfACall_ComesFromTheReadOnlyMarkOfTheRegistry', () => {
    const unmarked: RegistrySnapshot = {
      ...REGISTRY,
      tools: REGISTRY.tools.map((tool) => ({ ...tool, reads: [] })),
    };
    expect(roleOf('fixture_state.describe', REGISTRY)).toBe('read');
    expect(roleOf('fixture_state.describe', unmarked)).toBe('workflow');
    expect(roleOf('fixture_state.update', REGISTRY)).toBe('workflow');
    expect(roleOf('fixture_state.missing', REGISTRY)).toBe('workflow');
    expect(roleOf('native:Bash', REGISTRY)).toBe('native');
    expect(roleOf('fixture_gates.runbook', REGISTRY)).toBe('runbook-fetch');
  });

  /** A read-only mark on a name that is not an action of the tool is an error, because it can hide a workflow call. */
  it('CallShapeCensus_ReadMarkOnAnUnknownAction_IsRefused', () => {
    const marked: RegistrySnapshot = {
      ...REGISTRY,
      tools: REGISTRY.tools.map((tool) => (tool.name === 'fixture_state' ? { ...tool, reads: ['describe', 'peek'] } : tool)),
    };
    const { errors } = buildCallShapeCensus({ sourceTexts: { [SKILL_PATH]: CENSUS_FIXTURE }, registry: marked }, modelWith(WORKFLOW));
    expect(errors).toEqual(['REGISTRY_READ_UNKNOWN: fixture_state.peek is marked read-only but is not an action']);
  });
});
