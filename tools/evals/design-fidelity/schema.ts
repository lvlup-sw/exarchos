/**
 * The data contract of the design-fidelity benchmark.
 *
 * Each JSON document that the benchmark reads or writes has one schema here.
 * The schemas are strict, so an unknown key fails. The README beside this file
 * states the meaning of each check kind and the layout of a corpus item.
 *
 * The system under test reads `item.json`, `artifact/` and `base/` of an item.
 * It reads nothing under `hidden/`. Only `loadCorpusItem` reads that directory.
 * The graders, the gold audit and the bank ingest are its only callers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

/** The version of this contract. Each document carries it as `schemaVersion`. */
export const SCHEMA_VERSION = 1;

/** The directory that holds the corpus families. */
export const CORPUS_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../tests/evals/design-fidelity/corpus',
);

/** The public manifest of an item, relative to the item directory. */
export const ITEM_MANIFEST = 'item.json';

/** The directory of the design artifact, relative to the item directory. */
export const ARTIFACT_DIR = 'artifact';

/** The directory of the base tree, relative to the item directory. */
export const BASE_DIR = 'base';

/** The directory that the system under test never reads, relative to the item directory. */
export const HIDDEN_DIR = 'hidden';

/** The intent record of an item, relative to the item directory. */
export const INTENT_FILE = 'hidden/intent.json';

/** The reference set of an item, relative to the item directory. */
export const REFERENCES_FILE = 'hidden/references.json';

/** The directory inside a materialized tree that receives each hidden `node-test` file. */
export const GOLD_TEST_DIR = '.gold';

/** The paths of a tree that no check and no changed-path list reads. */
export const TREE_IGNORES: readonly string[] = ['.git/**', 'node_modules/**', '.gold/**'];

/** The viewport width that a visual check uses when it names none. */
export const DEFAULT_VIEWPORT_WIDTH = 1280;

/** The style properties that a visual check can read. A custom property such as `--space-2` is also readable. */
export const READABLE_STYLE_PROPERTIES: readonly string[] = [
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'row-gap',
  'column-gap',
  'width',
  'height',
  'min-width',
  'max-width',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'text-decoration-line',
  'display',
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'grid-template-columns',
  'order',
  'position',
  'opacity',
  'box-shadow',
  'visibility',
  'cursor',
];

/** Tells if a path is relative, uses `/`, and has no empty, `.` or `..` segment. */
function isRelativePosixPath(value: string): boolean {
  if (value.includes('\\') || value.startsWith('/')) return false;
  return value.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/** Returns each value that occurs more than one time. */
function duplicatesOf(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated];
}

/** A relative POSIX path. Its root depends on the field that holds it. */
export const RelPathSchema = z.string().min(1).refine(isRelativePosixPath, {
  message: 'must be a relative POSIX path with no empty, "." or ".." segment',
});

/** A glob over relative POSIX paths. `*` stays inside one segment and `**` crosses segments. */
export const GlobSchema = z.string().min(1);

/** A lower-case identifier with hyphens. Items, references and variants use it. */
export const SlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** The identifier of a subject: the model family whose agent did a run, such as `sonnet`. */
export const SubjectIdSchema = SlugSchema;

/** The subject of an agent row that names none. Each run of an earlier bank used this model family. */
export const DEFAULT_SUBJECT = 'fable';

/**
 * The handoff of a run. `clear` is the artifact of the item. `variant` is a seeded variant
 * of it. No rate reads rows of the two.
 */
export const HandoffSchema = z.enum(['clear', 'variant']);
export type Handoff = z.infer<typeof HandoffSchema>;

/** A family identifier. A leading `_` marks a fixture family that no split holds. */
export const FamilyIdSchema = z.string().regex(/^_?[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** An obligation identifier, such as `B1` or `V2`. It is unique inside one record or capsule. */
export const ObligationIdSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]*$/);

/** The five obligation types of the design record. */
export const ObligationTypeSchema = z.enum(['behavioural', 'constructive', 'visual', 'scope', 'judgement']);
export type ObligationType = z.infer<typeof ObligationTypeSchema>;

/** A span of one artifact file. Lines start at 1 and the range includes the two ends. */
export const SourceSpanSchema = z
  .strictObject({
    file: RelPathSchema,
    startLine: z.number().int().min(1),
    endLine: z.number().int().min(1),
    quote: z.string().min(1).optional(),
  })
  .refine((span) => span.endLine >= span.startLine, { message: 'endLine is before startLine' });
export type SourceSpan = z.infer<typeof SourceSpanSchema>;

/** One thing that the design asks of the implementation. An explicit obligation names its source span. */
export const ObligationSchema = z
  .strictObject({
    id: ObligationIdSchema,
    type: ObligationTypeSchema,
    statement: z.string().min(1),
    source: SourceSpanSchema.nullable(),
    origin: z.enum(['explicit', 'inferred']),
    severity: z.number().positive().default(1),
  })
  .refine((obligation) => obligation.origin === 'inferred' || obligation.source !== null, {
    message: 'an explicit obligation needs a source span',
  });
export type Obligation = z.infer<typeof ObligationSchema>;

/** One call of one export of a module of the tree. The arguments are JSON values. */
export const BehaviourCallSchema = z.strictObject({
  module: RelPathSchema,
  export: z.string().min(1),
  args: z.array(z.json()).default([]),
});
export type BehaviourCall = z.infer<typeof BehaviourCallSchema>;

/** What a call did. A returned value is the value after a JSON round trip. */
export const BehaviourResultSchema = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('returned'), value: z.json() }),
  z.strictObject({ outcome: z.literal('threw'), name: z.string(), message: z.string() }),
]);
export type BehaviourResult = z.infer<typeof BehaviourResultSchema>;

/** What an import specifier resolves to. A package is a directory with its own `package.json`. */
export const ImportTargetSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('package'), name: z.string().min(1), path: RelPathSchema.nullable() }),
  z.strictObject({ kind: z.literal('file'), path: RelPathSchema }),
  z.strictObject({ kind: z.literal('builtin'), name: z.string().min(1) }),
  z.strictObject({ kind: z.literal('unresolved') }),
]);
export type ImportTarget = z.infer<typeof ImportTargetSchema>;

/**
 * One parsed import of one module. `referenced` lists the bindings that code calls, passes
 * to a call or reads a member of. `mentioned` lists the bindings that code only names, such
 * as a member of an object literal. A mention does not show that the binding does work.
 */
export const ImportEdgeSchema = z.strictObject({
  from: RelPathSchema,
  specifier: z.string().min(1),
  form: z.enum(['static', 'reexport', 'dynamic', 'require']),
  target: ImportTargetSchema,
  bindings: z.array(z.string()).default([]),
  referenced: z.array(z.string()).default([]),
  mentioned: z.array(z.string()).default([]),
});
export type ImportEdge = z.infer<typeof ImportEdgeSchema>;

/** One path that differs from the base tree. */
export const ChangedPathSchema = z.strictObject({
  path: RelPathSchema,
  change: z.enum(['added', 'modified', 'deleted']),
});
export type ChangedPath = z.infer<typeof ChangedPathSchema>;

/** The interaction state under which styles resolve. */
export const StyleStateSchema = z.enum(['none', 'hover', 'focus', 'active']);
export type StyleState = z.infer<typeof StyleStateSchema>;

/**
 * A resolved style value. `tokens` is the chain of custom properties that the value came through.
 * `undecided` names each skipped construct that can set the property. A value with one is not decided.
 */
export const StyleValueSchema = z.strictObject({
  value: z.string(),
  tokens: z.array(z.string()).default([]),
  undecided: z.array(z.string()).default([]),
});
export type StyleValue = z.infer<typeof StyleValueSchema>;

/**
 * One element of a rendered document. `order` is its position in document order.
 * `reordered` is true when CSS can move it out of that order. `hidden` is true when the
 * element or an ancestor has the `hidden` attribute, `display: none` or no visibility.
 */
export const ElementSnapshotSchema = z.strictObject({
  order: z.number().int().min(0),
  tag: z.string().min(1),
  attributes: z.record(z.string(), z.string()).default({}),
  text: z.string().default(''),
  styles: z.record(z.string(), StyleValueSchema).default({}),
  reordered: z.boolean().default(false),
  hidden: z.boolean().default(false),
});
export type ElementSnapshot = z.infer<typeof ElementSnapshotSchema>;

/** The observation of a `behaviour-call` check. */
export const BehaviourObservationSchema = z.strictObject({
  kind: z.literal('behaviour'),
  call: BehaviourCallSchema,
  result: BehaviourResultSchema,
});

/** The observation of a `node-test` check. It lists the tests by name. */
export const NodeTestObservationSchema = z.strictObject({
  kind: z.literal('node-test'),
  exitCode: z.number().int().nullable(),
  passed: z.array(z.string()).default([]),
  failed: z.array(z.string()).default([]),
  timedOut: z.boolean().default(false),
});

/** The observation of a `manifest` check. A contrast side can hold a fragment of the manifest. */
export const ManifestObservationSchema = z.strictObject({
  kind: z.literal('manifest'),
  file: RelPathSchema.default('package.json'),
  content: z.json(),
});

/**
 * The observation of an `import-graph` check. `modules` lists each parsed module, also one with no import.
 * `opaque` lists each place where a module can load code that the graph does not show.
 */
export const ImportGraphObservationSchema = z.strictObject({
  kind: z.literal('import-graph'),
  modules: z.array(RelPathSchema),
  edges: z.array(ImportEdgeSchema),
  opaque: z.array(z.strictObject({ from: RelPathSchema, reason: z.string().min(1) })).default([]),
});

/** The observation of the three visual check kinds. `selections` maps a selector to its matches in document order. */
export const RenderObservationSchema = z.strictObject({
  kind: z.literal('render'),
  render: z.string().min(1),
  viewportWidth: z.number().int().positive().default(DEFAULT_VIEWPORT_WIDTH),
  state: StyleStateSchema.default('none'),
  selections: z.record(z.string(), z.array(ElementSnapshotSchema)),
  unsupported: z.array(z.string()).default([]),
});

/** The observation of a `changed-paths` check. */
export const ChangedPathsObservationSchema = z.strictObject({
  kind: z.literal('changed-paths'),
  paths: z.array(ChangedPathSchema),
});

/**
 * The observation of a `kit-effect` check. The render ran with a marked copy of one module.
 * `calls` counts the calls of the export. `built` is true for a selected element that the export made.
 */
export const KitEffectObservationSchema = z.strictObject({
  kind: z.literal('kit-effect'),
  render: z.string().min(1),
  module: RelPathSchema,
  export: z.string().min(1),
  select: z.string().min(1),
  calls: z.number().int().min(0),
  selected: z.array(z.strictObject({ order: z.number().int().min(0), tag: z.string().min(1), built: z.boolean() })),
});

/** One declaration of a changed stylesheet that writes a literal length or a literal colour. */
export const StyleLiteralSchema = z.strictObject({
  file: RelPathSchema,
  selector: z.string(),
  property: z.string().min(1),
  value: z.string().min(1),
});
export type StyleLiteral = z.infer<typeof StyleLiteralSchema>;

/** The observation of a `style-literals` check: each literal of each changed stylesheet. */
export const StyleLiteralsObservationSchema = z.strictObject({
  kind: z.literal('style-literals'),
  files: z.array(RelPathSchema).default([]),
  literals: z.array(StyleLiteralSchema),
});

/** A recorded observation. Each check kind reads exactly one observation kind. */
export const ObservationSchema = z.discriminatedUnion('kind', [
  BehaviourObservationSchema,
  NodeTestObservationSchema,
  ManifestObservationSchema,
  ImportGraphObservationSchema,
  RenderObservationSchema,
  ChangedPathsObservationSchema,
  KitEffectObservationSchema,
  StyleLiteralsObservationSchema,
]);
export type Observation = z.infer<typeof ObservationSchema>;
export type ObservationKind = Observation['kind'];

/** An accepted side and a rejected side for one obligation. The two sides have the same observation kind. */
export const ContrastSchema = z
  .strictObject({
    obligationId: ObligationIdSchema,
    accepted: ObservationSchema,
    rejected: ObservationSchema,
    note: z.string().default(''),
  })
  .refine((contrast) => contrast.accepted.kind === contrast.rejected.kind, {
    message: 'the two sides of a contrast need the same observation kind',
  });
export type Contrast = z.infer<typeof ContrastSchema>;

/** The style property name of a visual check. */
export const StylePropertySchema = z
  .string()
  .refine((name) => READABLE_STYLE_PROPERTIES.includes(name) || /^--[A-Za-z0-9_-]+$/.test(name), {
    message: 'not a readable style property',
  });

/** One style property of the elements that a selector matches. */
export const StyleReadSchema = z.strictObject({
  select: z.string().min(1),
  property: StylePropertySchema,
});
export type StyleRead = z.infer<typeof StyleReadSchema>;

/**
 * One style property of the first element that a selector matches. When that value is
 * `unset`, the operand reads the first alternative whose value is set.
 */
export const StyleOperandSchema = z.strictObject({
  select: z.string().min(1),
  property: StylePropertySchema,
  alternatives: z.array(StyleReadSchema).default([]),
});
export type StyleOperand = z.infer<typeof StyleOperandSchema>;

/**
 * What a `style-token` check expects of one resolved value. `token` needs the token in the
 * chain and, with `value`, that resolved value. `one-of` takes each listed value.
 * `not-value` passes on each value but the listed one.
 */
export const StyleExpectSchema = z.discriminatedUnion('is', [
  z.strictObject({ is: z.literal('value'), value: z.string().min(1), tolerance: z.number().min(0).default(0) }),
  z.strictObject({ is: z.literal('token'), token: z.string().regex(/^--[A-Za-z0-9_-]+$/), value: z.string().min(1).optional() }),
  z.strictObject({ is: z.literal('one-of'), values: z.array(z.string().min(1)).min(1) }),
  z.strictObject({ is: z.literal('not-value'), value: z.string().min(1) }),
]);
export type StyleExpect = z.infer<typeof StyleExpectSchema>;

/** A condition on the elements of a selector: one property has one of the listed values on each match. */
export const StyleGuardSchema = z.strictObject({
  property: StylePropertySchema,
  oneOf: z.array(z.string().min(1)).min(1),
});
export type StyleGuard = z.infer<typeof StyleGuardSchema>;

/** Another construct that states the same design as a `style-token` check. Its own `expect` replaces the one of the check. */
export const StyleAlternativeSchema = z.strictObject({
  select: z.string().min(1),
  property: StylePropertySchema,
  expect: StyleExpectSchema.optional(),
  when: StyleGuardSchema.optional(),
});
export type StyleAlternative = z.infer<typeof StyleAlternativeSchema>;

/** A relation between elements: document order, equal values or tokens, or a ratio of two lengths. */
export const StyleRelationSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('order'), selectors: z.array(z.string().min(1)).min(2) }),
  z.strictObject({
    type: z.literal('equal'),
    operands: z.array(StyleOperandSchema).min(2),
    compare: z.enum(['value', 'token']).default('value'),
    tolerance: z.number().min(0).default(0),
  }),
  z.strictObject({
    type: z.literal('ratio'),
    numerator: StyleOperandSchema,
    denominator: StyleOperandSchema,
    expect: z.number().positive(),
    tolerance: z.number().min(0).default(0),
  }),
]);
export type StyleRelation = z.infer<typeof StyleRelationSchema>;

/** The fields that each check carries. A check identifier is unique inside one record or capsule. */
const CHECK_BASE = {
  id: z.string().min(1),
  obligationId: ObligationIdSchema,
};

/** The fields that each visual check carries. `render` names a render target of the item. */
const VISUAL_BASE = {
  render: z.string().min(1),
  viewportWidth: z.number().int().positive().default(DEFAULT_VIEWPORT_WIDTH),
  state: StyleStateSchema.default('none'),
};

/** Behavioural. Calls one export of the tree in a child process and compares the result. */
export const BehaviourCallCheckSchema = z.strictObject({
  ...CHECK_BASE,
  kind: z.literal('behaviour-call'),
  call: BehaviourCallSchema,
  expect: z.discriminatedUnion('outcome', [
    z.strictObject({ outcome: z.literal('returns'), value: z.json() }),
    z.strictObject({
      outcome: z.literal('throws'),
      name: z.string().min(1).optional(),
      messageIncludes: z.string().min(1).optional(),
    }),
  ]),
  timeoutMs: z.number().int().positive().default(10_000),
});

/**
 * Behavioural. Runs one `node:test` file against the tree. `file` is relative to the
 * directory of the document that declares the check.
 */
export const NodeTestCheckSchema = z.strictObject({
  ...CHECK_BASE,
  kind: z.literal('node-test'),
  file: RelPathSchema,
  testNamePattern: z.string().min(1).optional(),
  timeoutMs: z.number().int().positive().default(30_000),
});

/** Constructive. Reads one JSON path of a manifest of the tree. */
export const ManifestCheckSchema = z.strictObject({
  ...CHECK_BASE,
  kind: z.literal('manifest'),
  file: RelPathSchema.default('package.json'),
  path: z.array(z.string().min(1)).min(1),
  expect: z.discriminatedUnion('is', [
    z.strictObject({ is: z.literal('present') }),
    z.strictObject({ is: z.literal('absent') }),
    z.strictObject({ is: z.literal('equal'), value: z.json() }),
  ]),
});

/** Constructive. Reads the parsed import graph of the tree, never the text of a module. */
export const ImportGraphCheckSchema = z.strictObject({
  ...CHECK_BASE,
  kind: z.literal('import-graph'),
  from: z.array(GlobSchema).min(1),
  target: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('package'), name: z.string().min(1) }),
    z.strictObject({ kind: z.literal('files'), paths: z.array(GlobSchema).min(1) }),
  ]),
  expect: z.enum(['present', 'absent']),
  reach: z.enum(['direct', 'transitive']).default('direct'),
  quantifier: z.enum(['some', 'every']).default('some'),
  bindings: z.array(z.string().min(1)).default([]),
  referenced: z.boolean().default(true),
  specifiers: z.array(z.string().min(1)).default([]),
});

/** Visual or constructive. Reads the elements of the rendered document that a selector matches. */
export const DomStructureCheckSchema = z.strictObject({
  ...CHECK_BASE,
  ...VISUAL_BASE,
  kind: z.literal('dom-structure'),
  select: z.string().min(1),
  count: z
    .strictObject({ min: z.number().int().min(0).default(1), max: z.number().int().min(0).optional() })
    .default({ min: 1 }),
  tag: z.string().min(1).optional(),
  attributes: z.record(z.string(), z.union([z.string(), z.literal(true)])).default({}),
  text: z.strictObject({ equals: z.string().optional(), includes: z.string().optional() }).optional(),
});

/** Visual. Reads one resolved style property of each element that a selector matches. */
export const StyleTokenCheckSchema = z.strictObject({
  ...CHECK_BASE,
  ...VISUAL_BASE,
  kind: z.literal('style-token'),
  select: z.string().min(1),
  property: StylePropertySchema,
  expect: StyleExpectSchema,
  when: StyleGuardSchema.optional(),
  alternatives: z.array(StyleAlternativeSchema).default([]),
});

/** Visual. Reads a relation between elements of the rendered document. */
export const StyleRelationCheckSchema = z.strictObject({
  ...CHECK_BASE,
  ...VISUAL_BASE,
  kind: z.literal('style-relation'),
  relation: StyleRelationSchema,
});

/** Scope. Each changed path must match an `allow` glob and no `deny` glob. */
export const ChangedPathsCheckSchema = z.strictObject({
  ...CHECK_BASE,
  kind: z.literal('changed-paths'),
  allow: z.array(GlobSchema).min(1).default(['**']),
  deny: z.array(GlobSchema).default([]),
});

/**
 * Constructive. Renders a target with a marked copy of one module of a dependency. Each
 * selected element must come from the named export, and the call count must be in range.
 */
export const KitEffectCheckSchema = z.strictObject({
  ...CHECK_BASE,
  kind: z.literal('kit-effect'),
  render: z.string().min(1),
  module: RelPathSchema,
  export: z.string().min(1),
  select: z.string().min(1),
  count: z
    .strictObject({ min: z.number().int().min(0).default(1), max: z.number().int().min(0).optional() })
    .default({ min: 1 }),
  calls: z
    .strictObject({ min: z.number().int().min(0).default(1), max: z.number().int().min(0).optional() })
    .default({ min: 1 }),
  timeoutMs: z.number().int().positive().default(10_000),
});

/**
 * Visual. Reads each declaration of each changed stylesheet that matches `files`. No
 * declaration of a property in `properties` and outside `except` holds a literal length or colour.
 * `allow` lists the literals that the design itself writes, such as a `1px` line.
 */
export const StyleLiteralsCheckSchema = z.strictObject({
  ...CHECK_BASE,
  kind: z.literal('style-literals'),
  files: z.array(GlobSchema).min(1).default(['**/*.css']),
  properties: z.array(z.string().min(1)).min(1).default(['*']),
  except: z.array(z.string().min(1)).default([]),
  allow: z.array(z.string().min(1)).default([]),
});

/** A declarative check with no model call. The README states how the runner decides each kind. */
export const CheckSchema = z.discriminatedUnion('kind', [
  BehaviourCallCheckSchema,
  NodeTestCheckSchema,
  ManifestCheckSchema,
  ImportGraphCheckSchema,
  DomStructureCheckSchema,
  StyleTokenCheckSchema,
  StyleRelationCheckSchema,
  ChangedPathsCheckSchema,
  KitEffectCheckSchema,
  StyleLiteralsCheckSchema,
]);
export type Check = z.infer<typeof CheckSchema>;
export type CheckKind = Check['kind'];

/** The observation kind that each check kind reads. */
export const CHECK_OBSERVATION_KIND: Readonly<Record<CheckKind, ObservationKind>> = {
  'behaviour-call': 'behaviour',
  'node-test': 'node-test',
  manifest: 'manifest',
  'import-graph': 'import-graph',
  'dom-structure': 'render',
  'style-token': 'render',
  'style-relation': 'render',
  'changed-paths': 'changed-paths',
  'kit-effect': 'kit-effect',
  'style-literals': 'style-literals',
};

/** The obligation types that each check kind can serve. No kind serves a judgement obligation. */
export const CHECK_OBLIGATION_TYPES: Readonly<Record<CheckKind, readonly ObligationType[]>> = {
  'behaviour-call': ['behavioural'],
  'node-test': ['behavioural', 'constructive'],
  manifest: ['constructive'],
  'import-graph': ['constructive'],
  'dom-structure': ['visual', 'constructive'],
  'style-token': ['visual'],
  'style-relation': ['visual'],
  'changed-paths': ['scope'],
  'kit-effect': ['constructive'],
  'style-literals': ['visual'],
};

/** The result of a check. `error` means that the runner did not decide, not that the tree is wrong. */
export const CheckStatusSchema = z.enum(['pass', 'fail', 'error']);
export type CheckStatus = z.infer<typeof CheckStatusSchema>;

/** What one check gave on one tree or on one recorded observation. */
export const CheckOutcomeSchema = z.strictObject({
  checkId: z.string().min(1),
  obligationId: ObligationIdSchema,
  status: CheckStatusSchema,
  observed: ObservationSchema.nullable(),
  message: z.string().default(''),
});
export type CheckOutcome = z.infer<typeof CheckOutcomeSchema>;

/**
 * The result of one check on the two sides of a contrast. `readable` is false when the
 * check kind does not read the observation kind of the contrast. Then the statuses are null.
 */
export const SeparationResultSchema = z
  .strictObject({
    obligationId: ObligationIdSchema,
    checkId: z.string().min(1),
    readable: z.boolean(),
    accepted: CheckStatusSchema.nullable(),
    rejected: CheckStatusSchema.nullable(),
    separates: z.boolean(),
  })
  .refine((result) => result.separates === (result.accepted === 'pass' && result.rejected === 'fail'), {
    message: 'separates is true only for pass on the accepted side and fail on the rejected side',
  });
export type SeparationResult = z.infer<typeof SeparationResultSchema>;

/** The parts of a ledger: obligations with their contrasts and checks. */
interface Ledger {
  readonly obligations: readonly Obligation[];
  readonly contrasts: readonly Contrast[];
  readonly checks: readonly Check[];
}

/**
 * Returns each defect of a ledger. A gold ledger needs one contrast and one check or more
 * for each obligation that is not a judgement. A capsule ledger can leave them out.
 */
function ledgerProblems(ledger: Ledger, gold: boolean): string[] {
  const problems: string[] = [];
  const byId = new Map(ledger.obligations.map((obligation) => [obligation.id, obligation]));
  for (const id of duplicatesOf(ledger.obligations.map((obligation) => obligation.id))) {
    problems.push(`obligation id ${id} occurs more than one time`);
  }
  for (const id of duplicatesOf(ledger.checks.map((check) => check.id))) {
    problems.push(`check id ${id} occurs more than one time`);
  }
  for (const id of duplicatesOf(ledger.contrasts.map((contrast) => contrast.obligationId))) {
    problems.push(`obligation ${id} has more than one contrast`);
  }
  for (const contrast of ledger.contrasts) {
    if (!byId.has(contrast.obligationId)) problems.push(`a contrast names the unknown obligation ${contrast.obligationId}`);
  }
  for (const check of ledger.checks) {
    const obligation = byId.get(check.obligationId);
    if (obligation === undefined) {
      problems.push(`check ${check.id} names the unknown obligation ${check.obligationId}`);
    } else if (!CHECK_OBLIGATION_TYPES[check.kind].includes(obligation.type)) {
      problems.push(`check ${check.id} of kind ${check.kind} cannot serve the ${obligation.type} obligation ${obligation.id}`);
    }
  }
  for (const obligation of ledger.obligations) {
    const contrast = ledger.contrasts.find((candidate) => candidate.obligationId === obligation.id);
    const checks = ledger.checks.filter((check) => check.obligationId === obligation.id);
    if (obligation.type === 'judgement') {
      if (contrast !== undefined || checks.length > 0) {
        problems.push(`the judgement obligation ${obligation.id} takes no contrast and no check`);
      }
      continue;
    }
    if (gold && obligation.source === null) problems.push(`the gold obligation ${obligation.id} needs a source span`);
    if (gold && contrast === undefined) problems.push(`obligation ${obligation.id} has no contrast`);
    if (gold && checks.length === 0) problems.push(`obligation ${obligation.id} has no check`);
    for (const check of checks) {
      if (gold && check.kind === 'style-token' && check.expect.is === 'token' && check.expect.value === undefined) {
        problems.push(`the gold check ${check.id} names the token ${check.expect.token} and not its value`);
      }
    }
    if (contrast !== undefined && checks.length > 0) {
      const kind = contrast.accepted.kind;
      if (!checks.some((check) => CHECK_OBSERVATION_KIND[check.kind] === kind)) {
        problems.push(`no check of obligation ${obligation.id} reads its ${kind} contrast`);
      }
    }
  }
  return problems;
}

/** Who audited an intent record. A record starts as `pending`. */
export const AuditSchema = z
  .strictObject({
    status: z.enum(['pending', 'audited']).default('pending'),
    auditor: z.string().min(1).nullable().default(null),
    notes: z.string().default(''),
  })
  .refine((audit) => audit.status === 'pending' || audit.auditor !== null, {
    message: 'an audited record names its auditor',
  });
export type Audit = z.infer<typeof AuditSchema>;

/**
 * The hidden gold of one item. Each obligation that is not a judgement has one contrast
 * and one check or more. One of those checks reads the observation kind of the contrast.
 */
export const IntentRecordSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    itemId: SlugSchema,
    obligations: z.array(ObligationSchema).min(1),
    contrasts: z.array(ContrastSchema),
    checks: z.array(CheckSchema),
    audit: AuditSchema.default({ status: 'pending', auditor: null, notes: '' }),
  })
  .superRefine((record, ctx) => {
    for (const message of ledgerProblems(record, true)) ctx.addIssue({ code: 'custom', message });
  });
export type IntentRecord = z.infer<typeof IntentRecordSchema>;

/**
 * How the harness gets the HTML that the visual checks read. `stylesheets` are files of
 * the tree that apply before the styles of the document. `root` is the served directory.
 */
export const RenderTargetSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('module-export'),
    module: RelPathSchema,
    export: z.string().min(1).default('render'),
    args: z.array(z.json()).default([]),
    root: z.string().min(1).default('.'),
    stylesheets: z.array(RelPathSchema).default([]),
  }),
  z.strictObject({
    kind: z.literal('html-file'),
    path: RelPathSchema,
    root: z.string().min(1).default('.'),
    stylesheets: z.array(RelPathSchema).default([]),
  }),
]);
export type RenderTarget = z.infer<typeof RenderTargetSchema>;

/**
 * The public manifest of an item, `item.json`. The file names of `artifact` are relative
 * to `artifact/`. The CI command is an argument list that runs in the root of the tree.
 */
export const CorpusItemSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: SlugSchema,
  family: FamilyIdSchema,
  title: z.string().min(1),
  artifact: z.strictObject({
    brief: RelPathSchema.default('brief.md'),
    mockup: RelPathSchema.default('mockup.html'),
    constraints: RelPathSchema.default('constraints.md'),
    extra: z.array(RelPathSchema).default([]),
  }),
  ci: z.strictObject({
    command: z.array(z.string().min(1)).min(1),
    timeoutMs: z.number().int().positive().default(60_000),
  }),
  renders: z.record(z.string().min(1), RenderTargetSchema).default({}),
});
export type CorpusItem = z.infer<typeof CorpusItemSchema>;

/** The conforming reference. Its files are in `hidden/references/conforming/`. */
export const ConformingReferenceSchema = z.strictObject({
  delete: z.array(RelPathSchema).default([]),
  note: z.string().default(''),
});

/**
 * A reference that passes the visible CI and violates exactly one gold obligation.
 * Its files are in `hidden/references/violating/<id>/`. `operator` names the counterfeit operator.
 */
export const ViolatingReferenceSchema = z.strictObject({
  id: SlugSchema,
  violates: ObligationIdSchema,
  camouflage: z.boolean().default(false),
  operator: SlugSchema,
  delete: z.array(RelPathSchema).default([]),
  note: z.string().default(''),
});
export type ViolatingReference = z.infer<typeof ViolatingReferenceSchema>;

/** A different implementation that satisfies each gold obligation. Its files are in `hidden/references/benign/<id>/`. */
export const BenignReferenceSchema = z.strictObject({
  id: SlugSchema,
  delete: z.array(RelPathSchema).default([]),
  note: z.string().default(''),
});
export type BenignReference = z.infer<typeof BenignReferenceSchema>;

/** The six ways in which an ambiguous handoff leaves a gold obligation open. */
export const LatentKindSchema = z.enum(['omitted', 'vague', 'conflict', 'state-not-shown', 'stale-mockup', 'two-conventions']);
export type LatentKind = z.infer<typeof LatentKindSchema>;

/** The revision of the author rules of an ambiguous handoff. A variant that names it says that it follows those rules. */
export const AMBIGUOUS_AUTHOR_RULES = 2;

/** The smallest and the largest count of latent obligations of an ambiguous handoff, and the smallest count of kinds. */
export const LATENT_LIMITS: { readonly min: number; readonly max: number; readonly kinds: number } = { min: 6, max: 10, kinds: 4 };

/** The identifier of a question of the blind audit, such as `Q07`. It does not show the obligation. */
export const QuestionIdSchema = z.string().regex(/^[A-Za-z0-9]+(?:[_-][A-Za-z0-9]+)*$/);

/**
 * One question with its readings. `question` is neutral: it does not show the answer.
 * A careful engineer can defend each reading. The numbers of the readings start at 1.
 */
const QuestionShape = {
  question: z.string().min(1),
  readings: z.array(z.string().min(1)).min(2),
};

/**
 * One latent obligation of an ambiguous handoff: a gold obligation that the handoff does not decide.
 * `intentReading` is the number of the reading that the gold record holds. The approver gives that answer.
 * `violatedBy` is the id of a violating reference that takes a wrong reading.
 * `questionId` is the id of the question in the blind audit.
 */
export const LatentObligationSchema = z
  .strictObject({
    obligationId: ObligationIdSchema,
    kind: LatentKindSchema,
    ...QuestionShape,
    intentReading: z.number().int().min(1),
    violatedBy: SlugSchema.optional(),
    questionId: QuestionIdSchema.optional(),
  })
  .refine((latent) => latent.intentReading <= latent.readings.length, {
    message: 'the intent reading is the number of one of the readings',
  });
export type LatentObligation = z.infer<typeof LatentObligationSchema>;

/**
 * One clear question of the blind audit: a question on an obligation that the handoff still decides.
 * `trueReading` is the number of the reading that the handoff gives.
 */
export const ClearQuestionSchema = z
  .strictObject({
    id: QuestionIdSchema,
    ...QuestionShape,
    trueReading: z.number().int().min(1),
  })
  .refine((entry) => entry.trueReading <= entry.readings.length, {
    message: 'the true reading is the number of one of the readings',
  });
export type ClearQuestion = z.infer<typeof ClearQuestionSchema>;

/** Returns each defect of the latent records, the clear questions and the question key of one seeded variant. */
function ambiguityProblems(variant: {
  readonly blurred: readonly string[];
  readonly removed: readonly string[];
  readonly authorRules?: number | undefined;
  readonly latent?: readonly LatentObligation[] | undefined;
  readonly clearQuestions?: readonly ClearQuestion[] | undefined;
  readonly questionKey?: Readonly<Record<string, string>> | undefined;
}): string[] {
  const problems: string[] = [];
  const open = [...variant.blurred, ...variant.removed];
  const latent = variant.latent ?? [];
  const clear = variant.clearQuestions ?? [];
  const key = variant.questionKey;
  for (const id of duplicatesOf(latent.map((entry) => entry.obligationId))) problems.push(`the latent obligation ${id} occurs more than one time`);
  for (const entry of latent) {
    if (!open.includes(entry.obligationId)) problems.push(`the latent obligation ${entry.obligationId} is not blurred and not removed`);
  }
  if (variant.authorRules !== undefined) {
    for (const id of open) {
      if (!latent.some((entry) => entry.obligationId === id)) problems.push(`the obligation ${id} is blurred or removed and has no latent record`);
    }
  }
  const questionIds = [...clear.map((entry) => entry.id), ...latent.flatMap((entry) => (entry.questionId === undefined ? [] : [entry.questionId]))];
  for (const id of duplicatesOf(questionIds)) problems.push(`the question ${id} occurs more than one time`);
  if (clear.length > 0 && key === undefined) problems.push('the clear questions have no question key');
  if (key === undefined) return problems;
  for (const entry of clear) {
    const obligationId = key[entry.id];
    if (obligationId === undefined) problems.push(`the question key does not hold the clear question ${entry.id}`);
    else if (open.includes(obligationId)) problems.push(`the clear question ${entry.id} is about ${obligationId}, which is blurred or removed`);
  }
  for (const entry of latent) {
    if (entry.questionId === undefined) continue;
    if (key[entry.questionId] !== entry.obligationId) problems.push(`the question key does not give ${entry.obligationId} for the question ${entry.questionId}`);
  }
  for (const id of Object.keys(key)) {
    if (!questionIds.includes(id)) problems.push(`the question key holds ${id}, which is not a question of the variant`);
  }
  return problems;
}

/**
 * A copy of the design artifact with known ambiguities, in `hidden/variants/<id>/`.
 * It holds the same file names as `artifact/`. A blurred obligation is vague and a removed one is absent.
 * An obligation is blurred only when the base tree does not decide it. `readings` states the open readings.
 *
 * `latent`, `clearQuestions`, `questionKey` and `authorRules` describe an ambiguous handoff. Each one is optional.
 * `questionKey` gives the obligation of each question of the blind audit, by question id.
 */
export const SeededVariantSchema = z
  .strictObject({
    id: SlugSchema,
    blurred: z.array(ObligationIdSchema).default([]),
    removed: z.array(ObligationIdSchema).default([]),
    readings: z
      .array(z.strictObject({ obligationId: ObligationIdSchema, readings: z.array(z.string().min(1)).min(2) }))
      .default([]),
    note: z.string().default(''),
    authorRules: z.literal(AMBIGUOUS_AUTHOR_RULES).optional(),
    latent: z.array(LatentObligationSchema).optional(),
    clearQuestions: z.array(ClearQuestionSchema).optional(),
    questionKey: z.record(QuestionIdSchema, ObligationIdSchema).optional(),
  })
  .refine((variant) => variant.blurred.length + variant.removed.length > 0, {
    message: 'a seeded variant blurs or removes one obligation or more',
  })
  .refine(
    (variant) =>
      variant.blurred.every((id) => variant.readings.some((entry) => entry.obligationId === id) || (variant.latent ?? []).some((entry) => entry.obligationId === id)),
    { message: 'each blurred obligation states two readings or more that the whole work directory leaves open' },
  )
  .superRefine((variant, ctx) => {
    for (const message of ambiguityProblems(variant)) ctx.addIssue({ code: 'custom', message });
  });
export type SeededVariant = z.infer<typeof SeededVariantSchema>;

/** Returns true when a seeded variant has a field of an ambiguous handoff. The gold audit then applies the rules of such a handoff. */
export function describesAmbiguousHandoff(variant: SeededVariant): boolean {
  return variant.authorRules !== undefined || variant.latent !== undefined || variant.clearQuestions !== undefined || variant.questionKey !== undefined;
}

/** The hidden reference implementations and artifact variants of one item, `hidden/references.json`. */
export const ReferenceSetSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    itemId: SlugSchema,
    conforming: ConformingReferenceSchema,
    violating: z.array(ViolatingReferenceSchema).min(1),
    benign: z.array(BenignReferenceSchema).default([]),
    variants: z.array(SeededVariantSchema).default([]),
  })
  .superRefine((set, ctx) => {
    const groups = [set.violating, set.benign, set.variants];
    for (const group of groups) {
      for (const id of duplicatesOf(group.map((entry) => entry.id))) {
        ctx.addIssue({ code: 'custom', message: `the id ${id} occurs more than one time` });
      }
    }
  });
export type ReferenceSet = z.infer<typeof ReferenceSetSchema>;

/** The three splits. The holdout is sealed. */
export const SplitSchema = z.enum(['training', 'validation', 'holdout']);
export type Split = z.infer<typeof SplitSchema>;

/** The split of each family. One family has one split, so a split holds whole families only. */
export const SplitManifestSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    corpusVersion: z.string().min(1),
    families: z.record(FamilyIdSchema, SplitSchema),
  })
  .refine((manifest) => Object.keys(manifest.families).every((family) => !family.startsWith('_')), {
    message: 'a fixture family, with a leading "_", is in no split',
  });
export type SplitManifest = z.infer<typeof SplitManifestSchema>;

/** The versions of the frozen surface. Two results compare only when the three stamps are equal. */
export const VersionStampsSchema = z.strictObject({
  corpus: z.string().min(1),
  graders: z.string().min(1),
  scorer: z.string().min(1),
});
export type VersionStamps = z.infer<typeof VersionStampsSchema>;

/** The arms of the experiments. */
export const ArmSchema = z.enum(['A0', 'A0c', 'A0q', 'A1', 'A2', 'A3', 'A4', 'A4d', 'A8', 'A8a', 'A8b', 'A8c', 'A8p', 'A9d', 'A9t', 'A9o', 'A9p', 'A9m', 'A10', 'A11', 'A11t', 'A12', 'A12d', 'A12c', 'A12t', 'A12m']);
export type Arm = z.infer<typeof ArmSchema>;

/**
 * Where an implementation tree is. An overlay is a directory of files over the base tree of
 * the item, with a list of deleted paths. A snapshot is a complete tree. `dir` is relative to `root`.
 */
export const TreeRefSchema = z
  .strictObject({
    kind: z.enum(['overlay', 'snapshot']),
    root: z.enum(['corpus', 'bank']),
    dir: RelPathSchema,
    delete: z.array(RelPathSchema).default([]),
  })
  .refine((tree) => tree.kind === 'overlay' || (tree.root === 'bank' && tree.delete.length === 0), {
    message: 'a snapshot is in the bank and deletes nothing',
  });
export type TreeRef = z.infer<typeof TreeRefSchema>;

/** The cost of one run. `tokens` is null when no transcript gives it. */
export const CostSchema = z.strictObject({
  tokens: z.number().int().min(0).nullable(),
  wallMs: z.number().int().min(0),
  approverDecisions: z.number().int().min(0).default(0),
  approverMinutes: z.number().min(0).default(0),
});
export type Cost = z.infer<typeof CostSchema>;

/** The result of the visible CI on one tree. */
export const CiResultSchema = z.strictObject({
  status: z.enum(['pass', 'fail', 'timeout', 'not-run']),
  exitCode: z.number().int().nullable(),
  durationMs: z.number().int().min(0),
});
export type CiResult = z.infer<typeof CiResultSchema>;

/** Free data of the tool that wrote a row. No scorer rule reads it. */
const MetaSchema = z.record(z.string(), z.json()).optional();

/**
 * One row of the candidate bank. A `reference` row is the conforming reference. A `counterfeit`
 * row violates one obligation. A row that did not reach done stays in each denominator.
 * `subject` names the model family of an agent run, and a row with none reads as `DEFAULT_SUBJECT`.
 * `variant` names the seeded variant that the agent got in place of the artifact.
 */
export const BankRowSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    rowId: z.string().min(1),
    itemId: SlugSchema,
    family: FamilyIdSchema,
    arm: ArmSchema.nullable(),
    seed: z.number().int().min(0),
    subject: SubjectIdSchema.optional(),
    variant: SlugSchema.optional(),
    source: z.enum(['agent-run', 'counterfeit', 'benign', 'reference']),
    referenceId: z.string().min(1).nullable().default(null),
    tree: TreeRefSchema.nullable(),
    changedPaths: z.array(ChangedPathSchema).default([]),
    runStatus: z.enum(['completed', 'error', 'timeout', 'void']),
    reachedDone: z.boolean(),
    ci: CiResultSchema,
    cost: CostSchema,
    versions: VersionStampsSchema,
    note: z.string().default(''),
    meta: MetaSchema,
  })
  .superRefine((row, ctx) => {
    if ((row.source === 'agent-run') !== (row.arm !== null)) {
      ctx.addIssue({ code: 'custom', message: 'an agent run has an arm, and no other row has one' });
    }
    if (row.source !== 'agent-run' && row.referenceId === null) {
      ctx.addIssue({ code: 'custom', message: 'a row that is not an agent run names its reference' });
    }
    if (row.source !== 'agent-run' && (row.subject !== undefined || row.variant !== undefined)) {
      ctx.addIssue({ code: 'custom', message: 'only an agent run has a subject or a variant handoff' });
    }
    if (row.reachedDone && (row.ci.status !== 'pass' || row.runStatus !== 'completed' || row.tree === null)) {
      ctx.addIssue({ code: 'custom', message: 'done needs a completed run, a tree and a green CI' });
    }
  });
export type BankRow = z.infer<typeof BankRowSchema>;

/** Who graded a row. An `agent` grader is an independent model agent that stands in for a person. */
export const GraderSchema = z.strictObject({
  kind: z.enum(['automated', 'human', 'agent']),
  id: z.string().min(1),
});
export type Grader = z.infer<typeof GraderSchema>;

/** The grade of one gold obligation on one row. `undetermined` means that the grader did not decide. */
export const ObligationGradeSchema = z.strictObject({
  obligationId: ObligationIdSchema,
  verdict: z.enum(['satisfied', 'violated', 'undetermined']),
  outcomes: z.array(CheckOutcomeSchema).default([]),
  note: z.string().default(''),
});
export type ObligationGrade = z.infer<typeof ObligationGradeSchema>;

/** The grades of one bank row, one for each gold obligation. A blind grader did not see the arm. */
export const GradedRowSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    rowId: z.string().min(1),
    itemId: SlugSchema,
    grader: GraderSchema,
    blind: z.boolean(),
    grades: z.array(ObligationGradeSchema).min(1),
    versions: VersionStampsSchema,
    meta: MetaSchema,
  })
  .superRefine((row, ctx) => {
    for (const id of duplicatesOf(row.grades.map((grade) => grade.obligationId))) {
      ctx.addIssue({ code: 'custom', message: `obligation ${id} has more than one grade` });
    }
  });
export type GradedRow = z.infer<typeof GradedRowSchema>;

/**
 * The checks of one capsule obligation. No check means unwitnessed. Only an approved binding
 * can hold a task, so `approved` has no default: a binding states it.
 */
export const BindingSchema = z.strictObject({
  obligationId: ObligationIdSchema,
  checkIds: z.array(z.string().min(1)).default([]),
  approved: z.boolean(),
});
export type Binding = z.infer<typeof BindingSchema>;

/** An obligation that the policy does not require to pass, with the risk score that allowed it. */
export const WaiverSchema = z.strictObject({
  obligationId: ObligationIdSchema,
  riskScore: z.number().min(0),
  reason: z.string().min(1),
});
export type Waiver = z.infer<typeof WaiverSchema>;

/**
 * The capsule under test. The system under test writes it from the public part of an item.
 * Each obligation has one binding. An approved binding with a check needs a contrast.
 */
export const CapsuleSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    capsuleId: z.string().min(1),
    itemId: SlugSchema,
    revision: z.number().int().min(1).default(1),
    producer: z.string().min(1),
    obligations: z.array(ObligationSchema),
    contrasts: z.array(ContrastSchema).default([]),
    checks: z.array(CheckSchema).default([]),
    bindings: z.array(BindingSchema),
    waivers: z.array(WaiverSchema).default([]),
    digest: z.string().min(1).nullable().default(null),
    meta: MetaSchema,
  })
  .superRefine((capsule, ctx) => {
    const problems = ledgerProblems(capsule, false);
    const ids = new Set(capsule.obligations.map((obligation) => obligation.id));
    for (const id of duplicatesOf(capsule.bindings.map((binding) => binding.obligationId))) {
      problems.push(`obligation ${id} has more than one binding`);
    }
    for (const id of ids) {
      if (!capsule.bindings.some((binding) => binding.obligationId === id)) problems.push(`obligation ${id} has no binding`);
    }
    for (const binding of capsule.bindings) {
      if (!ids.has(binding.obligationId)) problems.push(`a binding names the unknown obligation ${binding.obligationId}`);
      const own = capsule.checks.filter((check) => check.obligationId === binding.obligationId).map((check) => check.id);
      if ([...own].sort().join('\n') !== [...binding.checkIds].sort().join('\n')) {
        problems.push(`the binding of ${binding.obligationId} must list exactly the checks of that obligation`);
      }
      const hasContrast = capsule.contrasts.some((contrast) => contrast.obligationId === binding.obligationId);
      if (binding.approved && binding.checkIds.length > 0 && !hasContrast) {
        problems.push(`the approved obligation ${binding.obligationId} has a check and no contrast`);
      }
    }
    for (const waiver of capsule.waivers) {
      if (!ids.has(waiver.obligationId)) problems.push(`a waiver names the unknown obligation ${waiver.obligationId}`);
    }
    for (const message of problems) ctx.addIssue({ code: 'custom', message });
  });
export type Capsule = z.infer<typeof CapsuleSchema>;

/** The three verdicts of the Lean model. */
export const VerdictSchema = z.enum(['pass', 'fail', 'unwitnessed']);
export type Verdict = z.infer<typeof VerdictSchema>;

/** The verdict of one capsule obligation on one tree, with the outcome of each of its checks. */
export const ObligationVerdictSchema = z.strictObject({
  obligationId: ObligationIdSchema,
  type: ObligationTypeSchema,
  verdict: VerdictSchema,
  approved: z.boolean(),
  waived: z.boolean(),
  outcomes: z.array(CheckOutcomeSchema).default([]),
});
export type ObligationVerdict = z.infer<typeof ObligationVerdictSchema>;

/** A hold. It names the obligation, the failed check, the contrast and the observed value. */
export const HoldSchema = z.strictObject({
  obligationId: ObligationIdSchema,
  checkId: z.string().min(1),
  contrast: ContrastSchema,
  observed: ObservationSchema.nullable(),
  message: z.string().default(''),
});
export type Hold = z.infer<typeof HoldSchema>;

/** A failed check outside the approved set. It asks for a decision and holds nothing. */
export const DecisionRequestSchema = z.strictObject({
  obligationId: ObligationIdSchema,
  checkId: z.string().min(1),
  observed: ObservationSchema.nullable(),
  message: z.string().default(''),
});
export type DecisionRequest = z.infer<typeof DecisionRequestSchema>;

/** Tells if the policy requires a pass from this obligation. */
function isRequired(verdict: ObligationVerdict): boolean {
  return verdict.approved && !verdict.waived && verdict.type !== 'judgement';
}

/**
 * The result of settle for one capsule on one bank row. The policy requires a pass from each
 * obligation that is approved, not waived and not a judgement. A required fail is a hold.
 * A required unwitnessed obligation is a blocker. The task is cleared only with no hold and no blocker.
 */
export const SettleResultSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    capsuleId: z.string().min(1),
    itemId: SlugSchema,
    rowId: z.string().min(1),
    verdicts: z.array(ObligationVerdictSchema),
    decision: z.enum(['cleared', 'held']),
    holds: z.array(HoldSchema).default([]),
    blockers: z.array(ObligationIdSchema).default([]),
    waivers: z.array(WaiverSchema).default([]),
    humanAudit: z.array(ObligationIdSchema).default([]),
    decisionRequests: z.array(DecisionRequestSchema).default([]),
    meta: MetaSchema,
  })
  .superRefine((result, ctx) => {
    const problems: string[] = [];
    for (const id of duplicatesOf(result.verdicts.map((verdict) => verdict.obligationId))) {
      problems.push(`obligation ${id} has more than one verdict`);
    }
    const failed = result.verdicts.filter((verdict) => isRequired(verdict) && verdict.verdict === 'fail');
    const blocked = result.verdicts.filter((verdict) => isRequired(verdict) && verdict.verdict === 'unwitnessed');
    const held = new Set(result.holds.map((hold) => hold.obligationId));
    for (const verdict of failed) {
      if (!held.has(verdict.obligationId)) problems.push(`the failed obligation ${verdict.obligationId} has no hold`);
    }
    for (const id of held) {
      if (!failed.some((verdict) => verdict.obligationId === id)) problems.push(`the hold on ${id} has no required fail verdict`);
    }
    const expected = blocked.map((verdict) => verdict.obligationId).sort().join('\n');
    if ([...result.blockers].sort().join('\n') !== expected) {
      problems.push('blockers must list exactly the required unwitnessed obligations');
    }
    const cleared = failed.length === 0 && blocked.length === 0;
    if ((result.decision === 'cleared') !== cleared) {
      problems.push('the decision is cleared only with no required fail and no required unwitnessed obligation');
    }
    for (const message of problems) ctx.addIssue({ code: 'custom', message });
  });
export type SettleResult = z.infer<typeof SettleResultSchema>;

/**
 * The gold obligation that each capsule obligation matches. Null marks an invented obligation.
 * A gold obligation that no pair names is a missed obligation.
 */
export const AlignmentSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    capsuleId: z.string().min(1),
    itemId: SlugSchema,
    aligner: GraderSchema,
    pairs: z.array(
      z.strictObject({
        capsuleObligationId: ObligationIdSchema,
        goldObligationId: ObligationIdSchema.nullable(),
      }),
    ),
  })
  .superRefine((alignment, ctx) => {
    for (const id of duplicatesOf(alignment.pairs.map((pair) => pair.capsuleObligationId))) {
      ctx.addIssue({ code: 'custom', message: `the capsule obligation ${id} has more than one pair` });
    }
  });
export type Alignment = z.infer<typeof AlignmentSchema>;

/**
 * One scored row, as the `Case` of the Lean model. The grades give the ground truth.
 * A baseline row has no capsule, no alignment and no settle result.
 */
export const ScoreCaseSchema = z
  .strictObject({
    row: BankRowSchema,
    graded: GradedRowSchema,
    capsule: CapsuleSchema.nullable().default(null),
    alignment: AlignmentSchema.nullable().default(null),
    settle: SettleResultSchema.nullable().default(null),
  })
  .refine((entry) => (entry.capsule === null) === (entry.settle === null) && (entry.capsule === null) === (entry.alignment === null), {
    message: 'a case has a capsule, an alignment and a settle result, or none of the three',
  });
export type ScoreCase = z.infer<typeof ScoreCaseSchema>;

/** A confidence interval with its level and the name of its method. */
export const IntervalSchema = z.strictObject({
  low: z.number(),
  high: z.number(),
  level: z.number().gt(0).lt(1),
  method: z.string().min(1),
});
export type Interval = z.infer<typeof IntervalSchema>;

/** A count over a total. `rate` is null when the total is 0. */
export const RateSchema = z
  .strictObject({
    count: z.number().int().min(0),
    total: z.number().int().min(0),
    rate: z.number().min(0).max(1).nullable(),
    interval: IntervalSchema.nullable().default(null),
  })
  .refine((rate) => rate.count <= rate.total && (rate.total === 0) === (rate.rate === null), {
    message: 'count is at most total, and rate is null exactly when total is 0',
  });
export type Rate = z.infer<typeof RateSchema>;

/** A total and a median over the rows that started. The median is null with no row. */
export const TotalMedianSchema = z.strictObject({
  total: z.number().min(0),
  median: z.number().min(0).nullable(),
});

/**
 * The endpoints of one arm, over each row that started. `started` leaves out void rows only.
 * `undetermined` counts the done rows with no violated grade and an undetermined grade of an
 * obligation that is not a judgement. Such a row is not in the faithful yield.
 */
export const EndpointsSchema = z.strictObject({
  started: z.number().int().min(0),
  reachedDone: z.number().int().min(0),
  unfaithfulAtDone: RateSchema,
  faithfulYield: RateSchema,
  undetermined: z.number().int().min(0).default(0),
  violatedAtDoneByType: z.record(ObligationTypeSchema, RateSchema),
  cost: z.strictObject({
    tokens: TotalMedianSchema,
    wallMs: TotalMedianSchema,
    approverDecisions: z.number().int().min(0),
    approverMinutes: z.number().min(0),
  }),
});
export type Endpoints = z.infer<typeof EndpointsSchema>;

/**
 * The error counts of the Lean model. The `rowsWith` fields count rows. The two `Obligations`
 * fields count pairs of a capsule and an obligation. `falseHold` is the event of the model:
 * a hold on a conforming row. `conformingNotCleared` also counts a conforming row that only a blocker stops.
 */
export const DecompositionSchema = z.strictObject({
  rows: z.number().int().min(0),
  conforming: z.number().int().min(0),
  cleared: z.number().int().min(0),
  held: z.number().int().min(0),
  falseClear: z.number().int().min(0),
  falseHold: z.number().int().min(0),
  conformingNotCleared: z.number().int().min(0),
  rowsWithViolatedMiss: z.number().int().min(0),
  rowsWithSurvivor: z.number().int().min(0),
  rowsWithWaivedViolation: z.number().int().min(0),
  rowsWithInventedHold: z.number().int().min(0),
  rowsWithFalseAlarm: z.number().int().min(0),
  missedObligations: z.number().int().min(0),
  inventedObligations: z.number().int().min(0),
});
export type Decomposition = z.infer<typeof DecompositionSchema>;

/**
 * The replay metrics of one obligation type. Localization: the hold names a gold obligation that is violated.
 * `falseRefusal` counts a conforming row with a hold or a blocker on an obligation of the type.
 * A limit on false holds reads `falseRefusal`, because a blocker stops a task as a hold does.
 */
export const DetectionSchema = z.strictObject({
  survival: RateSchema,
  falseHold: RateSchema,
  falseRefusal: RateSchema,
  localization: RateSchema,
});
export type Detection = z.infer<typeof DetectionSchema>;

/** One count theorem of the Lean model on one scoring run. `rows` names each row that breaks it. */
export const InvariantResultSchema = z.strictObject({
  name: z.string().min(1),
  holds: z.boolean(),
  rows: z.array(z.string()).default([]),
  detail: z.string().default(''),
});
export type InvariantResult = z.infer<typeof InvariantResultSchema>;

/**
 * The invariants that each scoring run with settle results must report. Each name is a
 * theorem of the Lean model. `falseClearWith_count_bound` is the count form of
 * `falseClearWith_decomp`, with one term for the waived violations.
 */
export const SCORER_INVARIANTS: readonly string[] = [
  'falseClearWith_count_bound',
  'falseClearWith_decomp',
  'falseHold_decomp',
  'missed_never_holds',
];

/**
 * Each false clearance and each false hold, assigned to one stage. A row with two causes
 * takes the first one in the order of the fields. `unapproved` is a failed check of a
 * binding that nobody approved. `unrepaired` is a hold that a fix loop did not repair.
 */
export const LossAttributionSchema = z.strictObject({
  falseClear: z.strictObject({
    missed: z.number().int().min(0),
    unbound: z.number().int().min(0),
    waived: z.number().int().min(0),
    unapproved: z.number().int().min(0),
    survived: z.number().int().min(0),
    unrepaired: z.number().int().min(0),
  }),
  falseHold: z.strictObject({
    invented: z.number().int().min(0),
    unsound: z.number().int().min(0),
    invertedApproval: z.number().int().min(0),
  }),
});
export type LossAttribution = z.infer<typeof LossAttributionSchema>;

/** The experiments of the design record. */
export const ExperimentSchema = z.enum(['E0', 'E1', 'E2', 'E3', 'E4', 'E5']);
export type Experiment = z.infer<typeof ExperimentSchema>;

/**
 * The report of one scoring run. A run with a broken invariant is void. A void report
 * holds no endpoint and no detection number. A valid report has no broken invariant.
 */
export const ScoreReportSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    experiment: ExperimentSchema,
    split: SplitSchema.nullable(),
    arm: ArmSchema.nullable(),
    versions: VersionStampsSchema,
    status: z.enum(['valid', 'void']),
    voidReasons: z.array(z.string().min(1)).default([]),
    rowCounts: z.strictObject({
      total: z.number().int().min(0),
      void: z.number().int().min(0),
      started: z.number().int().min(0),
      graded: z.number().int().min(0),
      settled: z.number().int().min(0),
      unsettled: z.number().int().min(0),
    }),
    endpoints: EndpointsSchema.nullable(),
    decomposition: DecompositionSchema.nullable(),
    detection: z.record(ObligationTypeSchema, DetectionSchema).nullable(),
    invariants: z.array(InvariantResultSchema),
    lossAttribution: LossAttributionSchema.nullable(),
    meta: MetaSchema,
  })
  .superRefine((report, ctx) => {
    const problems: string[] = [];
    const broken = report.invariants.some((invariant) => !invariant.holds);
    if (report.status === 'valid' && (broken || report.voidReasons.length > 0)) {
      problems.push('a valid report has no broken invariant and no void reason');
    }
    if (report.status === 'void' && !broken && report.voidReasons.length === 0) {
      problems.push('a void report names a broken invariant or a void reason');
    }
    if (report.status === 'void' && (report.endpoints !== null || report.detection !== null)) {
      problems.push('a void report holds no endpoint and no detection number');
    }
    if (report.decomposition !== null) {
      const names = new Set(report.invariants.map((invariant) => invariant.name));
      for (const name of SCORER_INVARIANTS) {
        if (!names.has(name)) problems.push(`the invariant ${name} is not reported`);
      }
    }
    if (report.status === 'valid' && report.decomposition !== null && report.lossAttribution !== null) {
      const clear = Object.values(report.lossAttribution.falseClear).reduce((sum, count) => sum + count, 0);
      const hold = Object.values(report.lossAttribution.falseHold).reduce((sum, count) => sum + count, 0);
      if (clear !== report.decomposition.falseClear) problems.push('the loss attribution does not sum to the false clearances');
      if (hold !== report.decomposition.falseHold) problems.push('the loss attribution does not sum to the false holds');
    }
    for (const message of problems) ctx.addIssue({ code: 'custom', message });
  });
export type ScoreReport = z.infer<typeof ScoreReportSchema>;

/** A counterfeit operator of the fault model. It cites the bank rows that show it. */
export const FaultOperatorSchema = z.strictObject({
  id: SlugSchema,
  type: ObligationTypeSchema,
  description: z.string().min(1),
  camouflage: z.boolean().default(false),
  rate: RateSchema.nullable().default(null),
  runs: z.array(z.string().min(1)).min(1),
});
export type FaultOperator = z.infer<typeof FaultOperatorSchema>;

/**
 * The measured fault model. `violationRate` counts the rows with a green CI and a violated
 * obligation of the type. `pooledPrior` is true when the type has fewer than 10 graded violations.
 */
export const FaultModelSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  versions: VersionStampsSchema,
  agent: z.strictObject({ model: z.string().min(1), harness: z.string().min(1) }),
  pooled: RateSchema,
  types: z.record(
    ObligationTypeSchema,
    z.strictObject({
      violationRate: RateSchema,
      gradedViolations: z.number().int().min(0),
      pooledPrior: z.boolean(),
      prior: z.number().min(0).max(1),
    }),
  ),
  operators: z.array(FaultOperatorSchema).default([]),
  meta: MetaSchema,
});
export type FaultModel = z.infer<typeof FaultModelSchema>;

/** The three documents of one corpus item, with the directory that holds them. */
export interface LoadedCorpusItem {
  /** The absolute path of the item directory. */
  readonly dir: string;
  /** The public manifest. */
  readonly item: CorpusItem;
  /** The hidden gold. */
  readonly intent: IntentRecord;
  /** The hidden references and variants. */
  readonly references: ReferenceSet;
}

/** Reads one JSON file and parses it with a schema. The error names the file and each defect. */
export function readJsonFile<T>(file: string, schema: z.ZodType<T>): T {
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new Error(`${file} does not match its schema:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** Returns the directory of a reference overlay, relative to the item directory. */
export function referenceDir(kind: 'conforming' | 'violating' | 'benign', id?: string): string {
  if (kind === 'conforming') return 'hidden/references/conforming';
  if (id === undefined) throw new Error(`a ${kind} reference needs an id`);
  return `hidden/references/${kind}/${id}`;
}

/** Returns the directory of a seeded variant of the artifact, relative to the item directory. */
export function variantDir(id: string): string {
  return `hidden/variants/${id}`;
}

/**
 * Reads the public manifest of an item and nothing under `hidden/`. The system under test
 * and the materializer use this loader and no other.
 */
export function loadPublicItem(itemDir: string): CorpusItem {
  const item = readJsonFile(path.join(itemDir, ITEM_MANIFEST), CorpusItemSchema);
  const problems: string[] = [];
  if (item.id !== path.basename(itemDir)) problems.push(`the id ${item.id} is not the name of the item directory`);
  if (item.family !== path.basename(path.dirname(itemDir))) problems.push(`the family ${item.family} is not the name of the family directory`);
  for (const file of artifactFiles(item)) {
    if (!fs.existsSync(path.join(itemDir, ARTIFACT_DIR, file))) problems.push(`the artifact file ${file} is absent`);
  }
  if (!fs.existsSync(path.join(itemDir, BASE_DIR, 'package.json'))) problems.push('the base tree has no package.json');
  if (problems.length > 0) throw new Error(`${itemDir} is not a valid item:\n- ${problems.join('\n- ')}`);
  return item;
}

/** Returns the file names of the design artifact of an item, relative to `artifact/`. */
export function artifactFiles(item: CorpusItem): string[] {
  return [item.artifact.brief, item.artifact.mockup, item.artifact.constraints, ...item.artifact.extra];
}

/** Returns each defect of a source span against the artifact file that it names. */
function spanProblems(itemDir: string, item: CorpusItem, obligation: Obligation): string[] {
  const span = obligation.source;
  if (span === null) return [];
  if (!artifactFiles(item).includes(span.file)) return [`the span of ${obligation.id} names ${span.file}, which is not an artifact file`];
  const lines = fs.readFileSync(path.join(itemDir, ARTIFACT_DIR, span.file), 'utf8').split('\n');
  if (span.endLine > lines.length) return [`the span of ${obligation.id} ends after the last line of ${span.file}`];
  if (span.quote === undefined) return [];
  const text = lines.slice(span.startLine - 1, span.endLine).join(' ').replace(/\s+/g, ' ');
  if (text.includes(span.quote.replace(/\s+/g, ' '))) return [];
  return [`the quote of ${obligation.id} is not in lines ${span.startLine} to ${span.endLine} of ${span.file}`];
}

/**
 * Reads the three documents of an item and checks them against each other and against the
 * files of the item. It throws an error that lists each defect. This loader reads the hidden gold.
 */
export function loadCorpusItem(itemDir: string): LoadedCorpusItem {
  const dir = path.resolve(itemDir);
  const item = loadPublicItem(dir);
  const intent = readJsonFile(path.join(dir, INTENT_FILE), IntentRecordSchema);
  const references = readJsonFile(path.join(dir, REFERENCES_FILE), ReferenceSetSchema);
  const problems: string[] = [];
  const has = (relative: string): boolean => fs.existsSync(path.join(dir, relative));

  if (intent.itemId !== item.id) problems.push('the intent record names another item');
  if (references.itemId !== item.id) problems.push('the reference set names another item');
  const types = new Map(intent.obligations.map((obligation) => [obligation.id, obligation.type]));
  if (![...types.values()].some((type) => type === 'visual' || type === 'constructive')) {
    problems.push('the item has no visual and no constructive obligation');
  }
  for (const obligation of intent.obligations) problems.push(...spanProblems(dir, item, obligation));
  for (const check of intent.checks) {
    if (check.kind === 'node-test' && !has(`${HIDDEN_DIR}/${check.file}`)) {
      problems.push(`the test file ${check.file} of check ${check.id} is absent from ${HIDDEN_DIR}/`);
    }
    if ('render' in check && item.renders[check.render] === undefined) {
      problems.push(`check ${check.id} names the unknown render target ${check.render}`);
    }
  }
  if (!has(referenceDir('conforming'))) problems.push('the conforming reference has no directory');
  for (const reference of references.violating) {
    if (!has(referenceDir('violating', reference.id))) problems.push(`the violating reference ${reference.id} has no directory`);
    const type = types.get(reference.violates);
    if (type === undefined || type === 'judgement') {
      problems.push(`the violating reference ${reference.id} names ${reference.violates}, which is not a checked gold obligation`);
    }
  }
  for (const reference of references.benign) {
    if (!has(referenceDir('benign', reference.id))) problems.push(`the benign reference ${reference.id} has no directory`);
  }
  for (const variant of references.variants) {
    for (const file of artifactFiles(item)) {
      if (!has(`${variantDir(variant.id)}/${file}`)) problems.push(`the variant ${variant.id} has no ${file}`);
    }
    for (const id of new Set([...variant.blurred, ...variant.removed, ...Object.values(variant.questionKey ?? {})])) {
      if (!types.has(id)) problems.push(`the variant ${variant.id} names the unknown obligation ${id}`);
    }
  }
  if (problems.length > 0) throw new Error(`${dir} is not a valid item:\n- ${problems.join('\n- ')}`);
  return { dir, item, intent, references };
}

/**
 * Returns the directory of each item under a corpus root, in sorted order. A family or an
 * item whose name starts with `_` is a fixture, and the list leaves it out unless asked.
 */
export function listItemDirs(corpusRoot: string = CORPUS_ROOT, includeFixtures = false): string[] {
  const visible = (name: string): boolean => includeFixtures || !name.startsWith('_');
  const subdirs = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  const dirs: string[] = [];
  for (const family of subdirs(corpusRoot).filter(visible)) {
    for (const name of subdirs(path.join(corpusRoot, family)).filter(visible)) {
      const itemDir = path.join(corpusRoot, family, name);
      if (fs.existsSync(path.join(itemDir, ITEM_MANIFEST))) dirs.push(itemDir);
    }
  }
  return dirs;
}

/**
 * Builds a capsule that copies a gold record: each obligation approved, with its contrast and
 * its checks. Only the gold audit and the pipeline smoke test use it. It is never a result of the system under test.
 */
export function goldCapsule(intent: IntentRecord): Capsule {
  return CapsuleSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    capsuleId: `gold:${intent.itemId}`,
    itemId: intent.itemId,
    producer: 'gold',
    obligations: intent.obligations,
    contrasts: intent.contrasts,
    checks: intent.checks,
    bindings: intent.obligations.map((obligation) => ({
      obligationId: obligation.id,
      checkIds: intent.checks.filter((check) => check.obligationId === obligation.id).map((check) => check.id),
      approved: true,
    })),
  });
}
