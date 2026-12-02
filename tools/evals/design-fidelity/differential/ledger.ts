/**
 * The clause ledger of differential settlement: compile, evaluate and compare, as pure functions.
 *
 * A clause holds the accepted and the rejected values of one fact. An answer compiles into a clause,
 * and an answer that accepts and rejects one value is refused. A row is passed when the observed value
 * is accepted, failed when it is rejected, and unresolved in each other case. An absent fact is unresolved.
 */
import { digestOf } from './spec.js';

/** Where the values of a clause come from: a value that a tree showed, or a value that a reader predicted. */
export type ClauseSource = 'tree' | 'reader';

/** One clause: the accepted and the rejected values of one fact. */
export interface LedgerClause {
  readonly fact: string;
  readonly accept: readonly string[];
  readonly reject: readonly string[];
  /** The exemplar of each value: a run id, a reading text or an answer. */
  readonly exemplars: Readonly<Record<string, string>>;
  readonly source: ClauseSource;
  /** A label for the report, such as the question or the cell of the clause. */
  readonly label: string;
}

/** One answer of an operator for one fact. */
export interface FactAnswer {
  readonly fact: string;
  readonly accept: readonly string[];
  readonly reject: readonly string[];
  readonly exemplars?: Readonly<Record<string, string>>;
  readonly source: ClauseSource;
  readonly label: string;
}

/** A ledger: its clauses by fact and its digest. */
export interface Ledger {
  readonly clauses: readonly LedgerClause[];
  readonly digest: string;
}

/** The outcome of one row. */
export type RowOutcome = 'passed' | 'failed' | 'unresolved';

/** One row: the clause, the observed value and the outcome, with the exemplar that it cites. */
export interface LedgerRow {
  readonly fact: string;
  readonly label: string;
  readonly observed: string | null;
  readonly outcome: RowOutcome;
  readonly cites: string | null;
}

/**
 * Compiles answers into a ledger. Two answers for one fact merge. A value that one answer accepts and
 * another rejects is refused, so the function throws. The ledger is sorted by fact.
 */
export function compileLedger(answers: readonly FactAnswer[]): Ledger {
  const byFact = new Map<string, { accept: Set<string>; reject: Set<string>; exemplars: Record<string, string>; source: ClauseSource; label: string }>();
  for (const answer of answers) {
    const entry = byFact.get(answer.fact) ?? { accept: new Set<string>(), reject: new Set<string>(), exemplars: {}, source: answer.source, label: answer.label };
    for (const value of answer.accept) entry.accept.add(value);
    for (const value of answer.reject) entry.reject.add(value);
    Object.assign(entry.exemplars, answer.exemplars ?? {});
    if (answer.source === 'reader') entry.source = 'reader';
    byFact.set(answer.fact, entry);
  }
  const clauses: LedgerClause[] = [];
  for (const [fact, entry] of [...byFact.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const both = [...entry.accept].filter((value) => entry.reject.has(value));
    if (both.length > 0) throw new Error(`the answers of the fact ${fact} accept and reject ${JSON.stringify(both)}`);
    clauses.push({ fact, accept: [...entry.accept].sort(), reject: [...entry.reject].sort(), exemplars: entry.exemplars, source: entry.source, label: entry.label });
  }
  return { clauses, digest: digestOf(clauses.map(({ exemplars: _exemplars, ...rest }) => rest)) };
}

/** Tells if a clause is advisory: it has no rejected value, so it cannot fail. */
export function isAdvisory(clause: LedgerClause): boolean {
  return clause.reject.length === 0;
}

/** Evaluates a ledger on one fact table. It writes one row for each clause. */
export function evaluateLedger(table: ReadonlyMap<string, string>, ledger: Pick<Ledger, 'clauses'>): LedgerRow[] {
  return ledger.clauses.map((clause) => {
    const observed = table.get(clause.fact) ?? null;
    if (observed !== null && clause.accept.includes(observed)) return { fact: clause.fact, label: clause.label, observed, outcome: 'passed', cites: clause.exemplars[observed] ?? null };
    if (observed !== null && clause.reject.includes(observed)) return { fact: clause.fact, label: clause.label, observed, outcome: 'failed', cites: clause.exemplars[observed] ?? null };
    return { fact: clause.fact, label: clause.label, observed, outcome: 'unresolved', cites: null };
  });
}

/** The Kleene all of a list of rows: failed when one row fails, passed when each row passes, and unresolved in each other case. */
export function requirementOf(rows: readonly LedgerRow[]): RowOutcome {
  if (rows.some((row) => row.outcome === 'failed')) return 'failed';
  return rows.every((row) => row.outcome === 'passed') ? 'passed' : 'unresolved';
}

/** The relation of two ledgers by set inclusion of their accepted and rejected sets. */
export type LedgerOrder = 'equivalent' | 'stronger' | 'weaker' | 'incomparable';

/** Tells if each value of a set is in another set. */
function within(small: readonly string[], large: readonly string[]): boolean {
  return small.every((value) => large.includes(value));
}

/** Compares two ledgers. A ledger is stronger when each of its sets includes the set of the other ledger, and one set is larger. */
export function compareLedgers(left: Pick<Ledger, 'clauses'>, right: Pick<Ledger, 'clauses'>): LedgerOrder {
  const facts = [...new Set([...left.clauses, ...right.clauses].map((clause) => clause.fact))];
  let leftCovers = true;
  let rightCovers = true;
  for (const fact of facts) {
    const a = left.clauses.find((clause) => clause.fact === fact) ?? { accept: [], reject: [] };
    const b = right.clauses.find((clause) => clause.fact === fact) ?? { accept: [], reject: [] };
    if (!(within(b.accept, a.accept) && within(b.reject, a.reject))) leftCovers = false;
    if (!(within(a.accept, b.accept) && within(a.reject, b.reject))) rightCovers = false;
  }
  if (leftCovers && rightCovers) return 'equivalent';
  if (leftCovers) return 'stronger';
  if (rightCovers) return 'weaker';
  return 'incomparable';
}
