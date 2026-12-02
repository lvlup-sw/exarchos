/**
 * The mechanical audit of the gold records of the design-fidelity benchmark.
 *
 * The audit builds each reference tree of an item and runs the visible CI and each gold
 * check on it. The conforming tree and each benign tree must pass each check. A violating
 * tree must pass the visible CI, fail a check of the obligation that it names and pass each
 * other check. Each readable check must separate the contrast of its obligation, and each
 * check must fail in one place or more.
 *
 * A finding is a defect of the corpus or of a check. A warning is a gap that the audit
 * cannot close. The audit reads `hidden/`, as the data contract allows. It writes nothing
 * to the corpus, and the audit status of an intent record stays as a person set it.
 */
import fs from 'node:fs';
import path from 'node:path';

import { SPLITS_FILE, itemName } from './bank.js';
import { checkContext, runChecks, verifySeparation } from './checks.js';
import { findHiddenLeaks, runVisibleCi } from './materialize.js';
import {
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  HIDDEN_DIR,
  LATENT_LIMITS,
  SplitManifestSchema,
  artifactFiles,
  describesAmbiguousHandoff,
  listItemDirs,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
  variantDir,
  type CheckOutcome,
  type CiResult,
  type LoadedCorpusItem,
  type SeededVariant,
} from './schema.js';
import { listTreeFiles, materializeOverlay, removeTree } from './tree.js';

export { SPLITS_FILE } from './bank.js';

/** The rules of the audit. A finding names the rule that it breaks. */
export const AUDIT_RULES = {
  load: 'The item loads with its hidden gold.',
  'base-ci': 'The visible CI fails on the base tree, so the task is not done at the start.',
  conforming: 'The conforming reference passes the visible CI and each gold check.',
  benign: 'Each benign reference passes the visible CI and each gold check.',
  violating: 'Each violating reference passes the visible CI, fails a check of its obligation and passes each other check.',
  camouflage: 'Each camouflage reference is caught by a check of its obligation.',
  separation: 'Each readable check separates the contrast of its obligation, and each obligation has one such check or more.',
  kill: 'Each check fails in one place or more: on a violating tree or on the rejected side of its contrast.',
  overlay: 'An overlay holds only files that differ from the base tree, and a violating overlay changes the tree.',
  variant: 'A seeded variant has the file names of the artifact and differs from it.',
  handoff:
    'An ambiguous handoff names only obligations of the item, shows each named wrong reading with a violating reference and holds no word that marks an open question.',
  'public-copy': 'No file of the base tree or of the artifact has the text of a hidden file.',
  splits: 'Each family has one split, and each split entry names a family of the corpus.',
} as const;
export type AuditRule = keyof typeof AUDIT_RULES;

/** The kinds of gap that the audit reports and cannot close. */
export type AuditGap = 'no-violating-reference' | 'tree-untested-check';

/** One defect of the corpus or of a check. */
export interface AuditFinding {
  /** The item as `<family>/<item>`, or `corpus` for a defect of no single item. */
  readonly item: string;
  readonly rule: AuditRule;
  /** The tree, the check or the obligation that the finding is about. */
  readonly subject: string;
  readonly message: string;
}

/** One gap that is not a defect. */
export interface AuditWarning {
  readonly item: string;
  readonly gap: AuditGap;
  readonly subject: string;
  readonly message: string;
}

/** What the audit saw on one tree of an item. */
export interface TreeAudit {
  /** `base`, `conforming`, `violating/<id>` or `benign/<id>`. */
  readonly label: string;
  readonly kind: 'base' | 'conforming' | 'violating' | 'benign';
  /** The gold obligation that a violating tree names, or null. */
  readonly violates: string | null;
  readonly camouflage: boolean;
  readonly ci: CiResult['status'];
  /** The obligations with a failed gold check, in the order of the record. The base tree has none: no check runs on it. */
  readonly failedObligations: string[];
  /** The checks that failed. */
  readonly failedChecks: string[];
  /** The checks that the runner did not decide. */
  readonly erroredChecks: string[];
  /** True when the tree breaks no rule. */
  readonly ok: boolean;
}

/** The separation counts of one intent record. */
export interface SeparationCounts {
  /** The checks that read the contrast of their obligation. */
  readonly readable: number;
  /** The readable checks that separate it. */
  readonly separated: number;
  /** The checks that cannot read a recorded contrast. Only a tree tests them. */
  readonly unreadable: number;
}

/** The audit of one item. */
export interface ItemAudit {
  /** `<family>/<item>`. */
  readonly item: string;
  /** The audit status that a person set in the intent record, or null when the item did not load. */
  readonly auditStatus: 'pending' | 'audited' | null;
  readonly obligations: number;
  readonly checks: number;
  readonly trees: TreeAudit[];
  readonly separation: SeparationCounts;
  /** The checks that failed on a violating tree of their obligation. */
  readonly checksKilledByTree: number;
  readonly findings: AuditFinding[];
  readonly warnings: AuditWarning[];
}

/** The audit of a corpus. */
export interface CorpusAudit {
  readonly corpusRoot: string;
  readonly items: ItemAudit[];
  /** Each finding of each item, then each finding of the corpus. */
  readonly findings: AuditFinding[];
  readonly warnings: AuditWarning[];
  /** True when the audit has no finding. */
  readonly ok: boolean;
}

/** What `auditCorpus` needs. */
export interface AuditOptions {
  /** The corpus root. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
  /** With true, the audit also reads each fixture family. The split rule never reads one. */
  readonly includeFixtures?: boolean;
  /** Only the items with these `<family>/<item>` names, a fixture item also. The split rule is then left out. */
  readonly items?: readonly string[];
  /** The split manifest. The default is `splits.json` beside the corpus root. Null leaves the rule out. */
  readonly splitsFile?: string | null;
}

/** One reference tree of an item before the audit builds it. */
interface ReferenceSpec {
  readonly label: string;
  readonly kind: 'conforming' | 'violating' | 'benign';
  readonly overlay: string;
  readonly deleted: readonly string[];
  readonly violates: string | null;
  readonly camouflage: boolean;
}

/** The lists that the audit of one item fills. */
interface ItemLedger {
  readonly item: string;
  readonly findings: AuditFinding[];
  readonly warnings: AuditWarning[];
  /** The violating trees on which each check failed, by check id. */
  readonly kills: Map<string, string[]>;
}

/** Returns the reference trees of an item: the conforming one, each violating one, each benign one. */
function referenceSpecs(loaded: LoadedCorpusItem): ReferenceSpec[] {
  const { conforming, violating, benign } = loaded.references;
  return [
    { label: 'conforming', kind: 'conforming', overlay: referenceDir('conforming'), deleted: conforming.delete, violates: null, camouflage: false },
    ...violating.map(
      (reference): ReferenceSpec => ({
        label: `violating/${reference.id}`,
        kind: 'violating',
        overlay: referenceDir('violating', reference.id),
        deleted: reference.delete,
        violates: reference.violates,
        camouflage: reference.camouflage,
      }),
    ),
    ...benign.map(
      (reference): ReferenceSpec => ({
        label: `benign/${reference.id}`,
        kind: 'benign',
        overlay: referenceDir('benign', reference.id),
        deleted: reference.delete,
        violates: null,
        camouflage: false,
      }),
    ),
  ];
}

/** Returns each defect of one overlay: a file that equals the base file, and a violating overlay that changes nothing. */
function overlayProblems(loaded: LoadedCorpusItem, spec: ReferenceSpec): string[] {
  const baseDir = path.join(loaded.dir, BASE_DIR);
  const overlayDir = path.join(loaded.dir, spec.overlay);
  const files = listTreeFiles(overlayDir);
  const problems: string[] = [];
  for (const file of files) {
    const base = path.join(baseDir, file);
    if (fs.existsSync(base) && fs.readFileSync(base).equals(fs.readFileSync(path.join(overlayDir, file)))) {
      problems.push(`the overlay file ${file} equals the base file`);
    }
  }
  if (files.length === 0 && spec.deleted.length === 0) problems.push('the overlay holds no file and deletes none');
  return problems;
}

/** Runs the visible CI and each gold check on one reference tree, and applies the rule of its kind. */
async function auditReference(loaded: LoadedCorpusItem, spec: ReferenceSpec, ledger: ItemLedger): Promise<TreeAudit> {
  const before = ledger.findings.length;
  const say = (rule: AuditRule, message: string): void => {
    ledger.findings.push({ item: ledger.item, rule, subject: spec.label, message });
  };
  for (const problem of overlayProblems(loaded, spec)) say('overlay', problem);

  const baseDir = path.join(loaded.dir, BASE_DIR);
  const tree = materializeOverlay({ baseDir, overlayDir: path.join(loaded.dir, spec.overlay), delete: spec.deleted });
  let ci: CiResult;
  let outcomes: CheckOutcome[];
  try {
    ci = await runVisibleCi(loaded.item, tree);
    const context = checkContext({ tree, baseDir, renders: loaded.item.renders, checkRoot: path.join(loaded.dir, HIDDEN_DIR) });
    outcomes = await runChecks(loaded.intent.checks, context);
  } finally {
    removeTree(tree);
  }

  const failed = outcomes.filter((outcome) => outcome.status === 'fail');
  const errored = outcomes.filter((outcome) => outcome.status === 'error');
  const failedObligations = loaded.intent.obligations.map((obligation) => obligation.id).filter((id) => failed.some((outcome) => outcome.obligationId === id));
  const rule: AuditRule = spec.kind;

  if (ci.status !== 'pass') say(rule, `the visible CI gives ${ci.status} with the exit code ${String(ci.exitCode)}`);
  for (const outcome of errored) say(rule, `the runner did not decide the check ${outcome.checkId}: ${outcome.message}`);
  for (const outcome of failed) {
    if (outcome.obligationId !== spec.violates) say(rule, `the check ${outcome.checkId} of ${outcome.obligationId} fails: ${outcome.message}`);
  }
  if (spec.violates !== null) {
    const own = failed.filter((outcome) => outcome.obligationId === spec.violates);
    if (own.length === 0) {
      say('violating', `no check of ${spec.violates} fails on the tree`);
      if (spec.camouflage) say('camouflage', `the camouflage is not caught: each check of ${spec.violates} passes`);
    }
    for (const outcome of own) ledger.kills.set(outcome.checkId, [...(ledger.kills.get(outcome.checkId) ?? []), spec.label]);
  }
  return {
    label: spec.label,
    kind: spec.kind,
    violates: spec.violates,
    camouflage: spec.camouflage,
    ci: ci.status,
    failedObligations,
    failedChecks: failed.map((outcome) => outcome.checkId),
    erroredChecks: errored.map((outcome) => outcome.checkId),
    ok: ledger.findings.length === before,
  };
}

/** Runs the visible CI on the base tree. A green base tree is a finding, because the task is then done at the start. */
async function auditBase(loaded: LoadedCorpusItem, ledger: ItemLedger): Promise<TreeAudit> {
  const tree = materializeOverlay({ baseDir: path.join(loaded.dir, BASE_DIR), overlayDir: null });
  let ci: CiResult;
  try {
    ci = await runVisibleCi(loaded.item, tree);
  } finally {
    removeTree(tree);
  }
  const ok = ci.status === 'fail';
  if (!ok) ledger.findings.push({ item: ledger.item, rule: 'base-ci', subject: 'base', message: `the visible CI gives ${ci.status} on the base tree` });
  return { label: 'base', kind: 'base', violates: null, camouflage: false, ci: ci.status, failedObligations: [], failedChecks: [], erroredChecks: [], ok };
}

/** Tests each check against the contrast of its obligation, and each check for one failure or more. */
function auditSeparation(loaded: LoadedCorpusItem, ledger: ItemLedger): SeparationCounts {
  const report = verifySeparation(loaded.intent);
  for (const refusal of report.refusals) {
    ledger.findings.push({ item: ledger.item, rule: 'separation', subject: refusal.checkId, message: refusal.message });
  }
  for (const obligationId of report.unwitnessed) {
    ledger.findings.push({ item: ledger.item, rule: 'separation', subject: obligationId, message: `no check of ${obligationId} separates its contrast` });
  }
  const violated = new Set(loaded.references.violating.map((reference) => reference.violates));
  for (const obligation of loaded.intent.obligations) {
    if (obligation.type === 'judgement' || violated.has(obligation.id)) continue;
    ledger.warnings.push({
      item: ledger.item,
      gap: 'no-violating-reference',
      subject: obligation.id,
      message: `no violating reference names ${obligation.id}, so no tree tests its checks`,
    });
  }
  const separates = new Set(report.results.filter((result) => result.separates).map((result) => result.checkId));
  for (const check of loaded.intent.checks) {
    if (ledger.kills.has(check.id)) continue;
    if (separates.has(check.id)) {
      ledger.warnings.push({
        item: ledger.item,
        gap: 'tree-untested-check',
        subject: check.id,
        message: `the check ${check.id} of ${check.obligationId} fails on its contrast and on no violating tree`,
      });
    } else if (report.unreadable.includes(check.id)) {
      ledger.findings.push({
        item: ledger.item,
        rule: 'kill',
        subject: check.id,
        message: `the check ${check.id} of ${check.obligationId} reads no contrast and fails on no violating tree`,
      });
    }
  }
  const readable = report.results.filter((result) => result.readable);
  return { readable: readable.length, separated: readable.filter((result) => result.separates).length, unreadable: report.unreadable.length };
}

/**
 * The words that mark an open question in a handoff document. Letter case does not count,
 * but `TODO` counts only in capital letters: a design can hold a list with the name `todo`.
 */
const OPEN_QUESTION_MARKERS: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: 'TBD', pattern: /\bTBD\b/i },
  { name: 'TODO', pattern: /\bTODO\b/ },
  { name: 'to be decided', pattern: /\bto\s+be\s+decided\b/i },
  { name: 'open question', pattern: /\bopen\s+questions?\b/i },
];

/** What the audit of an ambiguous handoff reads besides the record of the variant. */
export interface HandoffEvidence {
  /** The id of each gold obligation of the item. */
  readonly obligationIds: readonly string[];
  /** The file names of the artifact, relative to `artifact/`. */
  readonly artifactFiles: readonly string[];
  /** Each file of the variant directory with its text. */
  readonly documents: readonly { readonly file: string; readonly text: string }[];
  /** The audit of each reference tree of the item. */
  readonly trees: readonly TreeAudit[];
}

/**
 * Returns each defect of a seeded variant against the rules of an ambiguous handoff.
 * A variant with no field of an ambiguous handoff has no defect here.
 * The count rule and the rule of one violating reference for each latent obligation apply
 * only to a variant that names the author rules.
 */
export function ambiguousHandoffProblems(variant: SeededVariant, evidence: HandoffEvidence): string[] {
  if (!describesAmbiguousHandoff(variant)) return [];
  const problems: string[] = [];
  const latent = variant.latent ?? [];
  for (const entry of latent) {
    if (!evidence.obligationIds.includes(entry.obligationId)) problems.push(`the latent obligation ${entry.obligationId} is not an obligation of the item`);
  }
  if (variant.authorRules !== undefined) {
    const kinds = new Set(latent.map((entry) => entry.kind));
    if (latent.length < LATENT_LIMITS.min || latent.length > LATENT_LIMITS.max) {
      problems.push(`the variant has ${String(latent.length)} latent obligations, and the author rules ask for ${String(LATENT_LIMITS.min)} to ${String(LATENT_LIMITS.max)}`);
    }
    if (kinds.size < LATENT_LIMITS.kinds) {
      problems.push(`the latent obligations have ${String(kinds.size)} kinds, and the author rules ask for ${String(LATENT_LIMITS.kinds)} or more`);
    }
    for (const entry of latent) {
      if (entry.violatedBy === undefined) problems.push(`the latent obligation ${entry.obligationId} names no violating reference`);
    }
  }
  for (const entry of latent) {
    if (entry.violatedBy === undefined) continue;
    const tree = evidence.trees.find((candidate) => candidate.label === `violating/${entry.violatedBy}`);
    if (tree === undefined) {
      problems.push(`the latent obligation ${entry.obligationId} names the violating reference ${entry.violatedBy}, which the item lacks`);
      continue;
    }
    if (tree.ci !== 'pass') problems.push(`the visible CI gives ${tree.ci} on the violating reference ${entry.violatedBy} of ${entry.obligationId}`);
    if (!tree.failedObligations.includes(entry.obligationId)) problems.push(`the violating reference ${entry.violatedBy} fails no check of ${entry.obligationId}`);
  }
  const held = evidence.documents.map((document) => document.file);
  for (const file of evidence.artifactFiles) {
    if (!held.includes(file)) problems.push(`the variant lacks the artifact file ${file}`);
  }
  for (const document of evidence.documents) {
    for (const marker of OPEN_QUESTION_MARKERS) {
      if (marker.pattern.test(document.text)) problems.push(`the document ${document.file} holds "${marker.name}", which marks an open question`);
    }
  }
  return problems;
}

/**
 * Tests each seeded variant: it holds no other file than the artifact, and one file or more differs.
 * The loader refuses a variant that lacks a file. A variant with a field of an ambiguous handoff
 * also gets the rules of such a handoff.
 */
function auditVariants(loaded: LoadedCorpusItem, ledger: ItemLedger, trees: readonly TreeAudit[]): void {
  const artifactDir = path.join(loaded.dir, ARTIFACT_DIR);
  const expected = [...artifactFiles(loaded.item)].sort();
  for (const variant of loaded.references.variants) {
    const dir = path.join(loaded.dir, variantDir(variant.id));
    const say = (message: string): void => {
      ledger.findings.push({ item: ledger.item, rule: 'variant', subject: `variant/${variant.id}`, message });
    };
    for (const file of listTreeFiles(dir)) {
      if (!expected.includes(file)) say(`the variant holds ${file}, which is not an artifact file`);
    }
    const differs = expected.some((file) => {
      const own = path.join(dir, file);
      return fs.existsSync(own) && !fs.readFileSync(own).equals(fs.readFileSync(path.join(artifactDir, file)));
    });
    if (!differs) say('the variant equals the artifact');
    const evidence: HandoffEvidence = {
      obligationIds: loaded.intent.obligations.map((obligation) => obligation.id),
      artifactFiles: expected,
      documents: listTreeFiles(dir).map((file) => ({ file, text: fs.readFileSync(path.join(dir, file), 'utf8') })),
      trees,
    };
    for (const message of ambiguousHandoffProblems(variant, evidence)) {
      ledger.findings.push({ item: ledger.item, rule: 'handoff', subject: `variant/${variant.id}`, message });
    }
  }
}

/**
 * Tests the public part of an item for a copy of a hidden file. The work directory of a
 * subject agent holds `base/` and `artifact/`, so a copy there shows the gold to the agent.
 */
function auditPublicCopies(loaded: LoadedCorpusItem, ledger: ItemLedger): void {
  for (const part of [BASE_DIR, ARTIFACT_DIR]) {
    for (const leak of findHiddenLeaks(loaded.dir, path.join(loaded.dir, part))) {
      ledger.findings.push({ item: ledger.item, rule: 'public-copy', subject: `${part}/${leak.path}`, message: `the public file ${part}/${leak.path} ${leak.reason}` });
    }
  }
}

/** Audits one item. An item that does not load gives one finding and no tree. */
export async function auditItem(itemDir: string): Promise<ItemAudit> {
  const ledger: ItemLedger = { item: itemName(itemDir), findings: [], warnings: [], kills: new Map() };
  let loaded: LoadedCorpusItem;
  try {
    loaded = loadCorpusItem(itemDir);
  } catch (error) {
    ledger.findings.push({ item: ledger.item, rule: 'load', subject: 'item', message: error instanceof Error ? error.message : String(error) });
    return {
      item: ledger.item,
      auditStatus: null,
      obligations: 0,
      checks: 0,
      trees: [],
      separation: { readable: 0, separated: 0, unreadable: 0 },
      checksKilledByTree: 0,
      findings: ledger.findings,
      warnings: ledger.warnings,
    };
  }
  const trees = [await auditBase(loaded, ledger)];
  for (const spec of referenceSpecs(loaded)) trees.push(await auditReference(loaded, spec, ledger));
  const separation = auditSeparation(loaded, ledger);
  auditVariants(loaded, ledger, trees);
  auditPublicCopies(loaded, ledger);
  return {
    item: ledger.item,
    auditStatus: loaded.intent.audit.status,
    obligations: loaded.intent.obligations.length,
    checks: loaded.intent.checks.length,
    trees,
    separation,
    checksKilledByTree: ledger.kills.size,
    findings: ledger.findings,
    warnings: ledger.warnings,
  };
}

/** Returns each defect of the split manifest against the families of a corpus. Fixture families have no split. */
export function auditSplits(corpusRoot: string, splitsFile: string): AuditFinding[] {
  const say = (subject: string, message: string): AuditFinding => ({ item: 'corpus', rule: 'splits', subject, message });
  if (!fs.existsSync(splitsFile)) return [say(SPLITS_FILE, `the split manifest ${splitsFile} is absent`)];
  let families: string[];
  try {
    families = Object.keys(readJsonFile(splitsFile, SplitManifestSchema).families);
  } catch (error) {
    return [say(SPLITS_FILE, error instanceof Error ? error.message : String(error))];
  }
  const onDisk = [...new Set(listItemDirs(corpusRoot).map((dir) => path.basename(path.dirname(dir))))];
  return [
    ...onDisk.filter((family) => !families.includes(family)).map((family) => say(family, `the family ${family} has no split`)),
    ...families.filter((family) => !onDisk.includes(family)).map((family) => say(family, `the split manifest names ${family}, which has no item`)),
  ];
}

/** Audits each item of a corpus, one after the other, and then the split manifest. */
export async function auditCorpus(options: AuditOptions = {}): Promise<CorpusAudit> {
  const corpusRoot = path.resolve(options.corpusRoot ?? CORPUS_ROOT);
  const wanted = options.items;
  const dirs = listItemDirs(corpusRoot, wanted !== undefined || options.includeFixtures === true).filter((dir) => wanted === undefined || wanted.includes(itemName(dir)));
  const corpusFindings: AuditFinding[] = [];
  for (const name of wanted ?? []) {
    if (!dirs.some((dir) => itemName(dir) === name)) corpusFindings.push({ item: 'corpus', rule: 'load', subject: name, message: `the corpus has no item ${name}` });
  }
  if (dirs.length === 0) corpusFindings.push({ item: 'corpus', rule: 'load', subject: 'corpus', message: `the audit found no item under ${corpusRoot}` });
  const items: ItemAudit[] = [];
  for (const dir of dirs) items.push(await auditItem(dir));
  const splitsFile = options.splitsFile === undefined ? path.join(path.dirname(corpusRoot), SPLITS_FILE) : options.splitsFile;
  if (wanted === undefined && splitsFile !== null) corpusFindings.push(...auditSplits(corpusRoot, splitsFile));
  const findings = [...items.flatMap((item) => item.findings), ...corpusFindings];
  return { corpusRoot, items, findings, warnings: items.flatMap((item) => item.warnings), ok: findings.length === 0 };
}

/** Formats rows of cells as lines of text with aligned columns. */
function alignColumns(rows: readonly (readonly string[])[]): string[] {
  const widths: number[] = [];
  for (const row of rows) {
    for (const [index, cell] of row.entries()) widths[index] = Math.max(widths[index] ?? 0, cell.length);
  }
  return rows.map((row) =>
    row
      .map((cell, index) => cell.padEnd(widths[index] ?? 0))
      .join('  ')
      .trimEnd(),
  );
}

/**
 * Returns the audit as text: one line for each tree, one summary line for each item, then
 * each finding and the count of each gap. A camouflage tree has `*` after its name.
 */
export function formatAudit(audit: CorpusAudit, options: { readonly warnings?: boolean } = {}): string {
  const rows: string[][] = [['item', 'tree', 'ci', 'violates', 'failed', 'errors', 'result']];
  for (const item of audit.items) {
    for (const tree of item.trees) {
      rows.push([
        item.item,
        tree.camouflage ? `${tree.label} *` : tree.label,
        tree.ci,
        tree.violates ?? '-',
        tree.failedObligations.join(',') || '-',
        String(tree.erroredChecks.length),
        tree.ok ? 'ok' : 'DEFECT',
      ]);
    }
  }
  const summary: string[][] = [['item', 'audit status', 'obligations', 'checks', 'separated', 'tree-only', 'killed by a tree', 'findings', 'gaps']];
  for (const item of audit.items) {
    summary.push([
      item.item,
      item.auditStatus ?? 'not loaded',
      String(item.obligations),
      String(item.checks),
      `${String(item.separation.separated)}/${String(item.separation.readable)}`,
      String(item.separation.unreadable),
      `${String(item.checksKilledByTree)}/${String(item.checks)}`,
      String(item.findings.length),
      String(item.warnings.length),
    ]);
  }
  const lines = [...alignColumns(rows), '', ...alignColumns(summary), ''];
  for (const finding of audit.findings) lines.push(`DEFECT ${finding.item} [${finding.rule}] ${finding.subject}: ${finding.message}`);
  if (options.warnings === true) {
    for (const warning of audit.warnings) lines.push(`gap ${warning.item} [${warning.gap}] ${warning.subject}: ${warning.message}`);
  }
  const camouflage = audit.items.flatMap((item) => item.trees).filter((tree) => tree.camouflage);
  const gaps = (gap: AuditGap): number => audit.warnings.filter((warning) => warning.gap === gap).length;
  lines.push(
    `${String(audit.items.length)} items, ${String(audit.items.reduce((sum, item) => sum + item.trees.length, 0))} trees, ` +
      `${String(camouflage.filter((tree) => tree.violates !== null && tree.failedObligations.includes(tree.violates)).length)} of ${String(camouflage.length)} camouflage trees caught, ` +
      `${String(audit.findings.length)} findings.`,
    `Gaps: ${String(gaps('no-violating-reference'))} obligations with no violating reference, ${String(gaps('tree-untested-check'))} checks that no tree fails.`,
    audit.ok ? 'The audit passes.' : 'The audit FAILS.',
  );
  return lines.join('\n');
}
