// The recorded judgements: which located call belongs to which path for each
// named intent, and why.
//
// Nothing here is a count. Each entry names a call and a piece of source text
// that pins it. The census resolves both against the live file. The census
// refuses when an anchor stops resolving or when no entry accounts for a located
// call. Thus this table cannot drift from the skills it reads.

import type { CensusModel, IntentModel, SiteRef } from './census.js';

const O = 'exarchos_orchestrate';
const V = 'exarchos_view';

function at(source: string, call: string, needle: string): SiteRef {
  return { source, call, at: needle };
}

const PLAN: IntentModel = {
  id: 'plan',
  source: 'plan',
  authoringOnly: true,
  boundary: {
    label: 'approved handoff to delegate',
    cite: { source: 'plan', needle: '## Approved handoff to delegate' },
  },
  normal: [
    {
      kind: 'mention',
      call: 'native:SPAWN_AGENT_CALL',
      cite: { source: 'plan', needle: 'Dispatch fresh-context refuters with the harness subagent tool.' },
      why: 'The harness dispatches independent refuters. The call count represents one dispatch and is a lower bound.',
    },
  ],
  exceptions: [],
  conditional: [],
  excluded: [],
};

const SETTLE = at('delegate', `${O}.settle`, '{{EXARCHOS_CLI}} settle --input settle-request.json');
const PREPARE = at('delegate', `${O}.prepare`, '{{EXARCHOS_CLI}} prepare --input prepare-request.json');
const LAND = at('delegate', 'native:Bash', 'git -C <integration checkout> merge --no-edit <task branch>');
const REVIEW_CHAIN = at('delegate', 'native:CHAIN', '{{CHAIN next="review"');
const FIXER = at('delegate', 'native:SPAWN_AGENT_CALL', 'agent="fixer"');

const TASK_COMPLETION: IntentModel = {
  id: 'task-completion',
  source: 'delegate',
  boundary: {
    label: 'settle records each accepted task complete',
    cite: { source: 'delegate', needle: '| "This task\'s behavior is covered and its tests can fail" | **Settlement** |' },
  },
  normal: [
    {
      kind: 'site',
      ref: SETTLE,
      why: 'settle runs the task-completion segment of each claimed task in process, in the worktree that the claim names. The coordinator runs no gate and makes no other call for a task',
    },
  ],
  exceptions: [
    {
      id: 'gate-failure-fix',
      label: 'a gate of a task halts, so a fixer is dispatched, the fix lands and the task is settled in a new batch',
      trigger: { source: 'delegate', needle: '### Fix a failed task' },
      through: `${O}.settle`,
      extra: [
        { kind: 'site', ref: FIXER, why: 'fresh fixer dispatch on the earlier branch of the task' },
        { kind: 'site', ref: LAND, why: 'the harness lands the new head of the task on the integration ref' },
        { kind: 'site', ref: SETTLE, why: 'the correction: a new batch id on the same capsule that claims the fixed task, whose segment runs again' },
      ],
      reentersNormalPath: false,
      why: 'One halted task, fixed once. Settlement sets no limit on corrections, so the count is a lower bound.',
    },
  ],
  conditional: [],
  excluded: [],
};

const DELEGATION: IntentModel = {
  id: 'delegation',
  source: 'delegate',
  boundary: {
    label: 'the settle that judges the synthesis boundary walks the workflow to completed',
    cite: { source: 'delegate', needle: 'The settle walked to `completed`.' },
  },
  normal: [
    {
      kind: 'site',
      ref: PREPARE,
      why: 'compiles the capsule of the whole workflow that every packet is built from, and announces its tasks in the same commit',
    },
    {
      kind: 'site',
      ref: at('delegate', 'native:SPAWN_AGENT_CALL', 'agent="implementer"'),
      per: 'perTask',
      why: 'every independent task is dispatched, all in one message but one spawn each',
    },
    { kind: 'site', ref: at('delegate', 'native:SUBAGENT_RESULT_API', '{{SUBAGENT_RESULT_API}}'), per: 'perTask', why: 'each background result is collected' },
    { kind: 'site', ref: LAND, per: 'perTask', why: 'the harness lands each head on the integration ref with git before the settle' },
    {
      kind: 'site',
      ref: REVIEW_CHAIN,
      why: 'the review skill dispatches one reviewer on the integration tip and returns the critic claim. It makes no Exarchos call on this path',
    },
    {
      kind: 'site',
      ref: SETTLE,
      why: 'one call submits every task claim and the critic claim. Settlement runs the gates of each task, the integration suite at the tip and the critic segment, and walks delegate, review, synthesize and completed in one commit',
    },
  ],
  exceptions: [
    {
      id: 'phase-not-moved',
      label: 'the settle receipt holds a stayed phaseMove, so the false facts are corrected and a new batch is settled',
      trigger: { source: 'delegate', needle: 'Correct the false facts, then settle a new batch on the same capsule' },
      through: null,
      extra: [{ kind: 'site', ref: SETTLE, why: 'a new batch on the same capsule after the false facts are corrected. There is no phase verb' }],
      reentersNormalPath: false,
      why: 'The recovery of a stayed or not-decided move is another settle, never a phase move by hand. Correcting a fact names no call.',
    },
    {
      id: 'corrective-capsule',
      label: 'a task is unresolved after settlement, so a fixer is dispatched and the task is settled in a new batch on the same capsule',
      trigger: { source: 'delegate', needle: '**`corrective-capsule`.** The tasks that passed are complete' },
      through: `${O}.settle`,
      extra: [
        { kind: 'site', ref: FIXER, why: 'fresh fixer dispatch to the worktree of the unresolved task' },
        { kind: 'site', ref: LAND, why: 'the harness lands the new head' },
        { kind: 'site', ref: REVIEW_CHAIN, why: 'the review of the new integration tip, which returns a new critic claim' },
        { kind: 'site', ref: SETTLE, why: 'the correction: a new batch id on the same capsule that claims only the unresolved tasks, with the new critic claim' },
      ],
      reentersNormalPath: false,
      why: 'Counted to the correction that settles. A blocked or skipped task takes another harness step, which the count does not show. Settlement compiles no capsule on this path, so no prepare follows. A second correction has no limit, so the count is a lower bound.',
    },
    {
      id: 'critic-needs-fixes',
      label: 'the critic finds HIGH findings, so the fixes land and a critic-only batch is settled',
      trigger: { source: 'delegate', needle: '### Fix critic findings' },
      through: `${O}.settle`,
      extra: [
        { kind: 'site', ref: FIXER, why: 'a fixer for the HIGH findings, in a worktree from the integration tip' },
        { kind: 'site', ref: LAND, why: 'the harness lands the fix on the integration ref' },
        { kind: 'site', ref: REVIEW_CHAIN, why: 'the review of the new tip' },
        { kind: 'site', ref: SETTLE, why: 'a critic-only batch on the same capsule. Settlement runs the integration gate over the accepted heads of every capsule task' },
      ],
      reentersNormalPath: false,
      why: 'The phase stays at review after the first settle. The critic-only batch walks review, synthesize and completed. Further rounds have the escalation bound of the review skill, so the count is a lower bound.',
    },
    {
      id: 'settlement-rejected',
      label: 'settlement rejects the request for an error in a claim or a deviation, so the corrected request is settled in a new batch',
      trigger: { source: 'delegate', needle: '**`rejected`.** The request or a deviation is in error' },
      through: `${O}.settle`,
      extra: [{ kind: 'site', ref: SETTLE, why: 'the corrected request, settled under a new batch id on the same capsule' }],
      reentersNormalPath: false,
      why: 'A request error only. The correction is to the request, so no fixer is dispatched.',
    },
    {
      id: 'deviation-pending',
      label: 'a worker proposed a deviation, so the batch is held for a decision and settled again with it',
      trigger: { source: 'delegate', needle: '**`deviation-pending`.** A deviation waits for its decision' },
      through: `${O}.settle`,
      extra: [{ kind: 'site', ref: SETTLE, why: 'the same batch settled again with the decisions and no claims, through the same settle recipe' }],
      reentersNormalPath: false,
      why: 'An accepted decision verifies the held work on that call. A rejected one rejects the batch, which is the settlement-rejected path.',
    },
    {
      id: 'recompile-required',
      label: 'the capsule was stale when the batch arrived, so prepare runs again and the batch is settled under the capsule it returns',
      trigger: { source: 'delegate', needle: '**`recompile-required`.** The capsule was stale when the batch arrived' },
      through: `${O}.settle`,
      extra: [
        { kind: 'site', ref: PREPARE, why: 'a compile continuation under the design version that the later revision recorded' },
        { kind: 'site', ref: SETTLE, why: 'the settle under the capsule that prepare returned' },
      ],
      reentersNormalPath: false,
      why: 'Nothing was verified under the stale batch. Dispatching a named task again is a harness call that the branch does not name, so the harness count is a lower bound.',
    },
    {
      id: 'material-revision',
      label: 'a receipt carries a design revision, so the next prepare is the continuation and the capsule it recompiles is settled',
      trigger: { source: 'delegate', needle: '**`designRevision` on the receipt.**' },
      through: `${O}.settle`,
      extra: [
        { kind: 'site', ref: SETTLE, why: 'the decision round that accepts a deviation of a material kind and records the revision' },
        { kind: 'site', ref: PREPARE, why: 'the continuation compiles under the new design version' },
        { kind: 'site', ref: SETTLE, why: 'the settle of the recompiled capsule' },
      ],
      reentersNormalPath: false,
      why: 'The whole path of a material deviation with a human decision, counted to the settlement of the recompiled capsule.',
    },
    {
      id: 'context-compaction',
      label: 'context compacts mid-delegation, so the workflow is read before continuing',
      trigger: { source: 'delegate', needle: 'If context compaction occurs during delegation:' },
      through: null,
      extra: [{ kind: 'site', ref: at('delegate', `${V}.inspect`, '1. Read the workflow with `{{EXARCHOS_CLI}} describe'), why: 'one read of the stored workflow' }],
      reentersNormalPath: false,
      why: 'Counted as a recovery read added to a delegation that otherwise completes. Listing the worktrees is an unfenced shell step and is not counted.',
    },
  ],
  conditional: [
    {
      kind: 'site',
      ref: at('delegate', `${O}.read_prepared_capsule`, '{{EXARCHOS_CLI}} capsule --stream-id'),
      why: 'a page read of a capsule whose prepare receipt was capped, once for each page',
    },
    {
      kind: 'site',
      ref: at('delegate', `${V}.inspect`, 'Read the stream with `{{EXARCHOS_CLI}} describe -f <featureId>`, and report the phase'),
      why: 'a read of the stream after a PHASE_NOT_PREPARABLE refusal',
    },
  ],
  excluded: [
    { ref: at('delegate', `${O}.prepare`, '1. `{{EXARCHOS_CLI}} prepare` compiles one immutable'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('delegate', `${O}.settle`, '2. `{{EXARCHOS_CLI}} settle` judges one batch'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('delegate', 'native:CHAIN', '{{CHAIN next="synthesize"'), kind: 'beyond-boundary', why: 'invokes the synthesize skill after the settle that completes the workflow' },
  ],
};

const REVIEW: IntentModel = {
  id: 'review',
  source: 'review',
  boundary: {
    label: 'the critic-only settle after a critic fix',
    cite: { source: 'review', needle: '## Settle the claim' },
  },
  normal: [
    {
      kind: 'mention',
      call: 'native:SPAWN_AGENT_CALL',
      cite: { source: 'review', needle: '4. Dispatches one reviewer agent through the spawn primitive of the runtime.' },
      why: 'the reviewer is dispatched as a subagent; no placeholder spells the call',
    },
    {
      kind: 'site',
      ref: at('review', `${O}.settle`, '{{EXARCHOS_CLI}} settle --input critic-request.json'),
      why: 'the critic-only batch on the same capsule. From the delegate skill, the claim goes into the delegate batch instead, and the review makes no call',
    },
  ],
  exceptions: [
    {
      id: 'needs-fixes',
      label: 'the verdict is NEEDS_FIXES, so the fixes land, the new tip is reviewed and a critic-only batch is settled again',
      trigger: { source: 'review', needle: '**`NEEDS_FIXES`**: the outcome is `corrective-capsule`' },
      through: `${O}.settle`,
      extra: [
        {
          kind: 'mention',
          call: 'native:SPAWN_AGENT_CALL',
          cite: { source: 'review', needle: '4. Dispatches one reviewer agent through the spawn primitive of the runtime.' },
          why: 'the review of the new tip',
        },
        { kind: 'site', ref: at('review', `${O}.settle`, '{{EXARCHOS_CLI}} settle --input critic-request.json'), why: 'the next critic-only batch' },
      ],
      reentersNormalPath: false,
      bound: { max: 5, cite: { source: 'review', needle: 'default **5**' } },
      why: 'One fix round. The fixes are the delegate fix mode, beyond this boundary.',
    },
  ],
  conditional: [],
  excluded: [
    { ref: at('review', `${O}.settle`, 'The coordinator submits the claim with `{{EXARCHOS_CLI}} settle`'), kind: 'restatement', why: 'the overview names the settle that the section spells' },
  ],
};

const SYNTHESIS: IntentModel = {
  id: 'synthesis',
  source: 'synthesize',
  harnessOnly: true,
  boundary: {
    label: 'human checkpoint: merge the stack',
    cite: { source: 'synthesize', needle: '**Human checkpoint:**' },
  },
  normal: [
    { kind: 'site', ref: at('synthesize', 'native:Bash', 'cat > /tmp/pr-body.md'), per: 'perPr', why: 'a description is written for each PR in the stack' },
    {
      kind: 'mention',
      call: 'native:Bash',
      cite: { source: 'synthesize', needle: 'the coordinator creates the PR through its harness, outside governance.' },
      per: 'perPr',
      why: 'the harness creates each PR, outside governance',
    },
  ],
  exceptions: [],
  conditional: [
    {
      kind: 'site',
      ref: at('synthesize', `${V}.inspect`, '{{EXARCHOS_CLI}} describe -f <featureId> --json'),
      why: 'a read of the workflow only when the coordinator does not hold the last settle receipt',
    },
    {
      kind: 'site',
      ref: at('synthesize', 'native:Bash', 'git push --force-with-lease=<ref>:<expected-sha>'),
      why: 'direct edits to stack branches are optional, and the push applies only after one',
    },
  ],
  excluded: [
    {
      ref: at('synthesize', `${O}.prepare`, 'start a new workflow for it with `{{EXARCHOS_CLI}} prepare`'),
      kind: 'beyond-boundary',
      why: 'a new workflow for work after the boundary tip, outside this synthesis',
    },
    {
      ref: at('synthesize', `${O}.prepare`, 'A change that needs governance is a new workflow with `{{EXARCHOS_CLI}} prepare`'),
      kind: 'beyond-boundary',
      why: 'a new workflow for an edit after the boundary tip, outside this synthesis',
    },
  ],
};

export const CALL_SHAPE_MODEL: CensusModel = {
  sources: {
    plan: 'content/design/skills/plan/SKILL.md',
    delegate: 'content/delivery/skills/delegate/SKILL.md',
    review: 'content/review/skills/review/SKILL.md',
    synthesize: 'content/synthesis/skills/synthesize/SKILL.md',
  },
  intents: [PLAN, DELEGATION, TASK_COMPLETION, REVIEW, SYNTHESIS],
};
