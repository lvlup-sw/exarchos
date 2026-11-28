// The call-shape extractor and census over hand-built fixtures.
//
// The live census shows only that the current skills resolve. These cases show that the census can fail.
// The census gives an error for a counted action that the registry does not serve, and for a path with nothing to count.
// It also gives an error when a path names a removed call, and when no path and no exclusion names a new call.
// An Exarchos call in an authoring skill and a runbook fetch in any skill are errors too.

import { describe, it, expect } from 'vitest';
import { extractSites, type RegistrySnapshot } from '../../tools/audit/core/call-shape/extract.js';
import {
  buildCallShapeCensus,
  serializeCallShapeCensus,
  type CensusInputs,
  type CensusModel,
  type WorkflowModel,
} from '../../tools/audit/core/call-shape/census.js';

const REGISTRY: RegistrySnapshot = {
  counts: { tools: 2, visibleTools: 2, actions: 7 },
  tools: [
    { name: 'exarchos_orchestrate', hidden: false, actions: ['check_gate', 'describe', 'finish', 'runbook'] },
    { name: 'exarchos_workflow', hidden: false, actions: ['describe', 'transition', 'update'] },
  ],
};

const SKILL_PATH = 'fixture/SKILL.md';

const FIXTURE = [
  '# Fixture skill',
  '',
  'Fetch the chain: `exarchos_orchestrate({ action: "runbook", id: "fixture-chain" })`',
  '',
  '```typescript',
  'mcp__plugin_exarchos_exarchos__exarchos_orchestrate({',
  '  action: "check_gate",',
  '  target: "one"',
  '})',
  '```',
  '',
  'For each task, spawn: {{SPAWN_AGENT_CALL agent="implementer" prompt="x"}}',
  '',
  'Record it via `exarchos_workflow update` with the result.',
  '',
  '```text',
  'action: "transition", target: "done"',
  '```',
  '',
  'On failure, re-run: `exarchos_orchestrate({ action: "check_gate", target: "two" })`',
  '',
].join('\n');

/** The census fixture: the extractor fixture with no runbook fetch, so its lines keep their numbers. */
const CENSUS_FIXTURE = FIXTURE.replace(
  'Fetch the chain: `exarchos_orchestrate({ action: "runbook", id: "fixture-chain" })`',
  'The chain has no runbook.',
);

const WORKFLOW: WorkflowModel = {
  id: 'fixture',
  skills: ['fx'],
  boundary: { label: 'transition to done', cite: { source: 'fx', needle: 'target: "done"' } },
  normal: [
    { kind: 'site', ref: { source: 'fx', call: 'exarchos_orchestrate.check_gate', at: 'target: "one"' } },
    { kind: 'site', ref: { source: 'fx', call: 'native:SPAWN_AGENT_CALL', at: 'agent="implementer"' }, per: 'perTask' },
    { kind: 'site', ref: { source: 'fx', call: 'exarchos_workflow.update', at: '`exarchos_workflow update`' } },
    { kind: 'site', ref: { source: 'fx', call: 'exarchos_workflow.transition', at: 'action: "transition"' } },
  ],
  exceptions: [
    {
      id: 'gate-fails',
      label: 'the gate fails and is re-run',
      trigger: { source: 'fx', needle: 'On failure, re-run:' },
      through: 'exarchos_orchestrate.check_gate',
      extra: [{ kind: 'site', ref: { source: 'fx', call: 'exarchos_orchestrate.check_gate', at: 'target: "two"' } }],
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
  return {
    pinnedFiles: { [SKILL_PATH]: text },
    registry: REGISTRY,
    registrySource: 'fixture/registry.json',
    contractLockSource: 'fixture/lock.json',
    actionIdRegistryDigest: null,
  };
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
      { line: 3, endLine: 3, call: 'exarchos_orchestrate.runbook', pattern: 'call-expression', status: 'registered' },
      { line: 6, endLine: 9, call: 'exarchos_orchestrate.check_gate', pattern: 'call-expression', status: 'registered' },
      { line: 12, endLine: 12, call: 'native:SPAWN_AGENT_CALL', pattern: 'harness-placeholder', status: 'harness' },
      { line: 14, endLine: 14, call: 'exarchos_workflow.update', pattern: 'tool-verb-span', status: 'registered' },
      { line: 17, endLine: 17, call: 'exarchos_workflow.transition', pattern: 'bare-action-key', status: 'registered' },
      { line: 20, endLine: 20, call: 'exarchos_orchestrate.check_gate', pattern: 'call-expression', status: 'registered' },
    ]);
  });

  it('CallShapeExtractor_ProseSpellings_ResolveOrFlagWithoutCountingMentions', () => {
    const text = [
      '`exarchos:exarchos_workflow` `action: "transition"` after review.',
      'Then `exarchos_workflow` `set` the phase.',
      'A bare `action: "describe"` names no single tool.',
      'Manual `exarchos_workflow` calls are not needed.',
      '```bash',
      'git push',
      '```',
      '{{TASK_TOOL}} is prose; {{SUBAGENT_RESULT_API}} is a call.',
    ].join('\n');
    expect(extractSites(text, REGISTRY).map(({ line, endLine, call, status }) => ({ line, endLine, call, status }))).toEqual([
      { line: 1, endLine: 1, call: 'exarchos_workflow.transition', status: 'registered' },
      { line: 2, endLine: 2, call: 'exarchos_workflow.set', status: 'unregistered' },
      { line: 3, endLine: 3, call: '?.describe', status: 'ambiguous' },
      { line: 5, endLine: 7, call: 'native:Bash', status: 'harness' },
      { line: 8, endLine: 8, call: 'native:SUBAGENT_RESULT_API', status: 'harness' },
    ]);
  });
});

describe('call-shape extractor inside fences', () => {
  it('CallShapeExtractor_TokensInsideAShellFence_AreOneHarnessCallNotSeveral', () => {
    const text = [
      '```bash',
      'echo \'exarchos_orchestrate({ action: "finish" })\'',
      'echo \'action: "update"\' {{SPAWN_AGENT_CALL agent="x"}}',
      '```',
      '',
      '```typescript',
      'exarchos_orchestrate({ action: "finish" })',
      '```',
    ].join('\n');
    const sites = extractSites(text, REGISTRY);
    expect(
      sites.map(({ line, endLine, call, pattern }) => ({ line, endLine, call, pattern })),
    ).toEqual([
      { line: 1, endLine: 4, call: 'native:Bash', pattern: 'shell-fence' },
      { line: 7, endLine: 7, call: 'exarchos_orchestrate.finish', pattern: 'call-expression' },
    ]);
  });
});

describe('call-shape census', () => {
  it('CallShapeCensus_FixtureModel_CountsLoopsAsFormulas', () => {
    const { census, errors } = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(WORKFLOW));
    expect(errors).toEqual([]);
    const [workflow] = census.workflows;
    expect(workflow?.normal.calls.map((call) => `${call.call}/${call.role}/${call.per}`)).toEqual([
      'exarchos_orchestrate.check_gate/work/once',
      'native:SPAWN_AGENT_CALL/native/perTask',
      'exarchos_workflow.update/work/once',
      'exarchos_workflow.transition/work/once',
    ]);
    expect(workflow?.normal.counts.exarchos).toEqual({ fixed: 3, perTask: 0, perPr: 0, formula: '3', atUnit: 3 });
    expect(workflow?.normal.counts.native.formula).toBe('1*tasks');
    expect(workflow?.normal.counts.describe.formula).toBe('0');
    expect(workflow?.exceptions[0]?.counts.exarchos.formula).toBe('2');
    expect(census.summary.map((row) => row.workflow)).toEqual(['fixture']);
    expect(census.sites[SKILL_PATH]?.every((site) => site.dispositions.length > 0)).toBe(true);
  });

  it('CallShapeCensus_CountedUnknownAction_IsRefusedNotCounted', () => {
    const seeded = CENSUS_FIXTURE.replace('action: "check_gate",\n  target: "one"', 'action: "check_gatee",\n  target: "one"');
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      normal: [
        { kind: 'site', ref: { source: 'fx', call: 'exarchos_orchestrate.check_gatee', at: 'target: "one"' } },
        ...WORKFLOW.normal.slice(1),
      ],
      exceptions: [],
      excluded: [
        {
          ref: { source: 'fx', call: 'exarchos_orchestrate.check_gate', at: 'target: "two"' },
          kind: 'restatement',
          why: 'fixture',
        },
      ],
    };
    const { errors } = buildCallShapeCensus(inputsFor(seeded), modelWith(workflow));
    expect(errors.filter((error) => error.startsWith('UNREGISTERED_STEP'))).toHaveLength(1);
  });

  it('CallShapeCensus_StaleSpellingExcludedByName_IsReportedAsAFinding', () => {
    const text = `${CENSUS_FIXTURE}Old spelling: \`exarchos_workflow\` \`set\`.\n`;
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      excluded: [
        {
          ref: { source: 'fx', call: 'exarchos_workflow.set', at: 'Old spelling' },
          kind: 'stale-unregistered',
          why: 'fixture',
        },
      ],
    };
    const { census, errors } = buildCallShapeCensus(inputsFor(text), modelWith(workflow));
    expect(errors).toEqual([]);
    expect(census.findings.unregisteredSites.map((site) => `${site.call}@${site.line}`)).toEqual(['exarchos_workflow.set@21']);
  });

  it('CallShapeCensus_RemovedCall_FailsToResolveRatherThanCountingZero', () => {
    const removed = CENSUS_FIXTURE.replace(
      '```typescript\nmcp__plugin_exarchos_exarchos__exarchos_orchestrate({\n  action: "check_gate",\n  target: "one"\n})\n```\n',
      '',
    );
    const { errors } = buildCallShapeCensus(inputsFor(removed), modelWith(WORKFLOW));
    expect(errors.some((error) => error.startsWith('UNRESOLVED_SITE_REF'))).toBe(true);
  });

  it('CallShapeCensus_NewCallNobodyPlaced_IsReportedUndispositioned', () => {
    const added = `${CENSUS_FIXTURE}Also run \`exarchos_orchestrate({ action: "finish" })\`.\n`;
    const { errors } = buildCallShapeCensus(inputsFor(added), modelWith(WORKFLOW));
    expect(errors).toEqual([
      'UNDISPOSITIONED_SITE fixture/SKILL.md:21 exarchos_orchestrate.finish is on no path and excluded by no judgement',
    ]);
  });

  it('CallShapeCensus_NormalPathWithNoExarchosCall_IsRefusedAsVacuous', () => {
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      normal: [WORKFLOW.normal[1] ?? WORKFLOW.normal[0]!],
      exceptions: [],
      excluded: [
        { ref: { source: 'fx', call: 'exarchos_orchestrate.check_gate', at: 'target: "one"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'exarchos_orchestrate.check_gate', at: 'target: "two"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'exarchos_workflow.update', at: '`exarchos_workflow update`' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'exarchos_workflow.transition', at: 'action: "transition"' }, kind: 'restatement', why: 'fixture' },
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
          call: 'exarchos_orchestrate.finish',
          cite: { source: 'fx', needle: 'On failure, re-run:' },
          why: 'counted without the extractor locating anything',
        },
      ],
      exceptions: [],
      excluded: [
        { ref: { source: 'fx', call: 'exarchos_orchestrate.check_gate', at: 'target: "one"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'native:SPAWN_AGENT_CALL', at: 'agent="implementer"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'exarchos_workflow.update', at: '`exarchos_workflow update`' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'exarchos_workflow.transition', at: 'action: "transition"' }, kind: 'restatement', why: 'fixture' },
        { ref: { source: 'fx', call: 'exarchos_orchestrate.check_gate', at: 'target: "two"' }, kind: 'restatement', why: 'fixture' },
      ],
    };
    const { census, errors } = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(workflow));
    expect(census.workflows[0]?.normal.counts.exarchos.atUnit).toBe(1);
    expect(errors).toEqual([
      'NORMAL_PATH_UNLOCATED fixture: no call on the normal path was located in its source, so the count does not depend on the extractor reading it',
    ]);
  });

  it('CallShapeCensus_ExceptionThroughACallRepeatedOnThePath_IsRefusedAsAmbiguous', () => {
    const gateTwo = { source: 'fx', call: 'exarchos_orchestrate.check_gate', at: 'target: "two"' };
    const exception: WorkflowModel['exceptions'][number] = {
      id: 'gate-fails',
      label: 'the gate fails',
      trigger: { source: 'fx', needle: 'On failure, re-run:' },
      through: 'exarchos_orchestrate.check_gate',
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
      'EXCEPTION_THROUGH_AMBIGUOUS fixture:exception:gate-fails: exarchos_orchestrate.check_gate occurs 2 times on the normal path',
    ]);
  });

  /** A runbook fetch in a skill is refused, because the plane has no runbook for a skill to fetch. */
  it('CallShapeCensus_RunbookFetch_IsRefused', () => {
    const workflow: WorkflowModel = {
      ...WORKFLOW,
      excluded: [
        { ref: { source: 'fx', call: 'exarchos_orchestrate.runbook', at: 'id: "fixture-chain"' }, kind: 'restatement', why: 'fixture' },
      ],
    };
    const { errors } = buildCallShapeCensus(inputsFor(FIXTURE), modelWith(workflow));
    expect(errors).toEqual(['RUNBOOK_FETCH fixture/SKILL.md:3: no skill fetches a runbook']);
  });

  /** An authoring source holds only harness calls, so an Exarchos call in it is refused. */
  it('CallShapeCensus_ExarchosCallInAnAuthoringSkill_IsRefused', () => {
    const { errors } = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(WORKFLOW, ['fx']));
    expect(errors).toEqual(['AUTHORING_EXARCHOS_CALL fx: authoring must use only harness calls']);
  });

  it('CallShapeCensus_RosterDisagreeingWithTheContractLock_IsRefused', () => {
    const matching = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(WORKFLOW)).census.pins.registry.actionIdsSha256;
    const agreeing = buildCallShapeCensus(
      { ...inputsFor(CENSUS_FIXTURE), actionIdRegistryDigest: `sha256:${matching}` },
      modelWith(WORKFLOW),
    );
    expect(agreeing.errors).toEqual([]);
    const diverging = buildCallShapeCensus(
      { ...inputsFor(CENSUS_FIXTURE), actionIdRegistryDigest: `sha256:${'0'.repeat(64)}` },
      modelWith(WORKFLOW),
    );
    expect(diverging.errors.some((error) => error.startsWith('REGISTRY_DIVERGES_FROM_CONTRACT_LOCK'))).toBe(true);
  });

  it('CallShapeCensus_Serialization_SortsKeysAndIsStable', () => {
    const { census } = buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(WORKFLOW));
    const first = serializeCallShapeCensus(census);
    expect(serializeCallShapeCensus(buildCallShapeCensus(inputsFor(CENSUS_FIXTURE), modelWith(WORKFLOW)).census)).toBe(first);
    const keys = Object.keys(JSON.parse(first) as Record<string, unknown>);
    expect(keys).toEqual([...keys].sort());
    expect(first.endsWith('}\n')).toBe(true);
  });
});
