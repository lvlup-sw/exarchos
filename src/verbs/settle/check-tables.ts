/**
 * The comparison of the emitted test of a decision check with its approved table.
 * The capsule binds the testgen request of each approved decision with a `testgen` check to the tasks that it reaches.
 * Settle reads the files that a claimed task changed, at its claimed head, and finds each file that names the `propertyRef` of a request.
 * It compares the digest of the case literals of that file with the digest of the approved table. No test runs.
 *
 * A file whose cases differ, or a tree that settle cannot read, gives a mismatch, so the check does not count.
 * A task that changed no file with the reference gets no mismatch here.
 */
import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import type { CapsuleScope, RemitCapsuleV1 } from '../../contract/capsule/remit-capsule.js';
import { createGitObserver } from '../../utils/git-observer.js';
import { canonicalCheckJson, CheckJsonValueSchema } from '../../workflow/design-record/decision-check.js';
import type { CheckTableMismatch, SettlementClaim } from './adjudicate.js';
import type { ClaimedTree } from './settle-scope.js';

/** The extensions of the files that the testgen emitters write. */
const EMITTED_EXTENSIONS = /\.(?:[cm]?ts|[cm]?js|cs)$/;

/** The most changed files that settle reads for the checks of one task. */
const MAX_CHANGED_FILES = 64;

/** The most bytes of the changed files that settle reads for the checks of one task. */
const MAX_CHANGED_BYTES = 8 * 1024 * 1024;

/** A case literal of an emitted test: the vitest `JSON.parse` of the source, or the TUnit `JsonDocument.Parse`. */
const CASE_LITERAL = /(?:const source = JSON\.parse|JsonDocument\.Parse)\(("(?:[^"\\\n]|\\.)*")\)/g;

/**
 * The canonical JSON text of each case of an emitted test, in file order, or `undefined` when a literal does not parse.
 * Each case is one test that holds the case as a JSON string literal.
 */
export function emittedCheckCases(source: string): string[] | undefined {
  const cases: string[] = [];
  for (const match of source.matchAll(CASE_LITERAL)) {
    try {
      const text: unknown = JSON.parse(match[1] ?? '');
      if (typeof text !== 'string') return undefined;
      cases.push(canonicalCheckJson(CheckJsonValueSchema.parse(JSON.parse(text))));
    } catch {
      return undefined;
    }
  }
  return cases;
}

/** The digest of a list of canonical case texts. The approved table and the emitted test are compared by it. */
export function checkCasesDigest(cases: readonly string[]): string {
  return contentDigest(cases);
}

/** The bound checks of one task of the capsule. */
function checksOf(capsule: RemitCapsuleV1, taskId: string) {
  return capsule.graph.tasks.find(node => node.taskId === taskId)?.taskContext?.boundKnowledge?.checks ?? [];
}

/**
 * The mismatch of each check of one task, from the text of each changed file.
 * A file names a check when it holds the JSON text of its `propertyRef`.
 */
export function compareCheckTables(
  checks: ReturnType<typeof checksOf>,
  files: ReadonlyMap<string, string>,
): CheckTableMismatch[] {
  const mismatches: CheckTableMismatch[] = [];
  for (const { decisionId, request } of checks) {
    const approved = checkCasesDigest(request.cases.map(canonicalCheckJson));
    for (const [path, text] of files) {
      if (!text.includes(JSON.stringify(request.propertyRef))) continue;
      const emitted = emittedCheckCases(text);
      if (emitted !== undefined && checkCasesDigest(emitted) === approved) continue;
      mismatches.push({ decisionId, message: `the emitted test ${path} of decision ${JSON.stringify(decisionId)} ` +
        `holds ${emitted === undefined ? 'a case that does not parse' : `${emitted.length} case(s) that differ from the ${request.cases.length} approved case(s)`}, ` +
        'so its check does not count' });
    }
  }
  return mismatches;
}

/** A mismatch for each check of a task whose tree settle cannot read. */
function unreadable(checks: ReturnType<typeof checksOf>, reason: string): CheckTableMismatch[] {
  return checks.map(({ decisionId }) => ({ decisionId,
    message: `settle cannot read the emitted test of decision ${JSON.stringify(decisionId)}: ${reason}, so its check does not count` }));
}

/**
 * The mismatches of the checks of each observed completed claim, by task. A task with no bound check is not read.
 * Settle reads the changed files once per call, before the first attempt, so the commit judges again with the same observation.
 */
export async function observeCheckTables(
  gitPath: string | undefined,
  capsule: RemitCapsuleV1,
  claims: readonly SettlementClaim[],
  observations: ReadonlyMap<string, ClaimedTree>,
): Promise<ReadonlyMap<string, readonly CheckTableMismatch[]>> {
  const found = new Map<string, readonly CheckTableMismatch[]>();
  const scope: CapsuleScope | undefined = capsule.settlementContract.scope;
  const terms = capsule.settlementContract.taskVerification ?? {};
  let observer: Awaited<ReturnType<typeof createGitObserver>> | undefined;
  for (const claim of claims) {
    const checks = checksOf(capsule, claim.taskId);
    const observed = observations.get(claim.taskId)?.observed;
    const base = terms[claim.taskId]?.baseCommit;
    if (claim.status !== undefined || checks.length === 0 || found.has(claim.taskId)) continue;
    if (scope === undefined || base === undefined || observed?.kind !== 'tree' || observed.head === undefined || gitPath === undefined) {
      found.set(claim.taskId, unreadable(checks, 'the claimed tree has no observed head'));
      continue;
    }
    const at = { checkout: scope.checkout, repository: scope.repository };
    try { observer ??= await createGitObserver(gitPath); }
    catch (error) { found.set(claim.taskId, unreadable(checks, error instanceof Error ? error.message : String(error))); continue; }
    const before = await observer.treePaths(at, base);
    const after = await observer.treePaths(at, observed.head);
    if (before.kind !== 'observed' || after.kind !== 'observed') {
      found.set(claim.taskId, unreadable(checks, before.kind === 'refused' ? before.reason : after.kind === 'refused' ? after.reason : 'no tree'));
      continue;
    }
    const changed = [...after.value].filter(([path, objectId]) => EMITTED_EXTENSIONS.test(path) && before.value.get(path) !== objectId)
      .map(([path]) => path).sort();
    if (changed.length > MAX_CHANGED_FILES) {
      found.set(claim.taskId, unreadable(checks, `the task changed ${changed.length} source files, over the limit of ${MAX_CHANGED_FILES}`));
      continue;
    }
    const read = await observer.treeFiles(at, observed.head, changed, MAX_CHANGED_BYTES);
    if (read.kind !== 'observed') {
      found.set(claim.taskId, unreadable(checks, read.reason));
      continue;
    }
    const files = new Map([...read.value].map(([path, { bytes }]) => [path, bytes.toString('utf8')]));
    found.set(claim.taskId, compareCheckTables(checks, files));
  }
  return found;
}
