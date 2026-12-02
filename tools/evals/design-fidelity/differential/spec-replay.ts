/**
 * The replay of the diverge step with the probes of a design spec, and its scorer.
 *
 * `observeSpecBank` runs the spec probes of each item on the base tree and on each agent tree of
 * one seeded variant. It also records which elements each gold visual check matches. Only the
 * scorer reads that record. `scoreSpecPools` forms the pools, gives the questions and maps each
 * question to the gold obligations that it touches.
 *
 * The record `reports/differential-settlement/D1-D2-record.md` fixes the touch rule and the margins.
 */
import fs from 'node:fs';
import path from 'node:path';

import { readBankRows } from '../bank.js';
import { checkContext, runChecks } from '../checks.js';
import { matchesAny } from '../checks/glob.js';
import { BASE_DIR, CORPUS_ROOT, HIDDEN_DIR, loadCorpusItem, ReferenceSetSchema, readJsonFile, type BankRow, type Check } from '../schema.js';
import { subjectOf } from '../selection.js';
import { isPendingRow } from '../bank.js';
import { materializeOverlay, materializeTree, removeTree } from '../tree.js';
import { diverge, factKeyOf, type Question } from './diverge.js';
import { observeSpec, type SpecObservation } from './spec-probes.js';
import type { DesignSpec } from './spec.js';

/** What a gold check reads, as the scorer needs it. */
export interface GoldRead {
  readonly checkId: string;
  readonly obligationId: string;
  readonly kind: Check['kind'];
  /** The render, viewport and state of a visual check, as in a render target string. */
  readonly render: string | null;
  /** The properties that a style check reads. Empty for a structure check. */
  readonly properties: readonly string[];
  /** The modules that a constructive or behavioural check names. */
  readonly modules: readonly string[];
  /** The export that a behaviour call names. */
  readonly export: string | null;
}

/** The observation of one tree: the spec facts and the elements of each gold visual check, by check id. */
export interface ReplayTree {
  readonly spec: SpecObservation;
  readonly gold: Record<string, number[]>;
}

/** The facts of one item under a spec. */
export interface SpecItemFacts {
  readonly itemId: string;
  readonly family: string;
  readonly specDigest: string;
  readonly latent: readonly string[];
  readonly clear: readonly string[];
  readonly reads: readonly GoldRead[];
  readonly base: ReplayTree;
  readonly rows: Record<string, { readonly subject: string; readonly seed: number; readonly tree: ReplayTree }>;
}

/** Returns what each gold check reads. */
export function goldReadsOf(checks: readonly Check[]): GoldRead[] {
  return checks.map((check) => {
    const visual = check.kind === 'dom-structure' || check.kind === 'style-token' || check.kind === 'style-relation';
    const properties: string[] = [];
    if (check.kind === 'style-token') {
      for (const candidate of [check, ...check.alternatives]) properties.push(candidate.property);
    }
    if (check.kind === 'style-relation' && check.relation.type !== 'order') {
      const operands = check.relation.type === 'equal' ? check.relation.operands : [check.relation.numerator, check.relation.denominator];
      for (const operand of operands) properties.push(operand.property, ...operand.alternatives.map((alternative) => alternative.property));
    }
    const modules = check.kind === 'import-graph' ? [...check.from] : check.kind === 'behaviour-call' ? [check.call.module] : [];
    return {
      checkId: check.id,
      obligationId: check.obligationId,
      kind: check.kind,
      render: visual ? `render ${check.render} ${check.viewportWidth} ${check.state}` : null,
      properties: [...new Set(properties)],
      modules,
      export: check.kind === 'behaviour-call' ? check.call.export : null,
    };
  });
}

/** Returns the element orders that each gold visual check matches on one tree, by check id. */
async function goldElements(checks: readonly Check[], context: Parameters<typeof runChecks>[1]): Promise<Record<string, number[]>> {
  const visual = checks.filter((check) => check.kind === 'dom-structure' || check.kind === 'style-token' || check.kind === 'style-relation');
  const outcomes = await runChecks(visual, context);
  const elements: Record<string, number[]> = {};
  visual.forEach((check, index) => {
    const observed = outcomes[index]?.observed;
    if (observed?.kind !== 'render') return;
    elements[check.id] = [...new Set(Object.values(observed.selections).flatMap((matches) => matches.map((match) => match.order)))].sort((a, b) => a - b);
  });
  return elements;
}

/** Returns the agent rows of one seeded variant that the replay reads. A null variant reads the rows of the clear handoff. */
export function variantRows(rows: readonly BankRow[], variant: string | null): BankRow[] {
  return rows.filter((row) => subjectOf(row) !== null && (row.variant ?? null) === variant && row.runStatus !== 'void' && !isPendingRow(row) && row.tree !== null);
}

/** Runs the spec probes and the gold element record on the base tree and on each agent tree of one variant. */
export async function observeSpecBank(options: {
  readonly bankRoot: string;
  readonly specDir: string;
  readonly variant: string | null;
  readonly outDir: string;
  readonly corpusRoot?: string;
  readonly log?: (line: string) => void;
}): Promise<string[]> {
  const corpusRoot = options.corpusRoot ?? CORPUS_ROOT;
  const rows = variantRows(readBankRows(options.bankRoot), options.variant);
  const items = [...new Map(rows.map((row) => [row.itemId, row.family])).entries()].sort();
  fs.mkdirSync(options.outDir, { recursive: true });
  const written: string[] = [];
  for (const [itemId, family] of items) {
    const file = path.join(options.outDir, `${itemId}.json`);
    const specFile = path.join(options.specDir, `${itemId}.json`);
    if (!fs.existsSync(specFile)) {
      options.log?.(`${itemId}: no spec, skipped`);
      continue;
    }
    written.push(file);
    if (fs.existsSync(file)) continue;
    const spec = JSON.parse(fs.readFileSync(specFile, 'utf8')) as DesignSpec;
    const loaded = loadCorpusItem(path.join(corpusRoot, family, itemId));
    const references = readJsonFile(path.join(loaded.dir, HIDDEN_DIR, 'references.json'), ReferenceSetSchema);
    const variant = options.variant === null ? null : references.variants.find((entry) => entry.id === options.variant);
    if (variant === undefined) throw new Error(`the item ${itemId} has no variant ${String(options.variant)}`);
    const latent = variant === null ? [] : [...new Set([...variant.blurred, ...variant.removed])].sort();
    const clear = loaded.intent.obligations.filter((obligation) => obligation.type !== 'judgement' && !latent.includes(obligation.id)).map((obligation) => obligation.id);
    const baseDir = path.join(loaded.dir, BASE_DIR);
    const observe = async (treeDir: string): Promise<ReplayTree> => {
      const context = checkContext({ tree: treeDir, baseDir, renders: loaded.item.renders, checkRoot: path.join(loaded.dir, HIDDEN_DIR) });
      return { spec: await observeSpec(spec, context), gold: await goldElements(loaded.intent.checks, context) };
    };
    const baseCopy = materializeOverlay({ baseDir, overlayDir: null });
    let base: ReplayTree;
    try {
      base = await observe(baseCopy);
    } finally {
      removeTree(baseCopy);
    }
    const observed: SpecItemFacts['rows'] = {};
    for (const row of rows.filter((entry) => entry.itemId === itemId)) {
      if (row.tree === null) continue;
      const dir = materializeTree(row.tree, { itemDir: loaded.dir, corpusRoot, bankRoot: options.bankRoot });
      try {
        observed[row.rowId] = { subject: subjectOf(row) ?? 'unknown', seed: row.seed, tree: await observe(dir) };
      } finally {
        removeTree(dir);
      }
    }
    const facts: SpecItemFacts = { itemId, family, specDigest: spec.digest, latent, clear, reads: goldReadsOf(loaded.intent.checks), base, rows: observed };
    fs.writeFileSync(file, `${JSON.stringify(facts)}\n`);
    options.log?.(`${itemId}: ${spec.probes.length} probes, ${Object.keys(observed).length} trees, ${latent.length} latent, ${clear.length} clear`);
  }
  return written;
}

/** The names of the structure facts of a render target. */
const STRUCTURE_FACTS = new Set(['count', 'text', 'attributes', 'hidden', 'reordered']);

/**
 * Tells if one fact of a question touches one gold read, in the trees of a pool and the base tree.
 * A render fact touches a visual check when the two match one element in one tree. The render and
 * the state must be equal. The fact reads a property of the check, or a structure fact of a structure
 * check. A style fact also needs an equal viewport width.
 *
 * A module fact touches an import-graph
 * check that names the module. A behaviour fact touches a call of the same module and export. A
 * scope fact touches a changed-paths check.
 */
export function touches(target: string, name: string, read: GoldRead, trees: readonly ReplayTree[]): boolean {
  if (target.startsWith('render ')) {
    if (read.render === null) return false;
    const [, render, width, state] = target.split(' ');
    const [, goldRender, goldWidth, goldState] = read.render.split(' ');
    if (render !== goldRender || state !== goldState) return false;
    if (name.startsWith('style ')) {
      if (width !== goldWidth || !read.properties.includes(name.slice('style '.length))) return false;
    } else if (!(STRUCTURE_FACTS.has(name) && read.kind === 'dom-structure')) return false;
    return trees.some((tree) => {
      const own = tree.spec.elements[target] ?? [];
      const gold = tree.gold[read.checkId] ?? [];
      return own.some((order) => gold.includes(order));
    });
  }
  if (target.startsWith('module ') || target.startsWith('import-graph ')) {
    const module = target.slice(target.indexOf(' ') + 1);
    return read.kind === 'import-graph' && matchesAny(module, read.modules);
  }
  if (target.startsWith('behaviour ')) {
    const [, module, exported] = target.split(' ');
    return read.kind === 'behaviour-call' && read.modules.includes(module ?? '') && read.export === exported;
  }
  if (target.startsWith('scope ')) return read.kind === 'changed-paths';
  return false;
}

/** Returns the gold obligations that a question touches in a pool. */
export function obligationsTouched(question: Question, reads: readonly GoldRead[], trees: readonly ReplayTree[]): string[] {
  const touched = new Set<string>();
  for (const fact of question.facts) {
    for (const read of reads) if (touches(fact.key.target, fact.key.name, read, trees)) touched.add(read.obligationId);
  }
  return [...touched].sort();
}

/** The result of one pool. */
export interface SpecPoolResult {
  readonly itemId: string;
  readonly subject: string;
  readonly members: readonly string[];
  readonly questions: readonly (Question & { readonly touched: readonly string[] })[];
  readonly latentSplit: readonly string[];
  readonly clearSplit: readonly string[];
}

/** Forms the pool of a list of rows and gives its questions and the obligations that they touch. */
export function poolResult(facts: SpecItemFacts, subject: string, rowIds: readonly string[]): SpecPoolResult {
  const toTable = (tree: ReplayTree): Map<string, string> => new Map(Object.entries(tree.spec.facts));
  const members = rowIds.map((id) => {
    const row = facts.rows[id];
    if (row === undefined) throw new Error(`the row ${id} is not in the facts of ${facts.itemId}`);
    return { id, table: toTable(row.tree), tree: row.tree };
  });
  const trees = [facts.base, ...members.map((member) => member.tree)];
  const questions = diverge(toTable(facts.base), members).map((question) => ({ ...question, touched: obligationsTouched(question, facts.reads, trees) }));
  const touched = new Set(questions.flatMap((question) => question.touched));
  return {
    itemId: facts.itemId,
    subject,
    members: [...rowIds],
    questions,
    latentSplit: facts.latent.filter((id) => touched.has(id)),
    clearSplit: facts.clear.filter((id) => touched.has(id)),
  };
}

/** Returns each subset of a list with a given size, in the order of the list. */
export function subsets<T>(items: readonly T[], size: number): T[][] {
  if (size === 0) return [[]];
  if (items.length < size) return [];
  const [first, ...rest] = items;
  if (first === undefined) return [];
  return [...subsets(rest, size - 1).map((subset) => [first, ...subset]), ...subsets(rest, size)];
}

/** The rates of one subject at one pool size: latent obligations that split and clear obligations that split. */
export interface SplitRates {
  readonly subject: string;
  readonly k: number;
  readonly latent: { readonly split: number; readonly total: number; readonly rate: number };
  readonly clear: { readonly split: number; readonly total: number; readonly rate: number };
  readonly medianQuestions: number;
}

/**
 * Gives the split rates of one subject at pool size `k`. Each subset of size `k` of the seeds of
 * an item is a pool. Each obligation counts with the share of the subsets in which it splits.
 */
export function splitRates(items: readonly SpecItemFacts[], subject: string, k: number): SplitRates & { readonly pools: SpecPoolResult[] } {
  let latentSplit = 0;
  let latentTotal = 0;
  let clearSplit = 0;
  let clearTotal = 0;
  const counts: number[] = [];
  const pools: SpecPoolResult[] = [];
  for (const facts of items) {
    const rowIds = Object.entries(facts.rows)
      .filter(([, row]) => row.subject === subject)
      .sort(([left, a], [right, b]) => a.seed - b.seed || (left < right ? -1 : 1))
      .map(([id]) => id);
    const chosen = subsets(rowIds, k);
    if (chosen.length === 0) continue;
    const results = chosen.map((ids) => poolResult(facts, subject, ids));
    pools.push(...results);
    latentTotal += facts.latent.length;
    clearTotal += facts.clear.length;
    latentSplit += facts.latent.reduce((sum, id) => sum + results.filter((result) => result.latentSplit.includes(id)).length / results.length, 0);
    clearSplit += facts.clear.reduce((sum, id) => sum + results.filter((result) => result.clearSplit.includes(id)).length / results.length, 0);
    counts.push(results.reduce((sum, result) => sum + result.questions.length, 0) / results.length);
  }
  const sorted = [...counts].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const medianQuestions = sorted.length === 0 ? Number.NaN : sorted.length % 2 === 1 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  return {
    subject,
    k,
    latent: { split: latentSplit, total: latentTotal, rate: latentTotal === 0 ? Number.NaN : latentSplit / latentTotal },
    clear: { split: clearSplit, total: clearTotal, rate: clearTotal === 0 ? Number.NaN : clearSplit / clearTotal },
    medianQuestions,
    pools,
  };
}

/** Returns the fact name of a fact id, for a report. */
export function factNameOf(id: string): string {
  return factKeyOf(id).name;
}
