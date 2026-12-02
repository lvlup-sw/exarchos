/**
 * The replay D3r of revision 2: a failed row against a confirmed violation, with the probes of revision 1.
 *
 * For each item and subject, the questions of the pool at k=5 come from `poolResult`, as in D1. A script
 * labels each class of a question from the confirmed grades of its members. The labels compile into the
 * ledger of the subject. The ledger is then evaluated on each tree of the other subject.
 * The record `reports/differential-settlement/R-first-batch-record.md` fixes the rules and the margin.
 */
import { compileLedger, evaluateLedger, requirementOf, type FactAnswer, type LedgerRow } from './ledger.js';
import { factId } from './diverge.js';
import { poolResult, type SpecItemFacts } from './spec-replay.js';

/** The confirmed violations of each row: the obligations that the two graders mark violated, by row id. */
export type ConfirmedViolations = ReadonlyMap<string, ReadonlySet<string>>;

/** Returns the confirmed violations from the automated grades and the second grades of a list of rows. */
export function confirmedViolations(
  automated: readonly { readonly rowId: string; readonly grades: readonly { readonly obligationId: string; readonly verdict: string }[] }[],
  second: readonly { readonly rowId: string; readonly flags: readonly { readonly id: string; readonly verdict: string }[] }[],
): Map<string, Set<string>> {
  const byRow = new Map(second.map((entry) => [entry.rowId, new Set(entry.flags.filter((flag) => flag.verdict === 'violated').map((flag) => flag.id))]));
  const confirmed = new Map<string, Set<string>>();
  for (const row of automated) {
    const other = byRow.get(row.rowId);
    if (other === undefined) continue;
    confirmed.set(row.rowId, new Set(row.grades.filter((grade) => grade.verdict === 'violated' && other.has(grade.obligationId)).map((grade) => grade.obligationId)));
  }
  return confirmed;
}

/** The label of one class: rejected when each member has a confirmed violation of a touched obligation, accepted when none has one. */
export type ClassLabel = 'accept' | 'reject' | 'mixed' | 'absent';

/** One labelled class of a question. */
export interface LabelledClass {
  readonly value: string | null;
  readonly members: readonly string[];
  readonly label: ClassLabel;
}

/** One question of a ledger, with its touched obligations and the labels of its classes for each fact. */
export interface LabelledQuestion {
  readonly itemId: string;
  readonly subject: string;
  readonly target: string;
  readonly touched: readonly string[];
  readonly latent: boolean;
  readonly facts: readonly { readonly fact: string; readonly classes: readonly LabelledClass[] }[];
}

/** Labels one class from the confirmed violations of its members. A class of the absent value gets no label. */
export function labelClass(value: string | null, members: readonly string[], touched: readonly string[], confirmed: ConfirmedViolations): ClassLabel {
  if (value === null) return 'absent';
  const violates = members.map((member) => touched.some((id) => confirmed.get(member)?.has(id) === true));
  if (violates.every(Boolean)) return 'reject';
  if (violates.every((entry) => !entry)) return 'accept';
  return 'mixed';
}

/** Returns the labelled questions of one item and subject at k=5: the pool holds each seed of the subject. */
export function labelledQuestions(facts: SpecItemFacts, subject: string, confirmed: ConfirmedViolations): LabelledQuestion[] {
  const rowIds = Object.entries(facts.rows)
    .filter(([, row]) => row.subject === subject)
    .sort(([left, a], [right, b]) => a.seed - b.seed || (left < right ? -1 : 1))
    .map(([id]) => id);
  if (rowIds.length === 0) return [];
  const pool = poolResult(facts, subject, rowIds);
  return pool.questions
    .filter((question) => question.touched.length > 0)
    .map((question) => ({
      itemId: facts.itemId,
      subject,
      target: question.target,
      touched: question.touched,
      latent: question.touched.some((id) => facts.latent.includes(id)),
      facts: question.facts.map((fact) => ({
        fact: factId(fact.key),
        classes: fact.classes.map((entry) => ({ value: entry.value, members: entry.members, label: labelClass(entry.value, entry.members, question.touched, confirmed) })),
      })),
    }));
}

/** The answers that the labels of the questions give: one answer for each fact. */
export function answersOf(questions: readonly LabelledQuestion[]): FactAnswer[] {
  return questions.flatMap((question) =>
    question.facts.map((fact) => ({
      fact: fact.fact,
      accept: fact.classes.filter((entry) => entry.label === 'accept').map((entry) => entry.value ?? ''),
      reject: fact.classes.filter((entry) => entry.label === 'reject').map((entry) => entry.value ?? ''),
      exemplars: Object.fromEntries(fact.classes.filter((entry) => entry.value !== null).map((entry) => [entry.value ?? '', entry.members.join(',')])),
      source: 'tree' as const,
      label: `${question.target} | ${question.touched.join(',')}`,
    })),
  );
}

/** One failed row on a tree of the other subject, with the verdict of the record. */
export interface FailedRow {
  readonly itemId: string;
  readonly ledgerSubject: string;
  readonly treeRow: string;
  readonly fact: string;
  readonly touched: readonly string[];
  readonly latent: boolean;
  readonly confirmed: boolean;
}

/** The result of the replay for one ledger subject. */
export interface D3rSide {
  readonly ledgerSubject: string;
  readonly treeSubject: string;
  readonly questions: number;
  readonly classes: number;
  readonly classesOneVerdict: number;
  readonly clauses: number;
  readonly advisory: number;
  readonly rows: { readonly passed: number; readonly failed: number; readonly unresolved: number };
  readonly failed: readonly FailedRow[];
  readonly questionsFailed: { readonly total: number; readonly confirmed: number };
}

/** Runs the replay for one ledger subject on the trees of another subject. */
export function replaySide(items: readonly SpecItemFacts[], ledgerSubject: string, treeSubject: string, confirmed: ConfirmedViolations): D3rSide {
  let questionCount = 0;
  let classes = 0;
  let oneVerdict = 0;
  let clauses = 0;
  let advisory = 0;
  const rows = { passed: 0, failed: 0, unresolved: 0 };
  const failed: FailedRow[] = [];
  let questionsFailed = 0;
  let questionsConfirmed = 0;
  for (const facts of items) {
    const questions = labelledQuestions(facts, ledgerSubject, confirmed);
    questionCount += questions.length;
    for (const question of questions) {
      for (const fact of question.facts) {
        for (const entry of fact.classes) {
          classes += 1;
          if (entry.label === 'accept' || entry.label === 'reject') oneVerdict += 1;
        }
      }
    }
    const ledger = compileLedger(answersOf(questions));
    clauses += ledger.clauses.length;
    advisory += ledger.clauses.filter((clause) => clause.reject.length === 0).length;
    const touchedOf = new Map(questions.flatMap((question) => question.facts.map((fact) => [fact.fact, question] as const)));
    for (const [rowId, row] of Object.entries(facts.rows).sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (row.subject !== treeSubject) continue;
      const table = new Map(Object.entries(row.tree.spec.facts));
      const evaluated: LedgerRow[] = evaluateLedger(table, ledger);
      for (const entry of evaluated) {
        rows[entry.outcome] += 1;
        if (entry.outcome !== 'failed') continue;
        const question = touchedOf.get(entry.fact);
        const touched = question?.touched ?? [];
        failed.push({ itemId: facts.itemId, ledgerSubject, treeRow: rowId, fact: entry.fact, touched, latent: question?.latent ?? false, confirmed: touched.some((id) => confirmed.get(rowId)?.has(id) === true) });
      }
      for (const question of questions) {
        const own = evaluated.filter((entry) => question.facts.some((fact) => fact.fact === entry.fact));
        if (requirementOf(own) !== 'failed') continue;
        questionsFailed += 1;
        if (question.touched.some((id) => confirmed.get(rowId)?.has(id) === true)) questionsConfirmed += 1;
      }
    }
  }
  return { ledgerSubject, treeSubject, questions: questionCount, classes, classesOneVerdict: oneVerdict, clauses, advisory, rows, failed, questionsFailed: { total: questionsFailed, confirmed: questionsConfirmed } };
}
