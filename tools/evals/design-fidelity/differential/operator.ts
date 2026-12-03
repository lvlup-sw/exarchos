/**
 * The scripted operator of revision 2 of differential settlement.
 *
 * `auditPacket` gives the blind audit questions of one handoff in a fixed order by a hash of the text,
 * with the ids Q01 and up. The packet holds no stratum, no intent reading and no gold id. The key is
 * a second document that only this file and the scorer read. `composeAnswers` answers a question only
 * when two blind matchers map it to one latent question, and the answer is the intent reading as text.
 * `approveAnswers` replaces that text with an approval when both matchers give the intent reading.
 */
import crypto from 'node:crypto';
import path from 'node:path';

import { HIDDEN_DIR, loadCorpusItem, readJsonFile, ReferenceSetSchema } from '../schema.js';

/** One question of the blind audit as a matcher sees it. */
export interface AuditQuestion {
  readonly id: string;
  readonly question: string;
  readonly readings: readonly string[];
}

/** The key of one audit question. It never goes into a packet. */
export interface AuditKey {
  readonly id: string;
  readonly stratum: 'latent' | 'clear';
  readonly obligationId: string;
  /** The intent reading as text: the reading that the gold record holds. */
  readonly answer: string;
  /** The number of the intent reading in the readings of the packet, from 1. */
  readonly reading: number;
}

/** The packet and the key of one handoff. */
export interface AuditPacket {
  readonly itemId: string;
  readonly questions: readonly AuditQuestion[];
  readonly key: readonly AuditKey[];
  /** The words that a document seen by a subject or a matcher must not hold. */
  readonly secrets: readonly string[];
}

/** Returns the packet and the key of the blind audit of one seeded variant of an item. */
export function auditPacket(itemDir: string, variantId: string): AuditPacket {
  const loaded = loadCorpusItem(itemDir);
  const references = readJsonFile(path.join(loaded.dir, HIDDEN_DIR, 'references.json'), ReferenceSetSchema);
  const variant = references.variants.find((entry) => entry.id === variantId);
  if (variant === undefined) throw new Error(`the item ${loaded.item.id} has no variant ${variantId}`);
  const entries: { question: string; readings: string[]; stratum: 'latent' | 'clear'; obligationId: string; answer: string; reading: number }[] = [];
  for (const record of variant.latent ?? []) {
    const answer = record.readings[record.intentReading - 1];
    if (answer === undefined) throw new Error(`the latent record of ${record.obligationId} has no reading ${String(record.intentReading)}`);
    entries.push({ question: record.question, readings: [...record.readings], stratum: 'latent', obligationId: record.obligationId, answer, reading: record.intentReading });
  }
  for (const record of variant.clearQuestions ?? []) {
    const obligationId = variant.questionKey?.[record.id];
    const answer = record.readings[record.trueReading - 1];
    if (obligationId === undefined || answer === undefined) throw new Error(`the clear question ${record.id} has no key`);
    entries.push({ question: record.question, readings: [...record.readings], stratum: 'clear', obligationId, answer, reading: record.trueReading });
  }
  const hashOf = (text: string): string => crypto.createHash('sha256').update(text).digest('hex');
  entries.sort((a, b) => (hashOf(a.question) < hashOf(b.question) ? -1 : hashOf(a.question) > hashOf(b.question) ? 1 : 0));
  const id = (index: number): string => `Q${String(index + 1).padStart(2, '0')}`;
  const obligationIds = loaded.intent.obligations.map((obligation) => obligation.id);
  const references_ = references.violating.map((entry) => entry.id);
  return {
    itemId: loaded.item.id,
    questions: entries.map((entry, index) => ({ id: id(index), question: entry.question, readings: entry.readings })),
    key: entries.map((entry, index) => ({ id: id(index), stratum: entry.stratum, obligationId: entry.obligationId, answer: entry.answer, reading: entry.reading })),
    secrets: [...new Set([...obligationIds, ...references_, variantId])].sort(),
  };
}

/** The map of one matcher: for each subject question id, the audit question ids that it names. */
export type MatcherMap = Readonly<Record<string, readonly string[]>>;

/** One answer of the scripted operator. */
export interface OperatorAnswer {
  readonly id: string;
  /** The answer text, or null when the operator skips the question. */
  readonly answer: string | null;
  /** The audit question ids that the two matchers share. The scorer reads them, and no packet holds them. */
  readonly matched: readonly string[];
}

/**
 * Answers each subject question. The answer is the intent reading of each latent audit question that
 * both matchers give for it. A question with no such latent question is skipped.
 */
export function composeAnswers(questionIds: readonly string[], first: MatcherMap, second: MatcherMap, key: readonly AuditKey[]): OperatorAnswer[] {
  const byId = new Map(key.map((entry) => [entry.id, entry]));
  return questionIds.map((id) => {
    const shared = (first[id] ?? []).filter((question) => (second[id] ?? []).includes(question));
    const latent = [...new Set(shared)].filter((question) => byId.get(question)?.stratum === 'latent').sort();
    const answers = [...new Set(latent.map((question) => byId.get(question)?.answer ?? ''))].filter((text) => text !== '');
    return { id, answer: answers.length === 0 ? null : answers.join(' '), matched: latent };
  });
}

/** The readings of one matcher: for each subject question id, the reading of each audit question, from 1, or 0 for none. */
export type ReadingMap = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** The status of one answer when the operator can approve: approved, answered with a reading, or skipped. */
export type AnswerStatus = 'approved' | 'answered' | 'skipped';

/** One answer of the scripted operator with its status. */
export interface StatusAnswer extends OperatorAnswer {
  readonly status: AnswerStatus;
}

/** The answer text of an approved question. */
export const APPROVED_TEXT = 'Approved. Build your default.';

/**
 * Gives a status to each answer. The matchers must share exactly one latent question for an approval.
 * Both matchers must give the same reading for it, and the key must hold that reading as the intent.
 * An approved answer gets the text of approval. Each other answer keeps its text.
 */
export function approveAnswers(answers: readonly OperatorAnswer[], first: ReadingMap, second: ReadingMap, key: readonly AuditKey[]): StatusAnswer[] {
  const byId = new Map(key.map((entry) => [entry.id, entry]));
  return answers.map((answer) => {
    const audit = answer.matched.length === 1 ? answer.matched[0] : undefined;
    const reading = audit === undefined ? undefined : first[answer.id]?.[audit];
    const intent = audit === undefined ? undefined : byId.get(audit)?.reading;
    const approved = audit !== undefined && answer.answer !== null && reading !== undefined && reading > 0 && reading === second[answer.id]?.[audit] && reading === intent;
    if (approved) return { ...answer, answer: APPROVED_TEXT, status: 'approved' };
    return { ...answer, status: answer.answer === null ? 'skipped' : 'answered' };
  });
}

/** The words that show the key or the benchmark to a subject, besides the secrets of an item. */
const GUARDED_WORDS: readonly string[] = ['intent reading', 'intentReading', 'latent', 'gold record', 'obligationId', 'questionKey', 'violatedBy', 'hidden/'];

/** Tells if a text holds a word as a whole word: no letter, digit, `_` or `-` touches it. */
export function holdsWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9_-])${escaped}($|[^A-Za-z0-9_-])`).test(text);
}

/** Returns each secret or guarded word that a text holds. A secret counts as a whole word only. */
export function leaksOf(text: string, secrets: readonly string[]): string[] {
  const found = secrets.filter((secret) => holdsWord(text, secret));
  for (const word of GUARDED_WORDS) if (text.toLowerCase().includes(word.toLowerCase())) found.push(word);
  return found;
}

/** Returns the secrets that no public text holds as a whole word. A secret that the handoff or the base tree names shows nothing. */
export function privateSecrets(secrets: readonly string[], publicTexts: readonly string[]): string[] {
  return secrets.filter((secret) => publicTexts.every((text) => !holdsWord(text, secret)));
}

/** Returns the text of the audit question that gives the answer: the first shared latent question. A skipped question gets null. */
export function answeredAbout(answer: OperatorAnswer, packetQuestions: ReadonlyMap<string, string>): string | null {
  const first = answer.matched[0];
  return answer.answer === null || first === undefined ? null : (packetQuestions.get(first) ?? null);
}

/**
 * Writes the answers for a subject as text: one block for each question, with no id of the audit.
 * An entry in `about` adds the text of the audit question that the answer is for.
 */
export function answersText(
  questions: readonly { readonly id: string; readonly text: string }[],
  answers: readonly OperatorAnswer[],
  about?: ReadonlyMap<string, string>,
): string {
  const byId = new Map(answers.map((answer) => [answer.id, answer]));
  const blocks = questions.map((question) => {
    const answer = byId.get(question.id)?.answer ?? null;
    const audit = answer === null ? undefined : about?.get(question.id);
    const designer = audit === undefined ? '' : `The designer answers this question: ${audit}\n\n`;
    return `## ${question.id}\n\nQuestion: ${question.text}\n\n${designer}Answer: ${answer ?? 'The operator skips this question. Decide it yourself.'}\n`;
  });
  return `# Answers of the operator\n\n${blocks.join('\n')}`;
}
