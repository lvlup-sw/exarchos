// Structural validity and referential soundness are two different questions.
// This file proves that they are different.
//
// The schema must accept every case in `REFERENCE_CASES`. If the schema
// rejects a case, the resolver is redundant for that case. Thus each case has
// two tests: the schema accepts the document, and the resolver rejects it and
// names the broken reference.
//
// @oracle-sources: ../../../../src/contract/capsule/exarchos-capsule.ts, the published workflow kernel read from node_modules whose own graph rules decide every delegation case and are not reimplemented here

import { describe, it, expect } from 'vitest';

import {
  ExarchosCapsuleV1Schema,
  type ExarchosCapsuleV1,
} from '../../../../src/contract/capsule/exarchos-capsule.js';
import { baseValidCapsule } from '../../../../src/contract/capsule/exarchos-capsule-fixtures.js';
import {
  CAPSULE_REFERENCE_VIOLATION_KINDS,
  type CapsuleReferenceViolationKind,
  resolveCapsuleReferences,
} from '../../../../src/contract/capsule/capsule-references.js';
import { compilerPolicy } from '../../../../src/contract/capsule/compiler-policy.js';

/** A kernel definition that the published contract accepts, with one step for each id. */
function kernelDefinition(stepIds: readonly string[]): unknown {
  return {
    schemaVersion: '1.0',
    name: 'capsule-corpus',
    steps: stepIds.map((stepId, i) => ({
      kind: 'skill',
      stepId,
      stepName: stepId,
      isTerminal: i === stepIds.length - 1,
      stepType: 'work',
    })),
    transitions: [],
    branchPoints: [],
    loops: [],
    forkPoints: [],
    failureHandlers: [],
    approvalPoints: [],
  };
}

interface ReferenceCase {
  readonly name: string;
  readonly kind: CapsuleReferenceViolationKind;
  readonly at: string;
  readonly document: ExarchosCapsuleV1;
  readonly definition?: unknown;
}

function bend(
  name: string,
  kind: CapsuleReferenceViolationKind,
  at: string,
  mutate: (base: ExarchosCapsuleV1) => ExarchosCapsuleV1,
  definition?: unknown,
): ReferenceCase {
  return { name, kind, at, document: mutate(baseValidCapsule()), definition };
}

const REFERENCE_CASES: readonly ReferenceCase[] = [
  bend('compiler-eight-without-semantics', 'compiler-semantics', 'provenance.compilerVersion', base => ({
    ...base, provenance: { ...base.provenance, compilerVersion: 'exarchos-prepare-8' },
  })),
  bend(
    'two tasks sharing an id',
    'duplicate-task-id',
    'graph.tasks[1].taskId',
    (b) => ({
      ...b,
      graph: {
        ...b.graph,
        tasks: [b.graph.tasks[0]!, { ...b.graph.tasks[1]!, taskId: 'task-compile' }],
        dependencies: [],
        joins: [],
      },
      contracts: { ...b.contracts, taskResults: { 'task-compile': [] } },
      settlementContract: { ...b.settlementContract, requiredResults: ['task-compile'] },
    }),
  ),
  bend(
    'two joins sharing an id',
    'duplicate-join-id',
    'graph.joins[1].joinId',
    (b) => ({
      ...b,
      graph: {
        ...b.graph,
        joins: [b.graph.joins[0]!, { ...b.graph.joins[0]! }],
      },
    }),
  ),
  bend(
    'verification terms for a task the graph does not declare',
    'dangling-task-ref',
    'settlementContract.taskVerification["task-ghost"]',
    (b) => ({
      ...b,
      settlementContract: {
        ...b.settlementContract,
        taskVerification: {
          ...b.settlementContract.taskVerification,
          'task-ghost': { riskTier: 'low', boundaryTouching: false, baseRef: 'feature/capsule-corpus' },
        },
      },
    }),
  ),
  bend(
    'a dependency pointing at no task',
    'dangling-task-ref',
    'graph.dependencies[0].to',
    (b) => ({
      ...b,
      graph: { ...b.graph, dependencies: [{ from: 'task-compile', to: 'task-ghost' }] },
    }),
  ),
  bend(
    'a join waiting on no task',
    'dangling-task-ref',
    'graph.joins[0].waitsFor[1]',
    (b) => ({
      ...b,
      graph: {
        ...b.graph,
        joins: [{ joinId: 'join-all', waitsFor: ['task-compile', 'task-ghost'], mode: 'all' }],
      },
    }),
  ),
  bend(
    'an input contract keyed on no task',
    'dangling-task-ref',
    'contracts.taskInputs["task-ghost"]',
    (b) => ({
      ...b,
      contracts: {
        ...b.contracts,
        taskInputs: { 'task-ghost': [{ name: 'source', type: 'string', required: true }] },
      },
    }),
  ),
  bend(
    'a result contract keyed on no task',
    'dangling-task-ref',
    'contracts.taskResults["task-ghost"]',
    (b) => ({
      ...b,
      contracts: {
        ...b.contracts,
        taskResults: {
          'task-verify': [{ name: 'passed', type: 'boolean', required: true }],
          'task-ghost': [],
        },
      },
    }),
  ),
  bend(
    'settlement requiring a result from no task',
    'dangling-task-ref',
    'settlementContract.requiredResults[0]',
    (b) => ({
      ...b,
      settlementContract: { ...b.settlementContract, requiredResults: ['task-ghost'] },
    }),
  ),
  bend(
    'settlement requiring a result no contract declares',
    'unadjudicable-required-result',
    'settlementContract.requiredResults[0]',
    (b) => ({
      ...b,
      settlementContract: { ...b.settlementContract, requiredResults: ['task-compile'] },
    }),
  ),
  bend(
    'a two-task dependency cycle',
    'cyclic-dependency',
    'graph.dependencies',
    (b) => ({
      ...b,
      graph: {
        ...b.graph,
        dependencies: [
          { from: 'task-compile', to: 'task-verify' },
          { from: 'task-verify', to: 'task-compile' },
        ],
      },
    }),
  ),
  bend(
    'a task depending on itself',
    'cyclic-dependency',
    'graph.dependencies',
    (b) => ({
      ...b,
      graph: { ...b.graph, dependencies: [{ from: 'task-compile', to: 'task-compile' }] },
    }),
  ),
  bend(
    'a predicate reading an undeclared fact',
    'undeclared-fact',
    'graph.completionPredicate.condition.operands[1].field',
    (b) => ({
      ...b,
      graph: {
        ...b.graph,
        completionPredicate: {
          condition: {
            kind: 'all',
            operands: [
              { kind: 'factPresent', field: 'verified' },
              { kind: 'factPresent', field: 'smuggled' },
            ],
          },
          declares: { fields: { verified: 'boolean' }, events: [] },
        },
      },
    }),
  ),
  bend(
    'a predicate reading an undeclared event',
    'undeclared-event',
    'graph.completionPredicate.condition.operand.event',
    (b) => ({
      ...b,
      graph: {
        ...b.graph,
        completionPredicate: {
          condition: { kind: 'not', operand: { kind: 'eventObserved', event: 'never.declared' } },
          declares: { fields: {}, events: ['execution.settled'] },
        },
      },
    }),
  ),
  bend(
    'a task naming a step the pinned definition does not have',
    'dangling-step-ref',
    'graph.tasks[1].stepId',
    (b) => b,
    kernelDefinition(['step-compile']),
  ),
  /**
   * The kernel accepts this definition by structure and rejects it by its own reference rule.
   * Only delegation to the kernel shows that defect.
   */
  bend(
    'a pinned definition whose transition names no step',
    'unsound-kernel-definition',
    'identity.definitionVersion',
    (b) => b,
    {
      ...(kernelDefinition(['step-verify']) as Record<string, unknown>),
      transitions: [
        { transitionId: 't1', fromStepId: 'step-verify', toStepId: 'step-ghost', isDefault: true },
      ],
    },
  ),
];

describe('capsule reference integrity', () => {
  /** Without this test, a resolver that rejects every document satisfies each rejecting case. */
  it('CapsuleReferences_TheBaseFixture_IsSound', () => {
    const verdict = resolveCapsuleReferences(baseValidCapsule());
    expect(verdict.violations).toEqual([]);
    expect(verdict.ok).toBe(true);
  });

  it('CapsuleReferences_TheBaseFixtureAgainstItsDefinition_IsSound', () => {
    const verdict = resolveCapsuleReferences(baseValidCapsule(), {
      definition: kernelDefinition(['step-verify']),
    });
    expect(verdict.violations).toEqual([]);
  });

  /**
   * `$name` must end the title. Vitest reads `$name_Suffix` as one property path and renders `undefined`.
   * If this test fails, the schema already rejects the document, and the resolver verdict proves nothing.
   */
  it.each(REFERENCE_CASES)('CapsuleReferences_IsStructurallyValid_$name', ({ document }) => {
    const parsed = ExarchosCapsuleV1Schema.safeParse(document);
    expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
  });

  it.each(REFERENCE_CASES)(
    'CapsuleReferences_IsNamedByTheResolver_$name',
    ({ document, definition, kind, at }) => {
      const verdict = resolveCapsuleReferences(document, { definition });
      expect(verdict.ok).toBe(false);
      const kinds = verdict.violations.map((v) => v.kind);
      expect(kinds).toContain(kind);
      expect(verdict.violations.map((v) => v.at)).toContain(at);
    },
  );

  it('CapsuleReferences_EveryDeclaredKind_HasAFixture', () => {
    const covered = new Set(REFERENCE_CASES.map((c) => c.kind));
    const uncovered = CAPSULE_REFERENCE_VIOLATION_KINDS.filter((kind) => !covered.has(kind));
    expect(
      uncovered,
      `these violation kinds are declared and never exercised: ${uncovered.join(', ')}`,
    ).toEqual([]);
  });

  /** The resolver does not stop at the first violation: one run reports every violation. */
  it('CapsuleReferences_ManyBrokenReferences_AreAllReported', () => {
    const base = baseValidCapsule();
    const verdict = resolveCapsuleReferences({
      ...base,
      graph: {
        ...base.graph,
        dependencies: [
          { from: 'task-ghost-a', to: 'task-verify' },
          { from: 'task-compile', to: 'task-ghost-b' },
        ],
      },
    });
    expect(verdict.violations.map((v) => v.ref).sort()).toEqual(['task-ghost-a', 'task-ghost-b']);
  });

  /** Every task in a cycle can reach that cycle. One report for each task reads as three defects. */
  it('CapsuleReferences_OneCycle_IsReportedOnce', () => {
    const base = baseValidCapsule();
    const verdict = resolveCapsuleReferences({
      ...base,
      graph: {
        ...base.graph,
        tasks: [...base.graph.tasks, { taskId: 'task-third', title: 'third' }],
        dependencies: [
          { from: 'task-compile', to: 'task-verify' },
          { from: 'task-verify', to: 'task-third' },
          { from: 'task-third', to: 'task-compile' },
        ],
        joins: [],
      },
    });
    const cycles = verdict.violations.filter((v) => v.kind === 'cyclic-dependency');
    expect(cycles).toHaveLength(1);
    expect(cycles[0]?.message).toContain('task-compile');
    expect(cycles[0]?.message).toContain('task-third');
  });

  /** A self-edge on an undeclared task gets the dangling diagnosis for each endpoint and no cycle diagnosis. */
  it('CapsuleReferences_ADanglingEndpoint_IsNotAlsoReportedAsACycle', () => {
    const base = baseValidCapsule();
    const verdict = resolveCapsuleReferences({
      ...base,
      graph: { ...base.graph, dependencies: [{ from: 'task-ghost', to: 'task-ghost' }] },
    });
    expect(verdict.violations.map((v) => v.kind)).toEqual(['dangling-task-ref', 'dangling-task-ref']);
  });

  /** A capsule pins its definition by digest. Without the definition, the resolver has no target for a step id. */
  it('CapsuleReferences_WithNoDefinitionSupplied_StepRefsAreNotResolved', () => {
    const base = baseValidCapsule();
    const document: ExarchosCapsuleV1 = {
      ...base,
      graph: {
        ...base.graph,
        tasks: base.graph.tasks.map((task) => ({ ...task, stepId: 'step-that-does-not-exist' })),
      },
    };
    expect(resolveCapsuleReferences(document).ok).toBe(true);
    expect(
      resolveCapsuleReferences(document, { definition: kernelDefinition(['step-verify']) }).ok,
    ).toBe(false);
  });

  /**
   * The kernel builds its definition schema on `z.looseObject`, so an accepted definition can keep unknown objects.
   * A `stepId` in such an object must not resolve a capsule task, or the resolver reports a dangling reference as sound.
   */
  it('CapsuleReferences_AStepIdSmuggledOntoALooseObject_DoesNotResolve', () => {
    const base = baseValidCapsule();
    const definition = {
      ...(kernelDefinition(['step-compile']) as Record<string, unknown>),
      notes: { stepId: 'step-verify' },
    };
    const verdict = resolveCapsuleReferences(base, { definition });
    expect(verdict.violations.map((v) => v.kind)).toEqual(['dangling-step-ref']);
    expect(verdict.violations[0]?.ref).toBe('step-verify');
  });

  /**
   * The unknown object holds a `steps` key, which is the name of a real step collection.
   * A walk that matches key names collects this step.
   * A walk that follows the kernel schema refuses it, because the kernel declares no `notes` field.
   */
  it('CapsuleReferences_AStepCollectionNestedInALooseObject_DoesNotResolve', () => {
    const base = baseValidCapsule();
    const definition = {
      ...(kernelDefinition(['step-compile']) as Record<string, unknown>),
      notes: { steps: [{ stepId: 'step-verify' }] },
    };
    const verdict = resolveCapsuleReferences(base, { definition });
    expect(verdict.violations.map((v) => v.kind)).toEqual(['dangling-step-ref']);
    expect(verdict.violations[0]?.ref).toBe('step-verify');
  });

  /**
   * The kernel nests steps in a loop body, so a task that names such a step must resolve.
   * A rule that reads only the top-level `steps` array reports this task as dangling.
   */
  it('CapsuleReferences_AStepNestedInsideTheKernelsOwnStructures_DoesResolve', () => {
    const base = baseValidCapsule();
    const definition = {
      ...(kernelDefinition(['step-compile']) as Record<string, unknown>),
      loops: [
        {
          loopId: 'loop-1',
          loopName: 'retry',
          fromStepId: 'step-compile',
          maxIterations: 2,
          bodySteps: [
            {
              kind: 'skill',
              stepId: 'step-verify',
              stepName: 'step-verify',
              isTerminal: false,
              stepType: 'work',
            },
          ],
        },
      ],
    };
    expect(resolveCapsuleReferences(base, { definition }).violations).toEqual([]);
  });

  /**
   * A definition that fails the kernel contract is not a reference target.
   * A dangling-step report against it blames the capsule for the defect of the definition.
   */
  it('CapsuleReferences_AnUnsoundDefinition_SuppressesStepResolution', () => {
    const verdict = resolveCapsuleReferences(baseValidCapsule(), {
      definition: {
        ...(kernelDefinition(['step-compile']) as Record<string, unknown>),
        transitions: [
          { transitionId: 't1', fromStepId: 'step-compile', toStepId: 'step-ghost', isDefault: true },
        ],
      },
    });
    expect(verdict.violations.map((v) => v.kind)).toEqual(['unsound-kernel-definition']);
  });
});

/** Only compiler 8-vcs pins an integration ref. Each other compiler keeps its historical result and refuses the term. */
describe('compiler 8-vcs integration term', () => {
  const integration = { ref: 'refs/heads/integration' };
  const named = (version: string, withTerm: boolean): ExarchosCapsuleV1 => {
    const base = baseValidCapsule();
    return ExarchosCapsuleV1Schema.parse({ ...base, provenance: { ...base.provenance, compilerVersion: version },
      settlementContract: { ...base.settlementContract, ...(withTerm ? { integration } : {}) } });
  };
  const places = (capsule: ExarchosCapsuleV1): string[] =>
    resolveCapsuleReferences(capsule).violations.map((v) => `${v.kind}@${v.at}`).sort();

  /** Compiler 8-vcs without the term refuses at the term, and with the term it keeps exactly the compiler 8 result. */
  it('CompilerPolicy_EightVcsRequiresTheIntegrationRef', () => {
    const eight = places(named('exarchos-prepare-8', false));
    expect(eight).toContain('compiler-semantics@provenance.compilerVersion');
    expect(places(named('exarchos-prepare-8-vcs', true))).toEqual(eight);
    expect(places(named('exarchos-prepare-8-vcs', false))).toEqual([...eight, 'compiler-semantics@settlementContract.integration'].sort());
    const missing = resolveCapsuleReferences(named('exarchos-prepare-8-vcs', false)).violations
      .find((v) => v.at === 'settlementContract.integration');
    expect(missing).toMatchObject({ ref: 'exarchos-prepare-8-vcs', message: 'Compiler 8-vcs and compiler 9 require the integration ref.' });
  });

  /** Compiler 8 and the historical fixture compiler keep their results, and each refuses an integration term. */
  it('CompilerPolicy_OtherCompilersRefuseTheIntegrationRef', () => {
    expect(resolveCapsuleReferences(named('capsule-compiler-0', false))).toEqual({ ok: true, violations: [] });
    for (const version of ['capsule-compiler-0', 'exarchos-prepare-7', 'exarchos-prepare-8']) {
      const withTerm = places(named(version, true));
      expect(withTerm, version).toEqual([...places(named(version, false)), 'compiler-semantics@settlementContract.integration'].sort());
    }
  });

  /**
   * The decoder maps 8, 8-vcs, 9 and 10 to the immutable semantics, and 8-vcs and later to integration.
   * It maps 9 and 10 to stages, and only 10 to the workflow stages. It keeps each historical name.
   */
  it('CompilerPolicy_DecoderKeepsEveryHistoricalMapping', () => {
    expect(compilerPolicy('exarchos-prepare-8')).toEqual({ immutable: true, integration: false, fullDefinition: true, stages: false, workflowStages: false });
    expect(compilerPolicy('exarchos-prepare-8-vcs')).toEqual({ immutable: true, integration: true, fullDefinition: true, stages: false, workflowStages: false });
    expect(compilerPolicy('exarchos-prepare-9')).toEqual({ immutable: true, integration: true, fullDefinition: true, stages: true, workflowStages: false });
    expect(compilerPolicy('exarchos-prepare-10')).toEqual({ immutable: true, integration: true, fullDefinition: true, stages: true, workflowStages: true });
    for (const version of ['exarchos-prepare-7', 'exarchos-prepare-11', 'exarchos-prepare-99']) {
      expect(compilerPolicy(version), version).toEqual({ immutable: false, integration: false, fullDefinition: true, stages: false, workflowStages: false });
    }
    for (const version of ['capsule-compiler-0', 'exarchos-prepare-5', 'exarchos-prepare-6', 'exarchos-prepare-8-other', 'new-compiler', '']) {
      expect(compilerPolicy(version), version).toEqual({ immutable: false, integration: false, fullDefinition: false, stages: false, workflowStages: false });
    }
    expect(compilerPolicy(undefined)).toEqual({ immutable: false, integration: false, fullDefinition: false, stages: false, workflowStages: false });
  });

  /** The schema takes an empty task list and an empty result list. Only a compiler 10 capsule with no task stage passes the reference pass with them. */
  it('CompilerPolicy_OnlyCompilerTenHasNoTask', () => {
    const base = named('exarchos-prepare-8-vcs', true);
    const empty = ExarchosCapsuleV1Schema.parse({ ...base, graph: { ...base.graph, tasks: [], dependencies: [], joins: [] },
      contracts: { ...base.contracts, taskResults: {} },
      settlementContract: { ...base.settlementContract, requiredResults: [], taskVerification: {} } });
    expect(resolveCapsuleReferences(empty).violations.map((v) => v.message))
      .toContain('Only a compiler 10 capsule with no task stage has no task and requires no result.');
  });

  /** The term is a full local branch ref. A short name, a remote ref, a range and a revision expression are refused by the schema pattern. */
  it('CompilerPolicy_IntegrationRefIsAFullBranchRefPattern', () => {
    const base = named('exarchos-prepare-8-vcs', true);
    for (const ref of ['integration', 'refs/heads/a..b', 'refs/remotes/origin/main', 'refs/heads/-x', 'refs/heads/a@{1}']) {
      const parsed = ExarchosCapsuleV1Schema.safeParse({ ...base, settlementContract: { ...base.settlementContract, integration: { ref } } });
      expect(parsed.success, ref).toBe(false);
    }
  });
});

/**
 * Compiler 10 lists the stage path of the workflow. The first stage holds the tasks or is a document stage, and a boundary stage is last.
 * A document capsule holds no task and pins no integration ref.
 */
describe('compiler 10 stage list', () => {
  const integration = { ref: 'refs/heads/integration' };
  const capsuleOf = (stages: readonly Record<string, unknown>[], kind: string, taskCount: number): ExarchosCapsuleV1 => {
    const base = baseValidCapsule();
    const step = String(stages[0]?.stepId ?? 'implementing');
    const tasks = base.graph.tasks.slice(0, taskCount).map((task) => ({ ...task, stepId: step, stage: { kind, stepId: step } }));
    const ids = new Set(tasks.map((task) => task.taskId));
    return ExarchosCapsuleV1Schema.parse({ ...base, provenance: { ...base.provenance, compilerVersion: 'exarchos-prepare-10' },
      graph: { ...base.graph, tasks, dependencies: base.graph.dependencies.filter((edge) => ids.has(edge.from) && ids.has(edge.to)),
        joins: base.graph.joins.filter((join) => join.waitsFor.every((id) => ids.has(id))), stages },
      contracts: { ...base.contracts, taskResults: Object.fromEntries(Object.entries(base.contracts.taskResults).filter(([id]) => ids.has(id))) },
      settlementContract: { ...base.settlementContract, requiredResults: [...ids],
        taskVerification: Object.fromEntries(Object.entries(base.settlementContract.taskVerification ?? {}).filter(([id]) => ids.has(id))),
        ...(taskCount > 0 ? { integration } : {}) } });
  };
  const stageFindings = (capsule: ExarchosCapsuleV1): string[] =>
    resolveCapsuleReferences(capsule).violations.filter((v) => v.at.startsWith('graph.stages')
      || (v.at === 'graph.tasks' && v.message.startsWith('A task batch holds'))
      || v.at === 'settlementContract.integration').map((v) => v.message).sort();
  const single = { kind: 'single-agent', stageId: 'implementing', stepId: 'implementing' };
  const verify = { kind: 'verify', stageId: 'validate', stepId: 'validate' };
  const boundary = { kind: 'boundary', stageId: 'synthesize', stepId: 'synthesize' };
  const gathering = { kind: 'document', stageId: 'gathering', stepId: 'gathering', fact: 'artifacts.sources' };
  const report = { kind: 'document', stageId: 'synthesizing', stepId: 'synthesizing', fact: 'artifacts.report' };

  /** A single-agent path with one task and a document path with no task pass the stage rules. */
  it('WorkflowStages_SingleAgentAndDocumentPaths_Pass', () => {
    expect(stageFindings(capsuleOf([single, verify, boundary], 'single-agent', 1))).toEqual([]);
    expect(stageFindings(capsuleOf([gathering, report], 'task-batch', 0))).toEqual([]);
  });

  /** A boundary that is not last, a later task stage and a task count that the first stage does not take are each refused. */
  it('WorkflowStages_BadPaths_AreRefused', () => {
    const order = 'The stages are one first stage that is a task batch, a single-agent stage or a document stage, then the later stages, with a boundary stage last.';
    expect(stageFindings(capsuleOf([single, boundary, verify], 'single-agent', 1))).toContain(order);
    expect(stageFindings(capsuleOf([verify, single], 'single-agent', 1))).toContain(order);
    expect(stageFindings(capsuleOf([single, verify], 'single-agent', 2)))
      .toContain('A task batch holds at least one task, a single-agent stage holds one task, and a document stage holds none.');
  });

  /** A document capsule pins no integration ref, so a boundary or verify stage after its document stages is refused. */
  it('WorkflowStages_DocumentPathWithBoundary_IsRefused', () => {
    const only = 'A capsule that starts at a document stage pins no integration ref, so it holds only document stages.';
    expect(stageFindings(capsuleOf([gathering, boundary], 'task-batch', 0))).toContain(only);
    expect(stageFindings(capsuleOf([gathering, verify], 'task-batch', 0))).toContain(only);
    expect(stageFindings(capsuleOf([gathering, report], 'task-batch', 0))).not.toContain(only);
  });
});

/** Only compiler 9 lists stages. The list is one task-batch stage, then at most one critic, then at most one boundary. */
describe('compiler 9 stage list', () => {
  const integration = { ref: 'refs/heads/integration' };
  const review = {
    acceptance: { rule: 'compute-verdict-v1', maxHigh: 0, blockOnReason: true },
    invariantIds: [] as string[],
    resultContractRef: 'critic-result-v1',
  };
  const staged = (version: string, stages: readonly Record<string, unknown>[] | undefined): ExarchosCapsuleV1 => {
    const base = baseValidCapsule();
    const tasks = base.graph.tasks.map((task) => ({ ...task, stepId: 'delegate', stage: { kind: 'task-batch', stepId: 'delegate' } }));
    return ExarchosCapsuleV1Schema.parse({ ...base, provenance: { ...base.provenance, compilerVersion: version },
      graph: { ...base.graph, tasks, ...(stages === undefined ? {} : { stages }) },
      settlementContract: { ...base.settlementContract, integration } });
  };
  const stageFindings = (capsule: ExarchosCapsuleV1): string[] =>
    resolveCapsuleReferences(capsule).violations.filter((v) => v.at.startsWith('graph.stages')).map((v) => v.message).sort();
  const full = [
    { kind: 'task-batch', stageId: 'delegate', stepId: 'delegate' },
    { kind: 'critic', stageId: 'review', stepId: 'review', reviewContext: review },
    { kind: 'boundary', stageId: 'synthesize', stepId: 'synthesize' },
  ];

  /** A compiler 9 capsule with the full ordered list has no stage finding, and one with no list is refused. */
  it('Stages_CompilerNineRequiresTheOrderedList', () => {
    expect(stageFindings(staged('exarchos-prepare-9', full))).toEqual([]);
    expect(stageFindings(staged('exarchos-prepare-9', undefined))).toEqual(['Compiler 9 requires the stage list.']);
  });

  /** Each earlier compiler refuses a stage list. */
  it('Stages_EarlierCompilersRefuseTheList', () => {
    for (const version of ['exarchos-prepare-8', 'exarchos-prepare-8-vcs', 'capsule-compiler-0']) {
      expect(stageFindings(staged(version, full)), version).toContain('Only compiler 9 and compiler 10 list the stages.');
    }
  });

  /** A list out of order, a boundary with no critic and a second task batch are each refused. */
  it.each<[string, readonly Record<string, unknown>[]]>([
    ['critic first', [full[1] ?? {}, full[0] ?? {}]],
    ['boundary with no critic', [full[0] ?? {}, full[2] ?? {}]],
    ['two task batches', [full[0] ?? {}, full[0] ?? {}]],
    ['boundary before critic', [full[0] ?? {}, full[2] ?? {}, full[1] ?? {}]],
  ])('Stages_%s_IsRefused', (_name, stages) => {
    expect(stageFindings(staged('exarchos-prepare-9', stages)))
      .toContain('The stages are one task-batch stage, then at most one critic stage, then at most one boundary stage.');
  });

  /** A stage id that differs from its step id, a stage id that names a task and an unbound review invariant are each refused. */
  it('Stages_IdentityAndReviewInvariantsAreChecked', () => {
    expect(stageFindings(staged('exarchos-prepare-9', [full[0] ?? {}, { ...full[1], stageId: 'critic' }])))
      .toContain('A stage id equals its step id and names no task.');
    expect(stageFindings(staged('exarchos-prepare-9', [full[0] ?? {}, { ...full[1], stageId: 'task-compile', stepId: 'task-compile' }])))
      .toContain('A stage id equals its step id and names no task.');
    expect(stageFindings(staged('exarchos-prepare-9', [full[0] ?? {}, { ...full[1], reviewContext: { ...review, invariantIds: ['INV-404'] } }])))
      .toContain('A review invariant names an invariant of the authority.');
    expect(stageFindings(staged('exarchos-prepare-9', [{ ...full[0], stageId: 'build', stepId: 'build' }])))
      .toContain('The task stage names the stage of each task.');
  });
});
