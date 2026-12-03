/**
 * Source census of the modules that produce gate results.
 *
 * Seven text detectors find gate emitters, gate runner calls, gate-class definitions, provider
 * registrations and custom-shell guards. Each finding needs an exact typed disposition for its
 * file and kind. A finding over the disposition count is unowned. A count under the disposition
 * is drift. Thus an addition and a removal both fail until the table changes with them.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, extname, join, relative, sep } from 'node:path';

/** The kinds of gate-production source that the detectors find. */
export type GateProducerKind =
  | 'direct-gate-emitter'
  | 'manual-gate-event'
  | 'durable-runner'
  | 'gate-class-definition'
  | 'provider-registration'
  | 'guard-definition'
  | 'legacy-custom-shell';

/** Why a disposition owns its findings. The two observation kinds cannot enforce a gate. */
export type GateProducerCategory =
  | 'canonical-runner'
  | 'merged-durable-producer'
  | 'provider-registry'
  | 'diagnostic-observation';

/** One owned (file, kind) pair. `count` is the exact number of findings that the file holds. */
export interface GateProducerDisposition {
  readonly file: string;
  readonly kind: GateProducerKind;
  readonly count: number;
  readonly owner: string;
  readonly category: GateProducerCategory;
  readonly rationale: string;
}

/** One detector match. `file` is repo-relative with forward slashes. `line` starts at 1. */
export interface GateProducerFinding {
  readonly file: string;
  readonly kind: GateProducerKind;
  readonly line: number;
  readonly token: string;
}

/** The production root that the census walks, relative to the repository root. */
export const GATE_PRODUCER_RUNTIME_ROOT = 'src';

/** Files outside the runtime root that hold owned taxonomy or fixture literals. */
export const GATE_PRODUCER_EXTRA_FILES: readonly string[] = Object.freeze([
  'tests/benchmarks/event-factories.ts',
]);

const SOURCE_EXTENSIONS: ReadonlySet<string> = new Set(['.ts', '.tsx', '.js', '.mjs']);

const MERGED_RATIONALE =
  'The merged durable producer seam persists the enforceable result before a success carrier returns.';
const OBSERVATION_RATIONALE =
  'A compatibility gate.executed observation only. It is not admission evidence and it cannot enforce.';

/** The owned (file, kind) pairs. A new finding needs a row here, and a removed finding needs a lower count. */
export const GATE_PRODUCER_DISPOSITIONS: readonly GateProducerDisposition[] = Object.freeze([
  {
    file: 'src/verbs/gates/gate-runner.ts',
    kind: 'durable-runner',
    count: 3,
    owner: 'orchestrate/gate-runner',
    category: 'canonical-runner',
    rationale: 'The canonical runner owns normalized evidence execution and the awaited durable append.',
  },
  /** The append literal of the canonical runner is the single producer of `gate.executed`, not a bypass. */
  {
    file: 'src/verbs/gates/gate-runner.ts',
    kind: 'manual-gate-event',
    count: 1,
    owner: 'orchestrate/gate-runner',
    category: 'canonical-runner',
    rationale: 'appendGateExecutedSignal inside the canonical runner is the single gate.executed producer.',
  },
  {
    file: 'src/verbs/gates/durable-gate-producer.ts',
    kind: 'durable-runner',
    count: 2,
    owner: 'orchestrate/durable-gate-producer',
    category: 'merged-durable-producer',
    rationale: MERGED_RATIONALE,
  },
  ...[
    'src/verbs/gates/check-integration-suite.ts',
    'src/verbs/gates/contract-drift-handler.ts',
    'src/verbs/gates/mock-boundary-handler.ts',
    'src/verbs/gates/static-analysis.ts',
  ].map((file): GateProducerDisposition => ({
    file,
    kind: 'durable-runner',
    count: 1,
    owner: 'orchestrate/durable-gate-producer',
    category: 'merged-durable-producer',
    rationale: MERGED_RATIONALE,
  })),
  /** These gates pay their durable evidence through the canonical runner, not through a bare append. */
  ...[
    'src/verbs/review/review-verdict.ts',
    'src/verbs/gates/check-invariant-conformance.ts',
    'src/verbs/gates/security-scan.ts',
  ].map((file): GateProducerDisposition => ({
    file,
    kind: 'durable-runner',
    count: 1,
    owner: 'orchestrate/gate-runner',
    category: 'merged-durable-producer',
    rationale: MERGED_RATIONALE,
  })),
  {
    file: 'src/verbs/gates/gate-provider-registry.ts',
    kind: 'provider-registration',
    count: 4,
    owner: 'orchestrate/gate-provider-registry',
    category: 'provider-registry',
    rationale: 'The exhaustive typed registry gives each supported gate class exactly one action owner.',
  },
  /**
   * The three definitions are `MechanicalGateClass`, `PhaseGateClass` and their union alias
   * `SupportedGateClass`. The text detector cannot tell the alias from a new class, so the row counts it.
   */
  {
    file: 'src/verbs/gates/gate-provider-registry.ts',
    kind: 'gate-class-definition',
    count: 3,
    owner: 'orchestrate/gate-provider-registry',
    category: 'provider-registry',
    rationale: 'Local phase classes extend the shared taxonomy only at the exhaustive provider registry.',
  },
  /** The `gate-utils.ts` count holds the `emitGateEvent` definition and its one call in `requireGateEvent`. */
  {
    file: 'src/verbs/gates/gate-utils.ts',
    kind: 'direct-gate-emitter',
    count: 2,
    owner: 'orchestrate/gate-utils',
    category: 'diagnostic-observation',
    rationale: OBSERVATION_RATIONALE,
  },
  {
    file: 'src/verbs/review/review-verdict.ts',
    kind: 'direct-gate-emitter',
    count: 3,
    owner: 'orchestrate/review-verdict',
    category: 'diagnostic-observation',
    rationale: OBSERVATION_RATIONALE,
  },
  {
    file: 'src/verbs/gates/gate-utils.ts',
    kind: 'manual-gate-event',
    count: 1,
    owner: 'orchestrate/gate-utils',
    category: 'diagnostic-observation',
    rationale: 'The compatibility event helper. The gate runner owns the enforceable proof.',
  },
  {
    file: 'tests/benchmarks/event-factories.ts',
    kind: 'manual-gate-event',
    count: 1,
    owner: 'benchmarks/event-factories',
    category: 'diagnostic-observation',
    rationale: 'A synthetic benchmark fixture cannot execute or enforce a workflow gate.',
  },
  {
    file: 'src/verbs/review/review-verdict.ts',
    kind: 'manual-gate-event',
    count: 1,
    owner: 'orchestrate/review-verdict',
    category: 'diagnostic-observation',
    rationale: 'A read-only query of compatibility observations. The merged runner seam produces durable review evidence.',
  },
  {
    file: 'src/verbs/tasks/tools.ts',
    kind: 'manual-gate-event',
    count: 1,
    owner: 'tasks/tools',
    category: 'diagnostic-observation',
    rationale: 'A read-only query of the static-analysis runner row that task_complete requires. It cannot emit gate evidence.',
  },
]);

interface GateProducerDetector {
  readonly kind: GateProducerKind;
  readonly pattern: RegExp;
}

/** One pattern for each kind. Each pattern has the global flag, because the scan reads all matches. */
const GATE_PRODUCER_DETECTORS: readonly GateProducerDetector[] = Object.freeze([
  { kind: 'direct-gate-emitter', pattern: /\bemitGateEvent\s*\(/g },
  { kind: 'manual-gate-event', pattern: /\btype\s*:\s*['"]gate\.executed['"]/g },
  {
    kind: 'durable-runner',
    pattern: /\b(?:runGate|runGateWithEvidence|runPhaseGateWithEvidence|runDurableGateProducer)\s*\(/g,
  },
  { kind: 'gate-class-definition', pattern: /\b(?:export\s+)?type\s+\w*GateClass\s*=/g },
  {
    kind: 'provider-registration',
    pattern:
      /\b(?:interface\s+GateProviderRegistration\b|const\s+BUILTIN_REGISTRATIONS\b|buildGateProviderRegistry\s*\(|(?:const|let|var)\s+\w*(?:GATE_PROVIDERS|GATE_REGISTRATIONS)\b)/g,
  },
  {
    kind: 'guard-definition',
    pattern:
      /\b(?:(?:export\s+)?interface\s+\w*(?:Gate|Guard)Definition|(?:export\s+)?const\s+\w*(?:gate|guard)DefinitionSchema)\b/g,
  },
  { kind: 'legacy-custom-shell', pattern: /\b(?:guardRegistry|executeGuard|createGuardFromDefinition)\b/g },
]);

function lineAt(source: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) {
    if (source.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

/** Runs each detector over one source text. `file` is the repo-relative path to report. */
export function findGateProducers(file: string, source: string): readonly GateProducerFinding[] {
  const findings: GateProducerFinding[] = [];
  for (const detector of GATE_PRODUCER_DETECTORS) {
    for (const match of source.matchAll(detector.pattern)) {
      findings.push({
        file,
        kind: detector.kind,
        line: lineAt(source, match.index ?? 0),
        token: match[0],
      });
    }
  }
  return findings.sort((left, right) => left.line - right.line || left.kind.localeCompare(right.kind));
}

/** A disposition problem: a duplicate (file, kind) pair, an empty field, or a count below 1. */
export function validateGateProducerDispositions(
  dispositions: readonly GateProducerDisposition[],
): readonly string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const row of dispositions) {
    const key = `${row.file}\0${row.kind}`;
    if (seen.has(key)) problems.push(`duplicate disposition for ${row.file} (${row.kind})`);
    seen.add(key);
    if (row.owner.length === 0 || row.rationale.length === 0 || row.file.length === 0) {
      problems.push(`incomplete disposition for ${row.file} (${row.kind})`);
    }
    if (!Number.isInteger(row.count) || row.count < 1) {
      problems.push(`disposition for ${row.file} (${row.kind}) needs a count of at least 1`);
    }
  }
  return problems;
}

function isProductionSource(relativePath: string): boolean {
  const name = basename(relativePath);
  return (
    SOURCE_EXTENSIONS.has(extname(name)) &&
    !/\.(?:test|spec|bench)\.[^.]+$/.test(name) &&
    !relativePath.split('/').some((part) => part === '__fixtures__' || part === 'test-fixtures')
  );
}

async function walkSources(directory: string, repoRoot: string, out: string[]): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) {
      await walkSources(absolute, repoRoot, out);
    } else if (entry.isFile()) {
      const rel = relative(repoRoot, absolute).split(sep).join('/');
      if (isProductionSource(rel)) out.push(rel);
    }
  }
}

/**
 * Reads the production sources under the runtime root and the extra files, and returns each
 * finding. A missing runtime root throws, because an empty walk reads as a clean tree. A missing
 * extra file adds no finding, and the drift check then reports its owned count.
 */
export async function scanGateProducers(repoRoot: string): Promise<readonly GateProducerFinding[]> {
  const runtimeRoot = join(repoRoot, GATE_PRODUCER_RUNTIME_ROOT);
  if (!(await stat(runtimeRoot)).isDirectory()) {
    throw new Error(`gate producer census: ${runtimeRoot} is not a directory`);
  }
  const files: string[] = [];
  await walkSources(runtimeRoot, repoRoot, files);
  for (const extra of GATE_PRODUCER_EXTRA_FILES) {
    const present = await stat(join(repoRoot, extra)).then((entry) => entry.isFile(), () => false);
    if (present) files.push(extra);
  }
  const findings: GateProducerFinding[] = [];
  for (const file of files) {
    findings.push(...findGateProducers(file, await readFile(join(repoRoot, file), 'utf8')));
  }
  return findings;
}
