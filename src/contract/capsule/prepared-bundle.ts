/** Structural prepared-bundle codec. Semantic record validation belongs to the record reader. */
import { WorkflowDefinitionV1Schema, type WorkflowDefinitionV1 } from '@lvlup-sw/strategos-contracts';
import { hasImportedBundle } from '../../utils/imported-compilers.js';
import { z } from 'zod';
import { readDesignRecord } from '../../workflow/design-record/read.js';
import { stagePathForDefinitionVersion } from '../../workflow/stages/kernel.js';
import { stagePathFor } from '../../workflow/stages/template.js';
import { workflowPlanFactsOf } from '../../workflow/design-record/workflow-facts.js';
import { validateDesignRecord } from '../../workflow/design-record/validate.js';
import { resolveCapsuleReferences } from './capsule-references.js';
import { RemitCapsuleV1Schema, type RemitCapsuleV1 } from './remit-capsule.js';
import { contentDigest } from './capsule-digest.js';
import { canonicalJson } from '../request-context.js';
import { compilerNamespace, compilerPolicy } from './compiler-policy.js';

/** The `kind` discriminator every prepared bundle carries. */
export const PREPARED_BUNDLE_KIND = 'prepared-capsule';

/** The document version. A change that an old reader can misread needs a new version. */
export const PREPARED_BUNDLE_VERSION = '1.0';

export const PreparedBundleV1Schema = z
  .object({
    bundleVersion: z.literal(PREPARED_BUNDLE_VERSION),
    kind: z.literal(PREPARED_BUNDLE_KIND),
    capsule: RemitCapsuleV1Schema,
    /** Validated against the published kernel on decode, not trusted as an opaque record. */
    definition: z.record(z.string(), z.unknown()),
    designRecord: z.object({ reference: z.string(), text: z.string() }).strict().optional(),
  })
  .strict();

export interface PreparedBundleV1 {
  readonly capsule: RemitCapsuleV1;
  readonly definition: WorkflowDefinitionV1;
  readonly sourceDefinition?: Record<string, unknown>;
  readonly designRecord?: { readonly reference: string; readonly text: string };
}

/**
 * New compiler custody requires the complete semantic contract and its approved source bytes.
 * A staged capsule also requires the stage list selected by the stored plan.
 * A compiler 10 capsule whose first stage is a document stage holds no task, so the approved tasks stay in the stored plan only.
 */
function requireCompilerCustody(bundle: PreparedBundleV1): void {
  const policy = compilerPolicy(bundle.capsule.provenance.compilerVersion);
  if (!policy.immutable) return;
  const verdict = resolveCapsuleReferences(bundle.capsule, { definition: bundle.definition });
  if (!verdict.ok) throw new Error(`Incomplete compiler-8 custody: ${JSON.stringify(verdict.violations)}`);
  if (bundle.designRecord === undefined) throw new Error('Compiler-8 custody requires the approved design record');
  const taskKind = policy.workflowStages ? bundle.capsule.graph.stages?.[0]?.kind : 'task-batch';
  const firstStep = bundle.capsule.graph.stages?.[0]?.stepId;
  if (firstStep !== undefined && bundle.capsule.graph.tasks.some((task) => task.stepId !== firstStep)) {
    throw new Error('Compiler-8 custody requires a located implementation stage');
  }
  const text = bundle.designRecord.text;
  if (Buffer.from(text, 'utf8').toString('utf8') !== text) throw new Error('Invalid UTF-8 source text');
  const read = readDesignRecord(Buffer.from(text, 'utf8'), bundle.designRecord.reference, {}, compilerNamespace(bundle.capsule.provenance.compilerVersion));
  if (read.kind !== 'typed' || !validateDesignRecord(read.snapshot).passed) throw new Error('Invalid compiler-8 approved plan');
  if (policy.stages) {
    const pinned = (bundle.capsule.graph.stages ?? []).map(stage => ({ kind: stage.kind, stepId: stage.stepId,
      ...(stage.kind === 'document' ? { fact: stage.fact } : {}) }));
    const name = typeof bundle.definition.name === 'string' ? bundle.definition.name : '';
    const prefix = compilerNamespace(bundle.capsule.provenance.compilerVersion) + '.';
    const workflowType = name.startsWith(prefix) ? name.slice(prefix.length) : name;
    const path = stagePathForDefinitionVersion(workflowType, bundle.capsule.identity.definitionVersion);
    // Retain compiler-9 decoding for existing capsules. Compiler 10 pins the selected stage kernel.
    if (policy.workflowStages && (path === undefined || contentDigest(bundle.definition) !== bundle.capsule.identity.definitionVersion)) {
      throw new Error('Staged custody requires a built-in stage kernel');
    }
    const planFacts = workflowPlanFactsOf(workflowType, read.snapshot.workflow);
    const track = planFacts.track ?? path?.key.track;
    const selected = stagePathFor(workflowType, { ...planFacts, ...(track == null ? {} : { track }) });
    if (path !== undefined && selected !== path) throw new Error('The pinned stage path disagrees with the approved plan');
    const located = (selected?.stages ?? []).map((stage) => ({
      kind: stage.kind,
      stepId: stage.stepId,
      ...(stage.fact === undefined ? {} : { fact: stage.fact }),
    }));
    if (canonicalJson(located) !== canonicalJson(pinned)) throw new Error('Staged custody requires the stage path selected by the stored plan');
  }
  if (policy.workflowStages && taskKind === 'document') return;
  if (canonicalJson(bundle.capsule.graph.tasks.map(task => task.taskId)) !== canonicalJson(read.snapshot.tasks.map(task => task.id))) {
    throw new Error('Compiler-8 graph must retain every approved task in order');
  }
  for (const [index, task] of bundle.capsule.graph.tasks.entries()) {
    const context = task.taskContext;
    const authored = read.snapshot.tasks[index];
    if (context === undefined || authored === undefined || context.source.digest !== read.snapshot.digest
        || context.source.reference !== bundle.designRecord.reference
        || canonicalJson(context.source.span) !== canonicalJson(authored.span)) {
      throw new Error('Compiler-8 context does not reference its stored design bytes');
    }
    const contextKeys: readonly (keyof typeof context & keyof typeof authored)[] =
      ['title', 'instructions', 'files', 'testFiles', 'acceptance', 'riskTier', 'boundaryTouching', 'testLayer', 'blockedBy'];
    for (const key of contextKeys) {
      if (canonicalJson(context[key]) !== canonicalJson(authored[key])) throw new Error(`Compiler-8 context differs from approved ${key}`);
    }
    const knowledge = authored.knowledgeSlice ?? { invariantIds: [], adrRefs: [], symbols: [], files: [] };
    if (canonicalJson(context.knowledgeSlice) !== canonicalJson(knowledge)) throw new Error('Compiler-8 context differs from approved knowledge');
  }
}

/** Encode through the schema first, so a document no reader recognises never reaches custody. */
export function encodePreparedBundle(bundle: PreparedBundleV1): Uint8Array {
  requireCompilerCustody(bundle);
  const validated = PreparedBundleV1Schema.parse({
    bundleVersion: PREPARED_BUNDLE_VERSION,
    kind: PREPARED_BUNDLE_KIND,
    capsule: bundle.capsule,
    definition: bundle.definition,
    ...(bundle.designRecord !== undefined ? { designRecord: bundle.designRecord } : {}),
  });
  return Buffer.from(`${canonicalJson(validated)}\n`, 'utf8');
}

/** Decode bytes recovered from custody. Throws on anything either contract refuses. */
export function decodePreparedBundle(bytes: Uint8Array): PreparedBundleV1 {
  const parsed = PreparedBundleV1Schema.parse(JSON.parse(Buffer.from(bytes).toString('utf8')));
  const compiler = parsed.capsule.provenance.compilerVersion;
  const namespace = compilerNamespace(compiler);
  let kernel = parsed.definition;
  if (namespace !== 'remit') {
    if (compiler === undefined || !hasImportedBundle(compiler, bytes)) throw new Error('Unregistered historic bundle');
    const step = z.object({ runtime: z.unknown().optional() }).passthrough();
    const steps = z.array(step).parse(kernel.steps).map(value =>
      value.runtime === namespace ? { ...value, runtime: 'remit' } : value);
    kernel = { ...kernel, steps };
  }
  const bundle = { capsule: parsed.capsule, definition: WorkflowDefinitionV1Schema.parse(kernel),
    ...(namespace === 'remit' ? {} : { sourceDefinition: parsed.definition }),
    ...(parsed.designRecord !== undefined ? { designRecord: parsed.designRecord } : {}),
  };
  if (compilerPolicy(bundle.capsule.provenance.compilerVersion).immutable
      && !Buffer.from(Buffer.from(bytes).toString('utf8'), 'utf8').equals(Buffer.from(bytes))) throw new Error('Invalid UTF-8 custody');
  requireCompilerCustody(bundle);
  return bundle;
}
