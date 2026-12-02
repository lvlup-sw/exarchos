/**
 * The `outputSchema` vacuity census.
 *
 * Each action must declare an `outputSchema`, but many declare `EnvelopeSchema(z.unknown())`. The
 * success branch of that envelope types `data` as `z.unknown()`. A vacuous schema satisfies the
 * totality of `outputSchema` trivially, because it accepts every shape, also the wrong ones.
 *
 * This module is the detector. It partitions each action declaration into vacuous and substantive.
 * The vacuity rule in `output-schema-census.test.ts` reads {@link OutputSchemaCensusReport.vacuous}
 * and refuses each vacuous verb that `VacuityWaiverId` does not name.
 *
 * The verdict reads the schema object, not the source text, because a grep misses the same
 * expression bound to a named constant. Each count is derived on each call, and an empty subject
 * is the `EMPTY_CENSUS` failure.
 */
import { z } from 'zod';

/**
 * The shipped schema behaviors that this census measures against. They arrive as ports, because
 * conformance code must not import the tree that it inspects, and `registry.ts` is a declaration
 * store. The composition root binds the real functions.
 */
export interface OutputSchemaPorts {
  /** Walk a declared `outputSchema` to its success-branch `data` sub-schema. */
  readonly extractEnvelopeData: (outputSchema: z.ZodType) => z.ZodType | undefined;
  /** Whether a schema accepts every value — the totality predicate. */
  readonly acceptsEveryValue: (schema: z.ZodType) => boolean;
}

/**
 * The subject of the census, stated as a structure and not as `CompositeTool`.
 *
 * `ToolAction.outputSchema` is a branded type. The census must not inherit that narrowing. It
 * classifies the schema that a declaration actually carries, also one that reached the registry
 * outside the type system, such as a forged brand. `CompositeTool` satisfies this shape.
 */
export interface CensusableAction {
  readonly name: string;
  readonly outputSchema: z.ZodType;
}
export interface CensusableTool {
  readonly name: string;
  readonly actions: readonly CensusableAction[];
}

/** The two-way partition every action declaration falls into. */
export type VacuityClass = 'vacuous' | 'substantive';

/**
 * Why a declaration landed in its partition. `unknown-data` and `wrapped-unknown-data` are both
 * vacuous, but only the first is visible to a source-text grep. Separate reasons make the aliased
 * vacuity auditable.
 *
 * - `unknown-data`: the success-branch `data` accepts every value, as `z.unknown()` does.
 * - `wrapped-unknown-data`: the envelope union is inside an intersection, such as a `_meta`
 *   constraint, but its `data` still accepts every value.
 * - `typed-data`: `data` pins a real shape. Substantive.
 * - `unreadable-envelope`: no success-branch `data` was found. The census fails closed: the
 *   declaration is vacuous and gets a diagnostic.
 */
export type VacuityReason =
  | 'unknown-data'
  | 'wrapped-unknown-data'
  | 'typed-data'
  | 'unreadable-envelope';

/** One enumerated action declaration and its verdict. */
export interface OutputSchemaRecord {
  /** Composite tool name, for example `remit_view`. */
  readonly tool: string;
  /** Action name within that tool, for example `telemetry`. */
  readonly action: string;
  /** Stable identifier `${tool}.${action}`. The census records one id per action. */
  readonly id: string;
  readonly classification: VacuityClass;
  readonly reason: VacuityReason;
}

/**
 * A condition that makes the census itself untrustworthy. The existence of a vacuous
 * declaration is not here. That is the measurement, not a fault. The vacuity rule in the
 * census test holds the policy.
 */
export type CensusDiagnostic =
  | { readonly code: 'EMPTY_CENSUS'; readonly message: string }
  | {
      readonly code: 'UNREADABLE_OUTPUT_SCHEMA';
      readonly id: string;
      readonly message: string;
    };

export interface OutputSchemaCensusReport {
  /** True when the census enumerated a non-empty subject and read every schema. */
  readonly ok: boolean;
  /** Declarations enumerated. The census denominator — zero is a failure. */
  readonly total: number;
  /** Derived: `vacuous.length`. Never a literal. */
  readonly vacuousCount: number;
  /** Derived: `substantive.length`. Never a literal. */
  readonly substantiveCount: number;
  /** Sorted ids of the vacuous declarations, which the vacuity rule reads. */
  readonly vacuous: readonly string[];
  /** Sorted ids of the substantive declarations — today's migration template. */
  readonly substantive: readonly string[];
  /** Every enumerated declaration, sorted by id. */
  readonly records: readonly OutputSchemaRecord[];
  readonly diagnostics: readonly CensusDiagnostic[];
}

/** What {@link readEnvelopeData} recovered from a declared `outputSchema`. */
interface EnvelopeData {
  readonly data: z.ZodType;
  /** True when the envelope union was reached through an intersection wrapper. */
  readonly wrapped: boolean;
}

/**
 * Walks a declared `outputSchema` down to its success-branch `data` sub-schema. It reads a bare
 * `success`-discriminated envelope union through `ports.extractEnvelopeData`. It also reads that
 * union inside a `ZodIntersection`, such as `EnvelopeSchema(...).and(...)`, and probes both
 * operands at any depth. It returns `undefined` when no branch yields `data`.
 *
 * The intersection operands are typed at the core `$ZodType` base. A runtime `instanceof` check
 * narrows each one to `z.ZodType`, not a type assertion.
 */
function readEnvelopeData(
  outputSchema: z.ZodType,
  ports: OutputSchemaPorts,
): EnvelopeData | undefined {
  const direct = ports.extractEnvelopeData(outputSchema);
  if (direct !== undefined) return { data: direct, wrapped: false };

  if (outputSchema instanceof z.ZodIntersection) {
    for (const operand of [outputSchema.def.left, outputSchema.def.right]) {
      if (!(operand instanceof z.ZodType)) continue;
      const nested = readEnvelopeData(operand, ports);
      if (nested !== undefined) return { data: nested.data, wrapped: true };
    }
  }

  return undefined;
}

/** Classify a single declared `outputSchema`. Fails closed on an unreadable shape. */
export function classifyOutputSchema(
  outputSchema: z.ZodType,
  ports: OutputSchemaPorts,
): {
  classification: VacuityClass;
  reason: VacuityReason;
} {
  const envelope = readEnvelopeData(outputSchema, ports);
  if (envelope === undefined) {
    return { classification: 'vacuous', reason: 'unreadable-envelope' };
  }
  if (!ports.acceptsEveryValue(envelope.data)) {
    return { classification: 'substantive', reason: 'typed-data' };
  }
  return {
    classification: 'vacuous',
    reason: envelope.wrapped ? 'wrapped-unknown-data' : 'unknown-data',
  };
}

/**
 * Enumerates each action declaration in `tools` and partitions the declared `outputSchema`s into
 * vacuous and substantive. `censusLiveOutputSchemas` passes the live registry. A test passes its
 * own `tools`, so it can vary the input and pose an empty subject.
 *
 * An empty subject is not a clean run. The census lost its subject, so it fails with
 * `EMPTY_CENSUS`.
 */
export function censusOutputSchemas(
  tools: readonly CensusableTool[],
  ports: OutputSchemaPorts,
): OutputSchemaCensusReport {
  const records: OutputSchemaRecord[] = [];
  const diagnostics: CensusDiagnostic[] = [];

  for (const tool of tools) {
    for (const action of tool.actions) {
      const id = `${tool.name}.${action.name}`;
      const { classification, reason } = classifyOutputSchema(action.outputSchema, ports);
      records.push({ tool: tool.name, action: action.name, id, classification, reason });
      if (reason === 'unreadable-envelope') {
        diagnostics.push({
          code: 'UNREADABLE_OUTPUT_SCHEMA',
          id,
          message:
            `Could not locate a success-branch 'data' sub-schema on the outputSchema ` +
            `declared by '${id}'. The census cannot prove the contract is substantive, ` +
            `so it fails closed and counts the declaration vacuous. Teach ` +
            `readEnvelopeData() the new envelope shape, or declare the action with ` +
            `EnvelopeSchema(<dataSchema>).`,
        });
      }
    }
  }

  records.sort((a, b) => a.id.localeCompare(b.id));
  const vacuous = records.filter((r) => r.classification === 'vacuous').map((r) => r.id);
  const substantive = records.filter((r) => r.classification === 'substantive').map((r) => r.id);

  if (records.length === 0) {
    diagnostics.push({
      code: 'EMPTY_CENSUS',
      message:
        'outputSchema census enumerated ZERO action declarations. A census with an ' +
        'empty denominator proves nothing and MUST fail rather than report clean. ' +
        'Check that the tool registry still resolves and still declares actions.',
    });
  }

  return Object.freeze({
    ok: diagnostics.length === 0,
    total: records.length,
    vacuousCount: vacuous.length,
    substantiveCount: substantive.length,
    vacuous: Object.freeze(vacuous),
    substantive: Object.freeze(substantive),
    records: Object.freeze(records),
    diagnostics: Object.freeze(diagnostics),
  });
}

/** Count the enumerated declarations grouped by {@link VacuityReason}. */
export function countByReason(
  report: OutputSchemaCensusReport,
): Readonly<Record<VacuityReason, number>> {
  const counts: Record<VacuityReason, number> = {
    'unknown-data': 0,
    'wrapped-unknown-data': 0,
    'typed-data': 0,
    'unreadable-envelope': 0,
  };
  for (const record of report.records) counts[record.reason] += 1;
  return Object.freeze(counts);
}

/**
 * Renders the census for a human or an agent. It reports the vacuous count with its denominator,
 * because a proportion without a denominator proves nothing.
 */
export function formatOutputSchemaCensus(report: OutputSchemaCensusReport): string {
  const lines: string[] = [];
  const share =
    report.total === 0 ? '—' : `${((report.vacuousCount / report.total) * 100).toFixed(1)}%`;

  lines.push(
    `outputSchema census: ${report.vacuousCount} vacuous of ${report.total} ` +
      `declarations (${share}); ${report.substantiveCount} substantive.`,
  );

  const byReason = countByReason(report);
  lines.push('  by reason:');
  for (const reason of Object.keys(byReason).sort()) {
    if (!isVacuityReason(reason)) continue;
    lines.push(`    ${String(byReason[reason]).padStart(5)}  ${reason}`);
  }

  if (report.diagnostics.length > 0) {
    lines.push('');
    lines.push(`  ${report.diagnostics.length} diagnostic(s) — the census is NOT trustworthy:`);
    for (const diagnostic of report.diagnostics) {
      lines.push(`    [${diagnostic.code}] ${diagnostic.message}`);
    }
  }

  return lines.join('\n');
}

/** Narrow an arbitrary key back to a {@link VacuityReason}. */
function isVacuityReason(value: string): value is VacuityReason {
  return (
    value === 'unknown-data' ||
    value === 'wrapped-unknown-data' ||
    value === 'typed-data' ||
    value === 'unreadable-envelope'
  );
}
