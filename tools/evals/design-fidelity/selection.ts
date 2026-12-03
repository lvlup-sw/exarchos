/**
 * The selection of bank rows by subject and by handoff.
 *
 * A subject is the model family whose agent did a run. A handoff is `clear` for the artifact
 * of the item and `variant` for a seeded variant of it. No rate reads agent rows of two
 * subjects, and no rate reads clear rows with variant rows. No rate reads rows of two seeded variants.
 *
 * Each command that reads agent rows gets its rows from `selectRows`. A reference row has no
 * subject and no handoff of its own. It is in each clear selection, and in no variant selection.
 *
 * Each subject has one model. A row that names a subject is of that subject only when its
 * transcripts name that model. `modelMisfits` checks it for each row that a rate reads.
 */
import { z } from 'zod';

import { isPendingRow } from './bank.js';
import { DEFAULT_SUBJECT, HandoffSchema, SlugSchema, SubjectIdSchema, type BankRow, type Handoff } from './schema.js';

/** The rows that one command reads. */
export interface RowSelection {
  /** The subject whose agent rows are read. With null, the agent rows of each subject are read. */
  readonly subject: string | null;
  /** The handoff of the rows. */
  readonly handoff: Handoff;
  /** The seeded variant of the rows of a variant handoff. With none, the rows of each seeded variant are read. */
  readonly variant?: string | null;
}

/**
 * The model id of each subject that the benchmark knows. The second revision of the corpus
 * names the two models of the launch, and each earlier run used `fable`. The extension stages add `haiku`.
 */
export const SUBJECT_MODELS: Readonly<Record<string, string>> = {
  fable: 'claude-fable-5-2',
  sonnet: 'claude-sonnet-5-5',
  opus: 'claude-opus-5-5',
  haiku: 'claude-haiku-5-5',
};

/** Returns the model id of a subject, or undefined for a subject that the benchmark does not know. */
export function modelOfSubject(subject: string): string | undefined {
  return Object.hasOwn(SUBJECT_MODELS, subject) ? SUBJECT_MODELS[subject] : undefined;
}

/**
 * Tells if a model id is the expected one. It is the expected id, or the expected id with more
 * parts after a hyphen, such as a date. An id that only holds the expected text is another model.
 */
export function isModelOf(model: string, expected: string): boolean {
  return model === expected || model.startsWith(`${expected}-`);
}

/** The selection of a command with no flag: each subject, and the clear handoff. */
export const DEFAULT_SELECTION: RowSelection = { subject: null, handoff: 'clear' };

/** The fields of a row or of a run record that name its subject and its handoff. */
interface SubjectFields {
  readonly source?: BankRow['source'];
  readonly subject?: string | undefined;
  readonly variant?: string | undefined;
}

/** Returns the subject of an agent row, or null for a row that is no agent run. An agent row that names none is of `DEFAULT_SUBJECT`. */
export function subjectOf(row: SubjectFields): string | null {
  if (row.source !== undefined && row.source !== 'agent-run') return null;
  return row.subject ?? DEFAULT_SUBJECT;
}

/** Returns the handoff of a row: `variant` when the row names a variant, and `clear` when it names none. */
export function handoffOf(row: SubjectFields): Handoff {
  return row.variant === undefined ? 'clear' : 'variant';
}

/** Tells if a selection holds a row or a run record. */
export function isSelected(row: SubjectFields, selection: RowSelection): boolean {
  if (handoffOf(row) !== selection.handoff) return false;
  const variant = selection.variant ?? null;
  if (variant !== null && row.variant !== variant) return false;
  const subject = subjectOf(row);
  return selection.subject === null || subject === null || subject === selection.subject;
}

/** Returns the rows of a selection, in the order of the list. */
export function selectRows<Row extends SubjectFields>(rows: readonly Row[], selection: RowSelection): Row[] {
  return rows.filter((row) => isSelected(row, selection));
}

/** Returns the subjects of the agent rows of a list, in sorted order. */
export function subjectsOf(rows: readonly SubjectFields[]): string[] {
  const subjects = new Set<string>();
  for (const row of rows) {
    const subject = subjectOf(row);
    if (subject !== null) subjects.add(subject);
  }
  return [...subjects].sort();
}

/** Throws when the agent rows of a list are of two subjects or more. The message names the flag that selects one. */
export function assertOneSubject(rows: readonly SubjectFields[], command: string): void {
  const subjects = subjectsOf(rows);
  if (subjects.length < 2) return;
  throw new Error(`${command} reads agent rows of ${String(subjects.length)} subjects (${subjects.join(', ')}). One rate reads one subject: give --subject <id>.`);
}

/** Returns the seeded variants of the rows of a list, in sorted order. */
export function variantsOf(rows: readonly SubjectFields[]): string[] {
  return [...new Set(rows.flatMap((row) => (row.variant === undefined ? [] : [row.variant])))].sort();
}

/**
 * Throws when the rows of a list are of two seeded variants or more. Two variants of one item
 * are two handoffs, so one rate reads one of them. The message names the flag that selects one.
 */
export function assertOneVariant(rows: readonly SubjectFields[], command: string): void {
  const variants = variantsOf(rows);
  if (variants.length < 2) return;
  throw new Error(`${command} reads rows of ${String(variants.length)} seeded variants (${variants.join(', ')}). One rate reads one handoff: give --variant <id>.`);
}

/**
 * Throws when a selection that names a subject or the variant handoff holds no such row.
 * A subject that no agent row names is a wrong call, and so is the variant handoff with no variant row.
 * A seeded variant that no row names is a wrong call too.
 */
export function assertSelectionHasRows(rows: readonly SubjectFields[], selection: RowSelection, command: string): void {
  const named = selection.variant ?? null;
  if (named !== null && !rows.some((row) => row.variant === named)) {
    const held = variantsOf(rows);
    throw new Error(`${command} finds no row of the seeded variant ${named} in the bank. The bank holds ${held.length === 0 ? 'no row of a seeded variant' : `the variants ${held.join(', ')}`}.`);
  }
  const ofHandoff = rows.filter((row) => handoffOf(row) === selection.handoff && (named === null || row.variant === named));
  if (selection.subject !== null && !ofHandoff.some((row) => subjectOf(row) === selection.subject)) {
    const held = subjectsOf(ofHandoff);
    const handoff = named === null ? `the ${selection.handoff} handoff` : `the seeded variant ${named}`;
    throw new Error(`${command} finds no agent row of the subject ${selection.subject} with ${handoff}. The bank holds ${held.length === 0 ? 'no agent row with that handoff' : `the subjects ${held.join(', ')}`}.`);
  }
  if (selection.handoff === 'variant' && ofHandoff.length === 0) throw new Error(`${command} finds no row of a seeded variant in the bank`);
}

/** The flags that state a selection, as the command line read them. */
export interface SelectionFlags {
  readonly subject?: string | undefined;
  readonly handoff?: string | undefined;
  readonly variant?: string | undefined;
}

/**
 * Returns the selection that the flags state. `--variant` names one seeded variant, and it
 * selects the variant handoff. It throws on a subject or a variant that is no lower-case
 * identifier, on an unknown handoff and on a variant with the clear handoff.
 */
export function selectionOf(flags: SelectionFlags): RowSelection {
  const subject = flags.subject === undefined ? null : SubjectIdSchema.safeParse(flags.subject);
  if (subject !== null && !subject.success) throw new Error(`--subject is a lower-case identifier, and "${flags.subject ?? ''}" is none`);
  const variant = flags.variant === undefined ? null : SlugSchema.safeParse(flags.variant);
  if (variant !== null && !variant.success) throw new Error(`--variant is a lower-case identifier, and "${flags.variant ?? ''}" is none`);
  const handoff = HandoffSchema.safeParse(flags.handoff ?? (variant === null ? DEFAULT_SELECTION.handoff : 'variant'));
  if (!handoff.success) throw new Error(`--handoff is ${HandoffSchema.options.join(' or ')}`);
  if (variant !== null && handoff.data !== 'variant') throw new Error('--variant names a seeded variant, and --handoff clear reads no row of one');
  return { subject: subject === null ? null : subject.data, handoff: handoff.data, ...(variant === null ? {} : { variant: variant.data }) };
}

/** The keys that a printed document gets for a selection. `variant` is present only when the selection names one. */
export interface SelectionLabel {
  readonly subject: string | null;
  readonly handoff: Handoff;
  readonly variant?: string;
}

/** Returns the keys that a printed document gets for a selection. */
export function selectionLabel(selection: RowSelection): SelectionLabel {
  const variant = selection.variant ?? null;
  return { subject: selection.subject, handoff: selection.handoff, ...(variant === null ? {} : { variant }) };
}

/** The fields of `meta` of a finalized row that name its models. */
const RowModelsSchema = z.looseObject({ models: z.array(z.string()).optional(), expectedModel: z.string().optional() });

/** Returns the model ids that the transcripts of a row name, as `finalize-run` recorded them. A row with no record names none. */
export function modelsOfRow(row: Pick<BankRow, 'meta'>): string[] {
  const meta = RowModelsSchema.safeParse(row.meta ?? {});
  return meta.success ? [...(meta.data.models ?? [])] : [];
}

/**
 * Returns each reason why a row that names a subject is not a run of the model of that subject.
 * It reads the model ids and the expected model that `finalize-run` recorded on the row.
 * A void row and a pending row give no reason, because no rate reads their result.
 * A row that names no subject is of an earlier bank, and it has no such record.
 */
export function modelMisfits(rows: readonly BankRow[]): string[] {
  const problems: string[] = [];
  for (const row of rows) {
    if (row.source !== 'agent-run' || row.subject === undefined || row.runStatus === 'void' || isPendingRow(row)) continue;
    const meta = RowModelsSchema.safeParse(row.meta ?? {});
    const expected = meta.success ? meta.data.expectedModel : undefined;
    const known = modelOfSubject(row.subject);
    const models = modelsOfRow(row);
    if (expected === undefined) {
      problems.push(`row ${row.rowId}: the row names the subject ${row.subject} and no expected model, so nothing ties it to a model`);
    } else if (known !== undefined && !isModelOf(expected, known)) {
      problems.push(`row ${row.rowId}: the row expects the model ${expected}, and the subject ${row.subject} has the model ${known}`);
    } else if (models.length === 0) {
      problems.push(`row ${row.rowId}: the row names the subject ${row.subject} and no model id`);
    } else if (models.some((model) => !isModelOf(model, expected))) {
      problems.push(`row ${row.rowId}: the row names the subject ${row.subject} and the model ${models.filter((model) => !isModelOf(model, expected)).join(', ')}, and the subject has the model ${expected}`);
    }
  }
  return problems;
}
