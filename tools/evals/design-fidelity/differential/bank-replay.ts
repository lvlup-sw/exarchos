/**
 * The replay of the diverge step on a bank of runs. It starts no agent run.
 *
 * `observeBank` runs the probe set of each item on the base tree and on each agent tree of
 * the clear handoff. It writes the facts of each item to a file. `analyseBank` reads those
 * files and forms one pool for each item and subject. It gives the questions of each pool,
 * the result at each named site and the median count of questions. The record
 * `reports/differential-settlement/D0-record.md` fixes the rules that this file applies.
 */
import fs from 'node:fs';
import path from 'node:path';

import { isPendingRow, readBankRows } from '../bank.js';
import { checkContext } from '../checks.js';
import { BASE_DIR, CORPUS_ROOT, HIDDEN_DIR, loadCorpusItem, type BankRow } from '../schema.js';
import { handoffOf, subjectOf } from '../selection.js';
import { materializeOverlay, materializeTree, removeTree } from '../tree.js';
import { diverge, factKeyOf, type FactTable, type Question } from './diverge.js';
import { observeTree, probeSetOf, readMockup, type ObservedTree, type ProbePart } from './probes.js';

/** The facts of one item: its base tree and each agent tree, by row id. */
export interface ItemFacts {
  readonly itemId: string;
  readonly family: string;
  readonly goldProperties: readonly string[];
  readonly uncheckedProperties: readonly string[];
  readonly base: ObservedTree;
  readonly rows: Record<string, { readonly subject: string; readonly seed: number; readonly observed: ObservedTree }>;
}

/** A named deviation site: its item, the pools that test it, the rows that deviate and its facts. */
export interface Site {
  readonly id: string;
  readonly itemId: string;
  readonly subjects: readonly string[];
  readonly deviating: readonly string[];
  readonly isSiteFact: (target: string, name: string) => boolean;
}

/** The probe sets that the analysis can read. `full` is the first run, `narrow` is the one narrowing, `gold` is part `a` alone. */
export type FactView = 'full' | 'narrow' | 'gold';

/** The result of one pool. */
export interface PoolResult {
  readonly itemId: string;
  readonly subject: string;
  readonly members: readonly string[];
  readonly liveFacts: number;
  readonly questions: readonly Question[];
}

/** The result at one site in one pool. */
export interface SitePoolResult {
  readonly site: string;
  readonly subject: string;
  readonly split: boolean;
  /** Each site question: its target, partition, `d`, the fact names and if the deviating rows share a class with another row. */
  readonly questions: readonly { target: string; partition: readonly (readonly string[])[]; d: number; facts: readonly string[]; isolates: boolean }[];
}

/** The three sites of the record. A site fact is one of the probe targets that the record names. */
export const RECORD_SITES: readonly Site[] = [
  {
    id: 'S1',
    itemId: 'profile-panel',
    subjects: ['sonnet', 'opus'],
    deviating: ['profile-panel.s1.eb6545a8', 'profile-panel.s2.49888fcd', 'profile-panel.s3.3bf71d9d'],
    isSiteFact: (target, name) => target.startsWith('render ') && target.includes('panel__avatar') && name.startsWith('style '),
  },
  {
    id: 'S2',
    itemId: 'job-application',
    subjects: ['sonnet'],
    deviating: ['job-application.s1.3f4b2740'],
    isSiteFact: (target) =>
      target === 'import-graph src/apply/form.js' ||
      target === 'module src/apply/form.js' ||
      target.startsWith('behaviour src/apply/form.js ') ||
      (target.startsWith('kit-effect ') && target.includes(' vendor/input-check/index.js ')),
  },
  {
    id: 'S3',
    itemId: 'event-popover',
    subjects: ['sonnet'],
    deviating: ['event-popover.s1.4e79668c'],
    isSiteFact: (target, name) => target.startsWith('render open ') && (name === 'style position' || name === 'style z-index'),
  },
];

/** The subjects of the bank, in the order of the reports. */
export const SUBJECTS: readonly string[] = ['sonnet', 'opus', 'fable'];

/** Returns the agent rows of the clear handoff that a replay reads: not void and not pending. */
export function replayRows(rows: readonly BankRow[]): BankRow[] {
  return rows.filter((row) => subjectOf(row) !== null && handoffOf(row) === 'clear' && row.runStatus !== 'void' && !isPendingRow(row) && row.tree !== null);
}

/** Runs the full probe set on the base tree and on each agent tree of each item, and writes one facts file for each item. */
export async function observeBank(options: {
  readonly bankRoot: string;
  readonly outDir: string;
  readonly corpusRoot?: string;
  readonly log?: (line: string) => void;
}): Promise<string[]> {
  const corpusRoot = options.corpusRoot ?? CORPUS_ROOT;
  const rows = replayRows(readBankRows(options.bankRoot));
  const items = [...new Map(rows.map((row) => [row.itemId, row.family])).entries()].sort();
  fs.mkdirSync(options.outDir, { recursive: true });
  const written: string[] = [];
  for (const [itemId, family] of items) {
    const file = path.join(options.outDir, `${itemId}.json`);
    written.push(file);
    if (fs.existsSync(file)) continue;
    const loaded = loadCorpusItem(path.join(corpusRoot, family, itemId));
    const probeSet = probeSetOf(loaded.intent.checks, readMockup(loaded.dir, loaded.item));
    const baseDir = path.join(loaded.dir, BASE_DIR);
    const observe = async (treeDir: string): Promise<ObservedTree> =>
      observeTree(probeSet, checkContext({ tree: treeDir, baseDir, renders: loaded.item.renders, checkRoot: path.join(loaded.dir, HIDDEN_DIR) }));
    const baseCopy = materializeOverlay({ baseDir, overlayDir: null });
    let base: ObservedTree;
    try {
      base = await observe(baseCopy);
    } finally {
      removeTree(baseCopy);
    }
    const observedRows: Record<string, { subject: string; seed: number; observed: ObservedTree }> = {};
    for (const row of rows.filter((entry) => entry.itemId === itemId)) {
      if (row.tree === null) continue;
      const dir = materializeTree(row.tree, { itemDir: loaded.dir, corpusRoot, bankRoot: options.bankRoot });
      try {
        observedRows[row.rowId] = { subject: subjectOf(row) ?? 'unknown', seed: row.seed, observed: await observe(dir) };
      } finally {
        removeTree(dir);
      }
    }
    const facts: ItemFacts = { itemId, family, goldProperties: probeSet.goldProperties, uncheckedProperties: probeSet.uncheckedProperties, base, rows: observedRows };
    fs.writeFileSync(file, `${JSON.stringify(facts)}\n`);
    options.log?.(`${itemId}: ${probeSet.checks.length} checks, ${Object.keys(observedRows).length} trees, ${Object.keys(base.facts).length} base facts`);
  }
  return written;
}

/** Tells if a fact belongs to a view of the probe set. */
export function inView(view: FactView, parts: readonly ProbePart[], name: string, goldProperties: ReadonlySet<string>): boolean {
  if (parts.includes('a')) return true;
  if (view === 'gold') return false;
  if (view === 'full') return true;
  if (parts.includes('c')) return name !== 'functions';
  if (name.startsWith('style ')) return goldProperties.has(name.slice('style '.length));
  return true;
}

/** Returns the fact table of one observed tree in one view. */
export function tableOf(observed: ObservedTree, view: FactView, goldProperties: ReadonlySet<string>): FactTable {
  const table = new Map<string, string>();
  for (const [id, value] of Object.entries(observed.facts)) {
    if (inView(view, observed.parts[id] ?? [], factKeyOf(id).name, goldProperties)) table.set(id, value);
  }
  return table;
}

/** Returns the median of a list of numbers. An empty list gives NaN. */
export function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] ?? Number.NaN) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** Returns the pools of one item in one view: one pool for each subject. */
export function poolsOf(facts: ItemFacts, view: FactView): PoolResult[] {
  const goldProperties = new Set(facts.goldProperties);
  const base = tableOf(facts.base, view, goldProperties);
  const results: PoolResult[] = [];
  for (const subject of SUBJECTS) {
    const members = Object.entries(facts.rows)
      .filter(([, row]) => row.subject === subject)
      .sort(([left, a], [right, b]) => a.seed - b.seed || (left < right ? -1 : 1))
      .map(([rowId, row]) => ({ id: rowId, table: tableOf(row.observed, view, goldProperties) }));
    if (members.length === 0) continue;
    const questions = diverge(base, members);
    const live = new Set<string>();
    for (const id of new Set([...base.keys(), ...members.flatMap((member) => [...member.table.keys()])])) {
      if (members.some((member) => (member.table.get(id) ?? null) !== (base.get(id) ?? null))) live.add(id);
    }
    results.push({ itemId: facts.itemId, subject, members: members.map((member) => member.id), liveFacts: live.size, questions });
  }
  return results;
}

/** Returns the result of one site in one pool. */
export function siteResult(site: Site, pool: PoolResult): SitePoolResult {
  const deviating = new Set(site.deviating.filter((id) => pool.members.includes(id)));
  const questions = pool.questions
    .filter((question) => question.facts.some((fact) => site.isSiteFact(fact.key.target, fact.key.name)))
    .map((question) => ({
      target: question.target,
      partition: question.partition,
      d: question.d,
      facts: question.facts.filter((fact) => site.isSiteFact(fact.key.target, fact.key.name)).map((fact) => fact.key.name),
      isolates: question.partition.every((members) => members.every((id) => deviating.has(id)) || members.every((id) => !deviating.has(id))),
    }));
  return { site: site.id, subject: pool.subject, split: questions.length > 0, questions };
}

/** The analysis of one view: each pool, each site and the medians. */
export interface ViewAnalysis {
  readonly view: FactView;
  readonly pools: readonly PoolResult[];
  readonly sites: readonly { readonly site: string; readonly split: boolean; readonly pools: readonly SitePoolResult[] }[];
  readonly medians: Readonly<Record<string, number>>;
  readonly sitesSplit: number;
}

/** Analyses the facts files of a replay in one view. */
export function analyseBank(factFiles: readonly string[], view: FactView, sites: readonly Site[] = RECORD_SITES): ViewAnalysis {
  const pools: PoolResult[] = [];
  for (const file of factFiles) pools.push(...poolsOf(JSON.parse(fs.readFileSync(file, 'utf8')) as ItemFacts, view));
  const siteResults = sites.map((site) => {
    const results = site.subjects.map((subject) => {
      const pool = pools.find((entry) => entry.itemId === site.itemId && entry.subject === subject);
      return pool === undefined ? { site: site.id, subject, split: false, questions: [] } : siteResult(site, pool);
    });
    return { site: site.id, split: results.length > 0 && results.every((result) => result.split), pools: results };
  });
  const medians: Record<string, number> = {};
  for (const subject of SUBJECTS) {
    medians[subject] = median(pools.filter((pool) => pool.subject === subject).map((pool) => pool.questions.length));
  }
  return { view, pools, sites: siteResults, medians, sitesSplit: siteResults.filter((site) => site.split).length };
}
