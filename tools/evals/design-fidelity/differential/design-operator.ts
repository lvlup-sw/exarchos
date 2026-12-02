/**
 * The scripted operator of the arm that asks from the cells, before the build and after it.
 *
 * Two blind matchers map each ranked question to audit questions, and each reading of the cell to a reading
 * of the audit question. Before the build, a question that both map to one latent audit question gets an
 * answer. The cell reading that both map to the intent reading is accepted, and each other reading is rejected.
 * After the build, the operator confirms a default that equals the accepted value and corrects each other one.
 */
import { compileLedger, evaluateLedger, type FactAnswer, type Ledger, type LedgerRow } from './ledger.js';
import { exampleFact, normalValue } from './cell-probes.js';
import type { RankedQuestion } from './cells.js';
import type { AuditKey } from './operator.js';

/** What one matcher gives for one ranked question: the audit questions, and for each cell reading the audit reading that it equals. */
export interface QuestionMatch {
  readonly audit: readonly string[];
  /** Cell reading number to audit reading number, both from 1. */
  readonly readings: Readonly<Record<string, number>>;
}

/** The answer of the operator to one ranked question before the build. */
export interface DesignDecision {
  readonly rank: number;
  readonly kind: 'accept' | 'value' | 'skip';
  /** The latent audit questions that both matchers give. The scorer reads them. No packet holds them. */
  readonly matched: readonly string[];
  /** The text that the build gets, or null for a skip. */
  readonly text: string | null;
  /** The value of the accepted reading in normal form, when one reading is accepted. */
  readonly accepted: string | null;
}

/** Returns the latent audit questions that two matchers share for a question, in sorted order. */
function sharedLatent(first: QuestionMatch | undefined, second: QuestionMatch | undefined, key: ReadonlyMap<string, AuditKey>): string[] {
  const shared = (first?.audit ?? []).filter((id) => (second?.audit ?? []).includes(id));
  return [...new Set(shared)].filter((id) => key.get(id)?.stratum === 'latent').sort();
}

/** Returns the cell reading that both matchers map to an audit reading, or null. */
function sharedReading(first: QuestionMatch | undefined, second: QuestionMatch | undefined, audit: number): number | null {
  const of = (match: QuestionMatch | undefined): number[] =>
    Object.entries(match?.readings ?? {})
      .filter(([, value]) => value === audit)
      .map(([cell]) => Number(cell));
  const one = of(first);
  const two = of(second);
  const both = one.filter((cell) => two.includes(cell));
  return both.length === 1 ? (both[0] ?? null) : null;
}

/**
 * Answers the ranked questions before the build. A question with no shared latent audit question is skipped.
 * A question whose shared intent reading is a reading of the cell gets that reading. Each other one gets the
 * intent reading as a value.
 */
export function decideBeforeBuild(questions: readonly RankedQuestion[], first: Readonly<Record<string, QuestionMatch>>, second: Readonly<Record<string, QuestionMatch>>, keys: readonly AuditKey[]): DesignDecision[] {
  const key = new Map(keys.map((entry) => [entry.id, entry]));
  return questions.map((question) => {
    const rank = String(question.rank);
    const matched = sharedLatent(first[rank], second[rank], key);
    const target = matched[0] === undefined ? undefined : key.get(matched[0]);
    if (target === undefined) return { rank: question.rank, kind: 'skip', matched, text: null, accepted: null };
    const cell = sharedReading(first[rank], second[rank], target.reading);
    const reading = cell === null ? undefined : question.readings[cell - 1];
    if (reading === undefined || question.example === null) {
      return { rank: question.rank, kind: 'value', matched, text: `${question.cell.condition}: ${target.answer}`, accepted: null };
    }
    return { rank: question.rank, kind: 'accept', matched, text: `${question.cell.condition}: ${reading.text}`, accepted: normalValue(reading.value) };
  });
}

/** Compiles the accepted answers into a ledger. Each other reading of an accepted question is rejected. */
export function ledgerOf(questions: readonly RankedQuestion[], decisions: readonly DesignDecision[]): Ledger {
  const answers: FactAnswer[] = [];
  for (const decision of decisions) {
    const question = questions.find((entry) => entry.rank === decision.rank);
    if (decision.kind !== 'accept' || decision.accepted === null || question?.example === null || question === undefined) continue;
    const accepted = decision.accepted;
    const reject = [...new Set(question.readings.map((reading) => normalValue(reading.value)))].filter((value) => value !== accepted);
    answers.push({ fact: exampleFact(question.example), accept: [accepted], reject, exemplars: Object.fromEntries(question.readings.map((reading) => [normalValue(reading.value), reading.text])), source: 'reader', label: `R${String(question.rank)} ${question.cell.id}` });
  }
  return compileLedger(answers);
}

/** One answer of the operator after the build. */
export interface Correction {
  readonly rank: number;
  readonly reason: 'failed' | 'unresolved' | 'default';
  /** The text of the correction, or null when the operator confirms the value. */
  readonly text: string | null;
  readonly observed: string | null;
}

/**
 * Answers after the build, up to `budget` points. Each failed or unresolved row of an answered question comes
 * first, and its correction is the answer of the first ask. Then each question that no ask showed, in rank order,
 * shows its default, and each one counts in the budget. The operator confirms a default that equals the intent
 * reading and corrects each other one. A question that the matchers do not map to a latent question gets no answer.
 */
export function decideAfterBuild(
  questions: readonly RankedQuestion[],
  decisions: readonly DesignDecision[],
  rows: readonly LedgerRow[],
  observed: ReadonlyMap<string, string | null>,
  first: Readonly<Record<string, QuestionMatch>>,
  second: Readonly<Record<string, QuestionMatch>>,
  keys: readonly AuditKey[],
  budget: number,
  asked: ReadonlySet<number> = new Set(),
): Correction[] {
  const key = new Map(keys.map((entry) => [entry.id, entry]));
  const out: Correction[] = [];
  const byRank = new Map(decisions.map((decision) => [decision.rank, decision]));
  for (const question of questions) {
    const decision = byRank.get(question.rank);
    if (decision?.kind !== 'accept' || question.example === null) continue;
    const row = rows.find((entry) => entry.fact === exampleFact(question.example as NonNullable<typeof question.example>));
    if (row === undefined || row.outcome === 'passed') continue;
    out.push({ rank: question.rank, reason: row.outcome === 'failed' ? 'failed' : 'unresolved', text: decision.text, observed: row.observed });
  }
  for (const question of questions) {
    if (out.length >= budget) break;
    if (asked.has(question.rank)) continue;
    const decision = byRank.get(question.rank);
    if (decision !== undefined && decision.kind !== 'skip') continue;
    const rank = String(question.rank);
    const matched = sharedLatent(first[rank], second[rank], key);
    const target = matched[0] === undefined ? undefined : key.get(matched[0]);
    const value = question.example === null ? null : (observed.get(exampleFact(question.example)) ?? null);
    if (target === undefined) {
      out.push({ rank: question.rank, reason: 'default', text: null, observed: value });
      continue;
    }
    const cell = sharedReading(first[rank], second[rank], target.reading);
    const intent = cell === null ? undefined : question.readings[cell - 1];
    const confirm = intent !== undefined && value !== null && normalValue(intent.value) === value;
    out.push({ rank: question.rank, reason: 'default', text: confirm ? null : `${question.cell.condition}: ${target.answer}`, observed: value });
  }
  return out;
}

/** Evaluates the ledger on the observed values of the examples. */
export function rowsOf(ledger: Ledger, observed: ReadonlyMap<string, string | null>): LedgerRow[] {
  const table = new Map<string, string>();
  for (const [fact, value] of observed) if (value !== null) table.set(fact, value);
  return evaluateLedger(table, ledger);
}
