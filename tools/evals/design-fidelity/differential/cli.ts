/**
 * The command line of the replay of the diverge step on a bank.
 *
 * `diverge observe --bank <dir> --facts <dir>` writes the facts of each item. It skips an item
 * whose facts file exists. `diverge analyse --facts <dir> --out <file>` reads the facts and
 * writes the report with the decision of the record. No command starts a model.
 *
 * `spec-packet` builds the work directory of a spec extractor, with its anchor list and render list beside it.
 * `spec-compile` checks a proposed design spec against its handoff root and writes the compiled spec.
 * `spec-observe` and `spec-analyse` run the spec probes on the pools of one seeded variant and score them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import type { CliStreams } from '../run-arm.js';
import { analyseBank, observeBank, RECORD_SITES, type ViewAnalysis } from './bank-replay.js';
import { compileSpec } from './spec.js';
import { anchorListText, buildSpecPacket } from './spec-packet.js';
import { CORPUS_ROOT } from '../schema.js';
import { observeSpecBank, splitRates, type SpecItemFacts } from './spec-replay.js';
import { r2Cli, R2_COMMANDS } from './r2-cli.js';

/** The margins of the record: the count of sites, the median of the primary subject and the limit for one narrowing. */
export const RECORD_MARGINS = { sites: 3, median: 8, narrowLimit: 15, primary: 'sonnet' } as const;

/** The decision of the record on the analyses of the full and the narrowed view. */
export interface ReplayDecision {
  readonly read: 'full' | 'narrow' | 'none';
  readonly sites: 'pass' | 'fail';
  readonly load: 'pass' | 'fail';
  readonly result: 'pass' | 'fail';
  readonly reason: string;
}

/** Applies the margins of the record. The narrowed view is read only when the load fails on the full view and its median is at the limit or below. */
export function decide(full: ViewAnalysis, narrow: ViewAnalysis): ReplayDecision {
  const sitesOf = (view: ViewAnalysis): 'pass' | 'fail' => (view.sitesSplit >= RECORD_MARGINS.sites ? 'pass' : 'fail');
  const loadOf = (view: ViewAnalysis): 'pass' | 'fail' => ((view.medians[RECORD_MARGINS.primary] ?? Number.NaN) <= RECORD_MARGINS.median ? 'pass' : 'fail');
  const fullMedian = full.medians[RECORD_MARGINS.primary] ?? Number.NaN;
  if (loadOf(full) === 'pass') {
    const sites = sitesOf(full);
    return { read: 'full', sites, load: 'pass', result: sites, reason: `full view: ${full.sitesSplit} of 3 sites split, median ${fullMedian}` };
  }
  if (!(fullMedian <= RECORD_MARGINS.narrowLimit)) {
    return { read: 'none', sites: sitesOf(full), load: 'fail', result: 'fail', reason: `full view median ${fullMedian} is above ${RECORD_MARGINS.narrowLimit}, so no narrowing` };
  }
  const narrowMedian = narrow.medians[RECORD_MARGINS.primary] ?? Number.NaN;
  const sites = sitesOf(narrow);
  const load = loadOf(narrow);
  return {
    read: 'narrow',
    sites,
    load,
    result: sites === 'pass' && load === 'pass' ? 'pass' : 'fail',
    reason: `full view median ${fullMedian}, narrowed view: ${narrow.sitesSplit} of 3 sites split, median ${narrowMedian}`,
  };
}

/** Returns a short form of a value for the report. */
function short(value: string | null, limit = 160): string | null {
  if (value === null) return null;
  return value.length > limit ? `${value.slice(0, limit)}…` : value;
}

/** Returns the report of one view, with each pool and its questions in short form. */
function viewReport(analysis: ViewAnalysis): unknown {
  return {
    view: analysis.view,
    medians: analysis.medians,
    sitesSplit: analysis.sitesSplit,
    sites: analysis.sites,
    pools: analysis.pools.map((pool) => ({
      itemId: pool.itemId,
      subject: pool.subject,
      members: pool.members,
      liveFacts: pool.liveFacts,
      questionCount: pool.questions.length,
      questions: pool.questions.map((question) => ({
        target: question.target,
        partition: question.partition,
        d: Number(question.d.toFixed(3)),
        facts: question.facts.map((fact) => ({
          name: fact.key.name,
          base: short(fact.base),
          classes: fact.classes.map((entry) => ({ value: short(entry.value), members: entry.members })),
        })),
      })),
    })),
  };
}

/** Runs the replay command line. It returns the exit code: 0 for a clean run, 1 for a fail of the record and 2 for a wrong call. */
export async function divergeCli(argv: readonly string[], streams: CliStreams): Promise<number> {
  const [sub, ...rest] = argv;
  if (sub !== undefined && R2_COMMANDS.has(sub)) return r2Cli(sub, rest, streams);
  let flags: { bank?: string; facts?: string; out?: string; proposal?: string; root?: string; specs?: string; variant?: string; item?: string; dir?: string };
  try {
    flags = parseArgs({
      args: rest,
      options: {
        bank: { type: 'string' },
        facts: { type: 'string' },
        out: { type: 'string' },
        proposal: { type: 'string' },
        root: { type: 'string' },
        specs: { type: 'string' },
        variant: { type: 'string' },
        item: { type: 'string' },
        dir: { type: 'string' },
      },
    }).values;
  } catch (error) {
    streams.err(error instanceof Error ? error.message : String(error));
    return 2;
  }
  if (sub === 'spec-packet') {
    if (flags.item === undefined || flags.dir === undefined) {
      streams.err('diverge spec-packet needs --item <family/item> --dir <new dir> [--variant <id>]');
      return 2;
    }
    const packet = buildSpecPacket(path.join(CORPUS_ROOT, flags.item), flags.dir, flags.variant);
    const anchors = `${packet.dir}.anchors.txt`;
    const renders = `${packet.dir}.renders.json`;
    fs.writeFileSync(anchors, anchorListText(packet));
    fs.writeFileSync(renders, `${JSON.stringify(packet.renders, null, 1)}\n`);
    streams.out(JSON.stringify({ dir: packet.dir, anchors, renders, sources: packet.sources, anchorCount: packet.anchors.length }));
    return 0;
  }
  if (sub === 'spec-compile') {
    if (flags.proposal === undefined || flags.root === undefined || flags.out === undefined) {
      streams.err('diverge spec-compile needs --proposal <file> --root <handoff root> --out <file>');
      return 2;
    }
    const { spec, problems } = compileSpec(JSON.parse(fs.readFileSync(flags.proposal, 'utf8')), path.resolve(flags.root));
    if (spec === null) {
      streams.out(JSON.stringify({ status: 'refused', problems }, null, 1));
      return 1;
    }
    fs.writeFileSync(flags.out, `${JSON.stringify(spec, null, 1)}\n`);
    const statuses = spec.obligations.reduce<Record<string, number>>((counts, obligation) => ({ ...counts, [obligation.status]: (counts[obligation.status] ?? 0) + 1 }), {});
    streams.out(JSON.stringify({ status: 'compiled', digest: spec.digest, surface: spec.surface.length, obligations: spec.obligations.length, statuses, probes: spec.probes.length, anchors: spec.anchors.length }));
    return 0;
  }
  if (flags.facts === undefined) {
    streams.err('diverge needs --facts <dir>');
    return 2;
  }
  if (sub === 'spec-observe') {
    if (flags.bank === undefined || flags.specs === undefined) {
      streams.err('diverge spec-observe needs --bank <dir> --specs <dir> [--variant <id>]');
      return 2;
    }
    const files = await observeSpecBank({ bankRoot: flags.bank, specDir: flags.specs, variant: flags.variant ?? null, outDir: flags.facts, log: streams.err });
    streams.out(JSON.stringify({ items: files.length, facts: path.resolve(flags.facts) }));
    return 0;
  }
  if (sub === 'spec-analyse') {
    const items = fs
      .readdirSync(flags.facts)
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => JSON.parse(fs.readFileSync(path.join(flags.facts ?? '', name), 'utf8')) as SpecItemFacts);
    const readings = ['sonnet', 'opus'].flatMap((subject) => [3, 5].map((k) => splitRates(items, subject, k)));
    const summary = readings.map(({ pools: _pools, ...rest }) => rest);
    if (flags.out !== undefined) {
      const pools = readings.map((reading) => ({
        subject: reading.subject,
        k: reading.k,
        pools: reading.pools.map((pool) => ({
          itemId: pool.itemId,
          members: pool.members,
          latentSplit: pool.latentSplit,
          clearSplit: pool.clearSplit,
          questions: pool.questions.map((question) => ({ target: question.target, partition: question.partition, d: Number(question.d.toFixed(3)), facts: question.facts.map((fact) => fact.key.name), touched: question.touched })),
        })),
      }));
      fs.writeFileSync(flags.out, `${JSON.stringify({ summary, pools }, null, 1)}\n`);
    }
    streams.out(JSON.stringify(summary, null, 1));
    return 0;
  }
  if (sub === 'observe') {
    if (flags.bank === undefined) {
      streams.err('diverge observe needs --bank <dir>');
      return 2;
    }
    const files = await observeBank({ bankRoot: flags.bank, outDir: flags.facts, log: streams.err });
    streams.out(JSON.stringify({ items: files.length, facts: path.resolve(flags.facts) }));
    return 0;
  }
  if (sub === 'analyse') {
    const files = fs
      .readdirSync(flags.facts)
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => path.join(flags.facts ?? '', name));
    const full = analyseBank(files, 'full');
    const narrow = analyseBank(files, 'narrow');
    const gold = analyseBank(files, 'gold');
    const decision = decide(full, narrow);
    const report = {
      record: 'reports/differential-settlement/D0-record.md',
      margins: RECORD_MARGINS,
      sites: RECORD_SITES.map((site) => ({ id: site.id, itemId: site.itemId, subjects: site.subjects, deviating: site.deviating })),
      decision,
      goldAlone: { sitesSplit: gold.sitesSplit, medians: gold.medians },
      views: { full: viewReport(full), narrow: viewReport(narrow), gold: viewReport(gold) },
    };
    if (flags.out !== undefined) fs.writeFileSync(flags.out, `${JSON.stringify(report, null, 1)}\n`);
    streams.out(JSON.stringify({ decision, medians: { full: full.medians, narrow: narrow.medians, gold: gold.medians }, sitesSplit: { full: full.sitesSplit, narrow: narrow.sitesSplit, gold: gold.sitesSplit } }, null, 1));
    return decision.result === 'pass' ? 0 : 1;
  }
  streams.err('Usage: diverge observe|analyse|spec-compile|spec-observe|spec-analyse. See the file header.');
  return 2;
}
