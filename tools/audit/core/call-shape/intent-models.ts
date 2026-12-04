// The recorded judgements: which located call belongs to which path of each
// workflow, and why. The unit is the workflow, not the skill: one model reads
// every skill that the path of its workflow passes through.
//
// Nothing here is a count. Each entry names a call and a piece of source text
// that pins it. The census resolves both against the live file. The census
// refuses when an anchor stops resolving or when no entry accounts for a located
// call. Thus this table cannot drift from the skills it reads.

import type { CensusModel, ExceptionModel, SiteRef, WorkflowModel } from './census.js';

const O = 'remit';
const V = 'remit';

function at(source: string, call: string, needle: string): SiteRef {
  return { source, call, at: needle };
}

const PREPARE = at('delegate', `${O}.prepare`, 'remit prepare --input prepare-request.json');
const SETTLE = at('delegate', `${O}.settle`, 'remit settle --input settle-request.json');
const LAND = at('delegate', 'native:Bash', 'git -C <integration checkout> merge --no-edit <task branch>');
const REVIEW_CHAIN = at('delegate', 'native:load-skill:review', 'Load `@skills/review/SKILL.md`');
const FIXER = { kind: 'mention', call: 'native:dispatch', cite: { source: 'delegate', needle: 'Give a fresh fixer the settlement finding' } } as const;

/** A correction of a single-task workflow: the cause is fixed, and a new batch on the same capsule is settled. */
function correction(source: string, settle: SiteRef, needle: string): ExceptionModel {
  return {
    id: 'corrective-capsule',
    label: 'a task or a stage is unresolved after settlement, so the cause is fixed and a new batch is settled on the same capsule',
    trigger: { source, needle },
    through: null,
    extra: [{ kind: 'site', ref: settle, why: 'the correction: a new batch id on the same capsule' }],
    reentersNormalPath: false,
    why: 'One correction. Settlement sets no limit on corrections, so the count is a lower bound. Settlement compiles no capsule on this path, so no prepare follows.',
  };
}

const FEATURE: WorkflowModel = {
  id: 'feature',
  skills: ['ideate', 'plan', 'delegate', 'review', 'synthesize'],
  boundary: {
    label: 'the settle that judges the synthesis boundary walks the workflow to completed',
    cite: { source: 'delegate', needle: 'The settle walked to `completed`.' },
  },
  normal: [
    { kind: 'site', ref: at('ideate', 'native:load-skill:plan', 'Load `@skills/plan/SKILL.md`'), why: 'ideation writes the design record and chains to planning. It makes no Remit call' },
    {
      kind: 'mention',
      call: 'native:dispatch',
      cite: { source: 'plan', needle: 'Dispatch fresh-context refuters with the harness subagent tool.' },
      why: 'planning dispatches independent refuters with the harness. The count represents one dispatch and is a lower bound. The approval of the file is a term of the first prepare',
    },
    {
      kind: 'site',
      ref: at('plan', `${V}.design`, 'remit design --files <file>,<file> --json'),
      why: 'planning reads the current design units for the files of the change one time, before it asks. A read changes no state, so it is no workflow call',
    },
    {
      kind: 'site',
      ref: PREPARE,
      why: 'starts the workflow from the approved typed plan and compiles the capsule of the whole workflow, and announces its tasks in the same commit',
    },
    {
      kind: 'site',
      ref: at('delegate', `${V}.design`, 'remit design -f <featureId> -t <taskId> --json'),
      per: 'perTask',
      why: 'the coordinator reads the design units of each task and builds its packet from them. The worker makes no call',
    },
    {
      kind: 'mention', call: 'native:dispatch',
      cite: { source: 'delegate', needle: 'Dispatch independent tasks together' },
      per: 'perTask',
      why: 'every independent task is dispatched, all in one message but one spawn each',
    },
    { kind: 'mention', call: 'native:collect-result', cite: { source: 'delegate', needle: 'Collect the completed reports' }, per: 'perTask', why: 'each background result is collected' },
    { kind: 'site', ref: LAND, per: 'perTask', why: 'the harness lands each head on the integration ref with git before the settle' },
    {
      kind: 'site',
      ref: REVIEW_CHAIN,
      why: 'the review skill dispatches one reviewer on the integration tip and returns the critic claim. It makes no Remit call on this path',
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
        { ...FIXER, why: 'fresh fixer dispatch to the worktree of the unresolved task' },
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
        { ...FIXER, why: 'a fixer for the HIGH findings, in a worktree from the integration tip' },
        { kind: 'site', ref: LAND, why: 'the harness lands the fix on the integration ref' },
        { kind: 'site', ref: REVIEW_CHAIN, why: 'the review of the new tip' },
        { kind: 'site', ref: SETTLE, why: 'a critic-only batch on the same capsule. Settlement runs the integration gate over the accepted heads of every capsule task' },
      ],
      reentersNormalPath: false,
      bound: { max: 5, cite: { source: 'review', needle: 'default **5**' } },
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
      id: 'critic-blocked-retry',
      label: 'a BLOCKED verdict holds the critic batch without a pending deviation, so a new critic claim goes into a new batch',
      trigger: { source: 'delegate', needle: '**`critic.verdict: "BLOCKED"`.**' },
      through: `${O}.settle`,
      extra: [
        { kind: 'site', ref: REVIEW_CHAIN, why: 'review yields the new critic claim' },
        { kind: 'site', ref: SETTLE, why: 'settle a new batch with the new critic claim' },
      ],
      reentersNormalPath: false,
      why: 'The held critic batch takes no deviation decision. This branch reuses the current capsule.',
    },
    {
      id: 'critic-blocked-reprepare',
      label: 'a BLOCKED verdict holds the critic batch without a pending deviation, and the coordinator prepares again',
      trigger: { source: 'delegate', needle: '**`critic.verdict: "BLOCKED"`.**' },
      through: `${O}.settle`,
      extra: [{ kind: 'site', ref: PREPARE, why: 'the alternative to settling a fresh critic batch is to prepare again' }],
      reentersNormalPath: false,
      why: 'Counted through the new prepare. Later work depends on the capsule it returns.',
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
      extra: [{ kind: 'site', ref: at('delegate', `${O}.describe`, '1. Read the workflow with `remit describe'), why: 'one read of the stored workflow' }],
      reentersNormalPath: false,
      why: 'Counted as a recovery read added to a workflow that otherwise completes. Listing the worktrees is an unfenced shell step and is not counted.',
    },
  ],
  conditional: [
    {
      kind: 'site',
      ref: at('delegate', `${O}.read_prepared_capsule`, 'remit capsule --stream-id'),
      per: 'perPage',
      why: 'read each page of a capsule whose prepare receipt was capped',
    },
    {
      kind: 'site',
      ref: at('delegate', `${O}.describe`, 'Read the stream with `remit describe -f <featureId>`, and report the phase'),
      why: 'a read of the stream after a PHASE_NOT_PREPARABLE refusal',
    },
  ],
  excluded: [
    { ref: at('delegate', `${O}.prepare`, '1. `remit prepare` compiles one immutable'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('delegate', `${O}.settle`, '2. `remit settle` judges one batch'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('review', `${O}.settle`, 'The coordinator submits the claim with `remit settle`'), kind: 'restatement', why: 'the overview of the review skill names the settle that the delegate batch carries' },
    {
      ref: at('review', `${O}.settle`, 'remit settle --input critic-request.json'),
      kind: 'alternate-mode',
      why: 'a critic-only batch when the review skill runs on its own. From the delegate skill, the claim goes into the delegate batch, and the review makes no call',
    },
    {
      ref: at('plan', `${V}.design`, 'remit design --current --path <directory>/ --json'),
      kind: 'alternate-mode',
      why: 'the same one read of the current units, for a directory in place of a list of files',
    },
    {
      ref: at('delegate', `${V}.design`, 'remit design --history <earlier featureId>#<decision id> --json'),
      kind: 'beyond-boundary',
      why: 'a correction after settle is a new workflow. This read shows the earlier unit superseded after the prepare of that new workflow',
    },
    { ref: at('delegate', 'native:load-skill:synthesize', 'Load `@skills/synthesize/SKILL.md`'), kind: 'beyond-boundary', why: 'invokes the synthesize skill after the settle that completes the workflow' },
    {
      ref: at('delegate', 'cli.testgen', 'runs `remit testgen generate_property_tests --input <request file>`'),
      kind: 'beyond-boundary',
      why: 'the worker runs testgen in its worktree to emit the test of a decision check. It is no workflow call of the coordinator',
    },
    {
      ref: at('synthesize', `${O}.describe`, 'remit describe -f <featureId> --json'),
      kind: 'beyond-boundary',
      why: 'a read of the completed workflow when the coordinator does not hold the last settle receipt',
    },
    {
      ref: at('synthesize', 'native:Bash', 'cat > /tmp/pr-body.md'),
      kind: 'beyond-boundary',
      why: 'the harness writes a description for each PR after the workflow is complete',
    },
    {
      ref: at('synthesize', 'native:Bash', 'git push --force-with-lease=<ref>:<expected-sha>'),
      kind: 'beyond-boundary',
      why: 'an optional push after a direct edit of a stack branch, outside the settled workflow',
    },
    {
      ref: at('synthesize', `${O}.prepare`, 'start a new workflow for it with `remit prepare`'),
      kind: 'beyond-boundary',
      why: 'a new workflow for work after the boundary tip',
    },
    {
      ref: at('synthesize', `${O}.prepare`, 'A change that needs governance is a new workflow with `remit prepare`'),
      kind: 'beyond-boundary',
      why: 'a new workflow for an edit after the boundary tip',
    },
  ],
};

const DEBUG_PREPARE = at('debug', `${O}.prepare`, 'remit prepare --input prepare-request.json');
const DEBUG_SETTLE = at('debug', `${O}.settle`, 'remit settle --input settle-request.json');

const DEBUG: WorkflowModel = {
  id: 'debug',
  skills: ['debug', 'review'],
  tracks: ['hotfix', 'thorough'],
  boundary: {
    label: 'the settle of the fix walks the stage path of the track to completed',
    cite: { source: 'debug', needle: 'One settle walks the stage path to `completed`.' },
  },
  normal: [
    {
      kind: 'site',
      ref: DEBUG_PREPARE,
      why: 'starts the workflow from the approved typed plan. The bootstrap records the triage, investigation and design phases, which are harness work before this call',
    },
    { kind: 'site', ref: at('debug', 'native:Bash', 'git worktree add .worktrees/<taskId> -b debug/<issue-slug>'), why: 'the harness makes the worktree of the fix' },
    { kind: 'site', ref: at('debug', 'native:Bash', 'git -C <integration checkout> merge --no-edit debug/<issue-slug>'), why: 'the harness lands the fix on the integration ref' },
    {
      kind: 'mention',
      call: 'native:dispatch',
      cite: { source: 'debug', needle: 'Run `@skills/review/SKILL.md` on the integration tip.' },
      track: 'thorough',
      why: 'on the thorough track, the review skill dispatches one reviewer and returns the critic claim with no Remit call',
    },
    {
      kind: 'site',
      ref: DEBUG_SETTLE,
      why: 'one batch with the fix claim and, on the thorough track, the critic claim. Settlement walks the stage path of the track to completed in one commit',
    },
  ],
  exceptions: [correction('debug', DEBUG_SETTLE, 'A receipt with `corrective-capsule`, `rejected`, a stayed `phaseMove`')],
  conditional: [
    {
      kind: 'site',
      ref: at('debug', `${O}.describe`, 'and `remit describe -f <featureId>` shows it'),
      why: 'a read of an abandoned workflow, which gets no later settlement',
    },
    { kind: 'site', ref: at('debug', `${O}.describe`, 'It reads the workflow with `remit describe`'), why: 'a recovery read after a context break' },
    {
      kind: 'site',
      ref: at('debug', `${O}.read_prepared_capsule`, 'the capsule with `remit capsule`'),
      why: 'a recovery read of the capsule after a context break',
    },
  ],
  excluded: [
    {
      ref: at('review', `${O}.settle`, 'The coordinator submits the claim with `remit settle`'),
      kind: 'restatement',
      why: 'in thorough debug, the coordinator sends the critic claim in the debug batch',
    },
    {
      ref: at('review', `${O}.settle`, 'remit settle --input critic-request.json'),
      kind: 'alternate-mode',
      why: 'the standalone review recipe does not run when thorough debug calls the skill for a claim',
    },
    { ref: at('debug', `${O}.prepare`, '1. `remit prepare` starts the workflow'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('debug', `${O}.settle`, '2. `remit settle` judges the fix claim'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('debug', `${O}.settle`, '- [ ] `remit settle` moved the phase to `completed`'), kind: 'restatement', why: 'a completion criterion of the hotfix track' },
    { ref: at('debug', `${O}.settle`, '- [ ] `remit settle` walked to `completed` at the synthesis boundary'), kind: 'restatement', why: 'a completion criterion of the thorough track' },
  ],
};

const REFACTOR_SETTLE = at('refactor', `${O}.settle`, 'remit settle --input settle-request.json');

const REFACTOR: WorkflowModel = {
  id: 'refactor',
  skills: ['refactor', 'delegate'],
  boundary: {
    label: 'the settle of the task and documentation claims walks the polish stage path to completed',
    cite: { source: 'refactor', needle: 'the settle walks `polish-implement`, `polish-validate` and `polish-update-docs` to `completed`' },
  },
  normal: [
    { kind: 'site', ref: at('refactor', 'native:Bash', 'git diff <task base commit> <integration tip> -- tests/'), why: 'the oracle check of the characterization tests before the settle' },
    {
      kind: 'site',
      ref: at('refactor', `${O}.prepare`, 'remit prepare --input prepare-request.json'),
      why: 'starts the polish workflow from the approved typed plan. The bootstrap records explore and brief, which are harness work before this call',
    },
    {
      kind: 'site',
      ref: REFACTOR_SETTLE,
      why: 'one batch with the task claim and the documentation claim. Settlement walks polish-implement, polish-validate and polish-update-docs to completed',
    },
  ],
  exceptions: [correction('refactor', REFACTOR_SETTLE, 'A polish receipt that is not `settled` takes a correction')],
  conditional: [],
  excluded: [
    { ref: at('refactor', `${O}.prepare`, '1. `remit prepare` starts the workflow'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('refactor', `${O}.settle`, '2. `remit settle` judges the task claims'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    {
      ref: at('refactor', 'native:load-skill:plan', 'Load `@skills/plan/SKILL.md`'),
      kind: 'alternate-mode',
      why: 'the overhaul track decomposes its brief with the plan skill, which makes no Remit call',
    },
    {
      ref: at('refactor', 'native:load-skill:delegate', 'Load `@skills/delegate/SKILL.md`'),
      kind: 'alternate-mode',
      why: 'the overhaul track runs the delegate skill, whose prepare and settle are the 2 calls of the feature path',
    },
    { ref: at('refactor', 'native:load-skill:synthesize', 'Load `@skills/synthesize/SKILL.md`'), kind: 'beyond-boundary', why: 'the overhaul track opens the PR with harness tools after the settle that completes the workflow' },
  ],
};

const ONESHOT_SETTLE = at('oneshot', `${O}.settle`, 'remit settle --input settle-request.json');

const ONESHOT: WorkflowModel = {
  id: 'oneshot',
  skills: ['oneshot'],
  boundary: {
    label: 'the settle of the one task walks the workflow to completed',
    cite: { source: 'oneshot', needle: '`phaseMove.to: "completed"`: the workflow is complete.' },
  },
  normal: [
    {
      kind: 'site',
      ref: at('oneshot', `${O}.prepare`, 'remit prepare --input prepare-request.json'),
      why: 'starts the workflow from the approved typed plan with its synthesis policy, and walks plan to implementing',
    },
    { kind: 'site', ref: at('oneshot', 'native:Bash', 'git worktree add .worktrees/<taskId> -b oneshot/<taskId>'), why: 'the harness makes the worktree of the task' },
    { kind: 'site', ref: at('oneshot', 'native:Bash', 'git -C <integration checkout> merge --no-edit oneshot/<taskId>'), why: 'the harness lands the task on the integration ref' },
    {
      kind: 'site',
      ref: ONESHOT_SETTLE,
      why: 'one claim for the task. Settlement walks implementing to completed, through synthesize under the policy always',
    },
  ],
  exceptions: [correction('oneshot', ONESHOT_SETTLE, '- `corrective-capsule`: the task is unresolved.')],
  conditional: [],
  excluded: [
    { ref: at('oneshot', `${O}.prepare`, '1. `remit prepare` starts the workflow'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('oneshot', `${O}.settle`, '2. `remit settle` judges the task claim'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('oneshot', `${O}.prepare`, 'and `remit prepare` returned a capsule'), kind: 'restatement', why: 'a completion criterion' },
    { ref: at('oneshot', `${O}.settle`, '- [ ] `remit settle` moved the phase to `completed`'), kind: 'restatement', why: 'a completion criterion' },
    {
      ref: at('oneshot', `${V}.design`, 'remit design --history <earlier featureId>#<decision id> --json'),
      kind: 'beyond-boundary',
      why: 'a correction after settle is a new workflow. This read shows the earlier unit superseded after the prepare of that new workflow',
    },
  ],
};

const DISCOVERY_SETTLE = at('discover', `${O}.settle`, 'remit settle --input settle-request.json');

const DISCOVERY: WorkflowModel = {
  id: 'discovery',
  skills: ['discover'],
  boundary: {
    label: 'the settle of the two document claims walks the workflow to completed',
    cite: { source: 'discover', needle: 'The settle walks `gathering` to `synthesizing` to `completed`.' },
  },
  normal: [
    {
      kind: 'site',
      ref: at('discover', `${O}.prepare`, 'remit prepare --input prepare-request.json'),
      why: 'starts the workflow from the approved typed plan and compiles the two document stages',
    },
    {
      kind: 'site',
      ref: DISCOVERY_SETTLE,
      why: 'one document claim for each stage. Settlement checks each path in the tree of its commit and walks gathering and synthesizing to completed',
    },
  ],
  exceptions: [correction('discover', DISCOVERY_SETTLE, 'A path that is not in the tree of its commit leaves its stage unresolved.')],
  conditional: [],
  excluded: [
    { ref: at('discover', `${O}.prepare`, '1. `remit prepare` starts the workflow'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
    { ref: at('discover', `${O}.settle`, '2. `remit settle` judges one document claim'), kind: 'restatement', why: 'the overview names the two calls that the steps spell' },
  ],
};

export const CALL_SHAPE_MODEL: CensusModel = {
  sources: {
    ideate: 'content/design/skills/ideate/SKILL.md',
    plan: 'content/design/skills/plan/SKILL.md',
    delegate: 'content/delivery/skills/delegate/SKILL.md',
    review: 'content/review/skills/review/SKILL.md',
    synthesize: 'content/synthesis/skills/synthesize/SKILL.md',
    debug: 'content/remediation/skills/debug/SKILL.md',
    refactor: 'content/remediation/skills/refactor/SKILL.md',
    oneshot: 'content/delivery/skills/oneshot/SKILL.md',
    discover: 'content/design/skills/discover/SKILL.md',
  },
  authoring: ['ideate', 'plan'],
  workflows: [FEATURE, DEBUG, REFACTOR, ONESHOT, DISCOVERY],
};
