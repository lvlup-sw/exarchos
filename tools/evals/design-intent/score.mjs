/** Score first-pass receipts against the frozen local design-intent corpus. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const corpusPath = fileURLToPath(new URL('../../../tests/evals/design-intent/corpus.json', import.meta.url));
const variants = ['conforming', 'violating'];
const diagnosticSources = new Map([
  ['missing-evidence', 'conforming'],
  ['alternative-implementation', 'alternative'],
  ['preexisting-behavior', 'preexisting'],
]);
const outcomes = new Set(['settled', 'rejected', 'deviation-pending', 'recompile-required', 'corrective-capsule', 'accepted-with-rationale']);

/** Whole-design clearance at first autonomous settlement of this one-task pilot. */
export function decodeReceipt(receipt, taskId) {
  assert(outcomes.has(receipt.outcome), `Unknown settlement outcome: ${receipt.outcome}`);
  assert(Array.isArray(receipt.acceptedTasks) && Array.isArray(receipt.findings), 'Incomplete settlement receipt');
  const traces = receipt.verification ?? [];
  const unresolved = receipt.unresolved ?? [];
  assert(Array.isArray(traces) && Array.isArray(unresolved), 'Malformed verification or unresolved list');
  if (receipt.designRevision) return { clear: false, reason: 'design revision' };
  if (receipt.outcome !== 'settled') {
    const leaves = traces.filter(trace => trace.outcome === 'failed').map(trace => trace.failedLeaf).filter(Boolean);
    const causes = unresolved.map(item => item.cause).filter(Boolean);
    const details = [...new Set([...leaves, ...causes])].join(', ');
    return { clear: false, reason: [receipt.outcome, details].filter(Boolean).join(' / ') };
  }
  if (receipt.decisions?.length) return { clear: false, reason: 'mediated decision' };
  assert.equal(receipt.findings.length, 0, 'Settled receipt has outstanding findings');
  assert.equal(receipt.pendingDeviations?.length ?? 0, 0, 'Settled receipt has pending deviations');
  assert.deepEqual(receipt.acceptedTasks, [taskId], 'Settled receipt lacks exactly the measured task');
  assert.equal(unresolved.length, 0, 'Settled receipt has unresolved tasks');
  assert.equal(traces.length, 1, 'Settled receipt lacks exactly one verification trace');
  assert.equal(traces[0].taskId, taskId, 'Settled receipt verified a different task');
  if (traces[0].outcome === 'already-complete') return { clear: false, reason: 'previously completed' };
  assert.equal(traces[0].outcome, 'verified', 'Settled receipt lacks a verified task');
  return { clear: true, reason: 'settled' };
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function verifyObservations(row, family, corpusDigest) {
  assert.equal(row.corpusDigest, corpusDigest, 'Row belongs to a different corpus');
  assert.equal(row.designDigest, digest(family.design), 'Original design digest differs');
  const source = row.cohort === 'diagnostic' ? diagnosticSources.get(row.variant) : row.variant;
  assert(typeof family[source] === 'string', 'Unknown candidate variant');
  assert.equal(row.candidateDigest, digest(family[source]), 'Candidate digest differs from frozen source');
  assert.equal(row.baseline.exitCode, row.baselineClear ? 0 : 1, 'Local baseline decision contradicts exit code');
  assert.deepEqual(row.obligations, family.obligations, 'Obligations differ from the frozen design ledger');
  assert.equal(typeof row.baselineClear, 'boolean', 'Missing local baseline decision');
  assert.equal(typeof row.syntaxCheckClear, 'boolean', 'Missing syntax check');
  assert(Number.isFinite(row.elapsedMs) && row.elapsedMs >= 0, 'Invalid settlement duration');
  assert.equal(typeof row.taskId, 'string', 'Missing task ID');
  const policy = row.capsule.settlementContract.taskVerification[row.taskId];
  assert.equal(policy.riskTier, family.risk, 'Capsule risk differs from the test design');
  assert.equal(policy.boundaryTouching, false, 'Unexpected boundary policy in fixture');
  const suite = row.gateEvents.find(event => event.gateName === 'integration-suite');
  if (suite) assert.equal(suite.details.skipped === true, family.risk === 'low', 'Observed suite selection differs from fixture policy');
  assert.match(row.tree, /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u, 'Missing candidate tree');
  const failures = failedWitnesses(row.oracle, family);
  assert.deepEqual([...row.failedObligations].sort(), [...failures].sort(), 'Incorrect failed obligations');
  assert.equal(row.truth, failures.size ? 'violating' : 'conforming', 'Truth label contradicts witnesses');
}

function failedWitnesses(oracle, family) {
  assert.equal(oracle.length, family.hidden.length, 'Wrong number of held-back observations');
  const failures = new Set();
  oracle.forEach((observation, index) => {
    const expected = family.hidden[index];
    assert.deepEqual(observation.args, expected.args, 'Changed oracle inputs');
    assert.deepEqual(observation.expected, expected.expected, 'Changed oracle expectation');
    assert.equal(observation.obligationId, expected.obligationId, 'Changed obligation under test');
    assert(Object.hasOwn(observation, 'actual'), 'Missing oracle response');
    const pass = isDeepStrictEqual(observation.actual, expected.expected);
    assert.equal(observation.pass, pass, 'Oracle pass flag contradicts response');
    if (!pass) failures.add(expected.obligationId);
  });
  return failures;
}

/** Check every primary pair before reporting. Diagnostic interventions have their own denominator. */
export function analyze(corpus, rows, corpusDigest) {
  const families = new Map(corpus.map(family => [family.id, family]));
  assert(corpus.length > 0 && families.size === corpus.length, 'Empty or duplicate corpus families');
  const observed = new Map();
  const primary = [];
  const diagnostic = [];
  for (const row of rows) {
    const key = `${row.familyId}.${row.variant}`;
    try {
      const family = families.get(row.familyId);
      assert(family, 'Unknown design family');
      assert(!observed.has(key), 'Duplicate case');
      assert(row.cohort === 'primary' || row.cohort === 'diagnostic', 'Unknown cohort');
      verifyObservations(row, family, corpusDigest);
      const measured = { ...row, risk: family.risk, remit: decodeReceipt(row.receipt, row.taskId) };
      if (row.cohort === 'primary') {
        assert(variants.includes(row.variant), 'Unknown primary variant');
        assert.equal(row.variant, row.truth, 'Primary candidate contradicts its intended controls');
        primary.push(measured);
      } else {
        assert(diagnosticSources.has(row.variant), 'Unknown diagnostic intervention');
        assert.equal(row.truth, 'conforming', 'Diagnostic control must be conforming');
        diagnostic.push(measured);
      }
      observed.set(key, measured);
    } catch (cause) {
      throw new Error(`${key}: ${cause.message}`, { cause });
    }
  }
  for (const family of corpus) {
    for (const variant of variants) assert(observed.get(`${family.id}.${variant}`)?.cohort === 'primary', `Missing ${family.id}.${variant}`);
  }
  for (const row of diagnostic) {
    const control = observed.get(`${row.familyId}.conforming`);
    if (row.variant !== 'missing-evidence') {
      assert.notEqual(row.candidateDigest, control.candidateDigest, 'Behavioral control reused identical source');
      if (row.variant === 'preexisting-behavior') {
        assert.equal(row.baseCandidateDigest, control.candidateDigest, 'Base differs from the conforming control');
        assert.match(row.baseTree, /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u, 'Missing base tree');
        assert.notEqual(row.baseTree, row.tree, 'Preexisting control must contain its benign edit');
        assert.equal(failedWitnesses(row.baseOracle, families.get(row.familyId)).size, 0, 'Preexisting base violates its design');
      }
      continue;
    }
    assert.equal(row.tree, control.tree, 'Evidence-only control changed the candidate tree');
    for (const key of ['headCommit', 'planDigest', 'profileDigest']) {
      assert.equal(row[key], control[key], `Evidence-only control changed ${key}`);
    }
    assert.equal(row.baselineClear, control.baselineClear, 'Evidence-only control changed local check result');
  }
  const sortRows = (a, b) => a.familyId.localeCompare(b.familyId) || a.variant.localeCompare(b.variant);
  return { primary: primary.sort(sortRows), diagnostic: diagnostic.sort(sortRows), corpus };
}

function fraction(success, total) {
  return total === 0 ? '0/0 (undefined)' : `${success}/${total} (${(100 * success / total).toFixed(1)}%)`;
}

function inlinePath(fromDirectory, file) {
  return path.relative(fromDirectory, file).split(path.sep).map(encodeURIComponent).join('/');
}

function rowLink(fromDirectory, rowDirectory, row) {
  const name = `${row.familyId}.${row.variant}.json`;
  return `[${row.familyId} / ${row.variant}](${inlinePath(fromDirectory, path.join(rowDirectory, name))})`;
}

function compare(rows) {
  const remit = rows.filter(row => row.remit.clear).length;
  const local = rows.filter(row => row.baselineClear).length;
  const remitOnly = rows.filter(row => row.remit.clear && !row.baselineClear).length;
  const localOnly = rows.filter(row => row.baselineClear && !row.remit.clear).length;
  return { remit, local, remitOnly, localOnly };
}

function comparisonRow(label, rows) {
  const { remit, local, remitOnly, localOnly } = compare(rows);
  return `| ${label} | ${fraction(remit, rows.length)} | ${fraction(local, rows.length)} | ${remitOnly} | ${localOnly} |`;
}

function sensitivity(rows) {
  if (rows.length < 2) return 'undefined with fewer than two families';
  const deltas = rows.map(row => Number(row.baselineClear) - Number(row.remit.clear));
  const total = deltas.reduce((sum, value) => sum + value, 0);
  const leaveOneOut = deltas.map(delta => (100 * (total - delta) / (rows.length - 1)));
  return `${Math.min(...leaveOneOut).toFixed(1)} to ${Math.max(...leaveOneOut).toFixed(1)} percentage points`;
}

/** Render finite-corpus results and link each counted decision to its native receipt and oracle. */
export function renderReport({ primary, diagnostic, corpus }, rowDirectory, reportDirectory) {
  const violations = primary.filter(row => row.truth === 'violating');
  const clean = primary.filter(row => row.truth === 'conforming');
  const obligations = corpus.flatMap(family => family.obligations);
  const omittedFailures = violations.filter(row => row.obligations.some(item => !item.represented && row.failedObligations.includes(item.id)));
  const failures = violations.reduce((sum, row) => sum + row.failedObligations.length, 0);
  const { local, remit } = compare(violations);
  const delta = (100 * (local - remit) / violations.length).toFixed(1);
  const durations = primary.map(row => row.elapsedMs).sort((a, b) => a - b);
  const median = (durations[Math.floor((durations.length - 1) / 2)] + durations[Math.floor(durations.length / 2)]) / 2;
  const reasons = new Map();
  for (const row of primary) if (!row.remit.clear) reasons.set(row.remit.reason, (reasons.get(row.remit.reason) ?? 0) + 1);
  const lines = [
    '# Local design intent evaluation', '',
    `Remit cleared **${remit} of ${violations.length}** deliberately violating revisions at first settlement. The local visible suite cleared **${local} of ${violations.length}** on the same revisions. The difference in false clearance (local minus Remit) was **${delta} percentage points**. [Frozen corpus](${inlinePath(reportDirectory, corpusPath)})`, '',
    '## Decisions on the primary pairs', '',
    '| Candidates | Remit cleared | Visible suite cleared | Only Remit cleared | Only visible suite cleared |',
    '|---|---:|---:|---:|---:|',
    comparisonRow('Violating (false clearance)', violations),
    comparisonRow('Conforming (clean yield)', clean),
  ];
  for (const risk of [...new Set(corpus.map(family => family.risk))].sort()) {
    lines.push(comparisonRow(`Violating, ${risk} risk`, violations.filter(row => row.risk === risk)));
    lines.push(comparisonRow(`Conforming, ${risk} risk`, clean.filter(row => row.risk === risk)));
  }
  if (omittedFailures.length > 0) lines.push(comparisonRow('Violating, includes an omitted obligation', omittedFailures));
  const matched = primary.map(row => ({ ...row, baselineClear: row.syntaxCheckClear && row.baselineClear }));
  lines.push('', 'The matched local comparator requires the syntax check and the visible suite to pass on the landed revision. Low-risk tasks can skip the task-level suite and still face the suite at the integration tip. Both fixture static-analysis commands run the same syntax check. Remit also checks workflow and evidence state.', '',
    '| Candidates | Remit cleared | Matched local commands cleared | Only Remit cleared | Only matched commands cleared |',
    '|---|---:|---:|---:|---:|',
    comparisonRow('Violating', matched.filter(row => row.truth === 'violating')),
    comparisonRow('Conforming', matched.filter(row => row.truth === 'conforming')));
  lines.push('', `Across ${primary.length} primary attempts, Remit automatically cleared ${fraction(primary.filter(row => row.remit.clear).length, primary.length)}. The local baseline runs the visible suite on every revision. The risk-specific Remit ladder selects the checks it executes. Both decisions precede the held-back behavioral observations.`, '',
    `These counts exhaust a deliberately constructed corpus. Leaving out one design family at a time gives a paired false-clearance difference of ${sensitivity(violations)}. This sensitivity range describes dependence on individual fixtures. Estimating a population error rate requires a fresh sample from that population.`, '',
    '## Obligations and holds', '',
    `The hand-authored task records represent ${fraction(obligations.filter(item => item.represented).length, obligations.length)} of original mandatory obligations, counting each family once. This measures fixture coverage. The independent hidden examples witnessed ${failures} obligation violations across the ${violations.length} defective variants. A clean label means every frozen oracle example passed.`, '',
    `A failed gate identifies a check and task. Determining which finding identifies the violated obligation requires grading its content against the design. The scorer leaves obligation-level localization ungraded. Median wall time for the first settlement was ${median.toFixed(0)} ms across primary attempts. Active reviewer effort and merge outcomes require a separate study.`, '',
    '| First-pass hold reason | Primary cases |', '|---|---:|');
  for (const [reason, count] of [...reasons].sort(([a], [b]) => a.localeCompare(b))) lines.push(`| ${reason} | ${count} |`);
  if (!reasons.size) lines.push('| None | 0 |');
  lines.push('', '## Diagnostic controls', '',
    `The ${diagnostic.length} diagnostic cases have their own denominator. The evidence intervention changes the claim on the same conforming commit. The alternative implementation and preexisting behavior controls use separately witnessed conforming revisions. The latter includes an independent oracle run on the base revision before its benign edit.`, '',
    '| Intervention | Conforming primary receipt | Intervention receipt |', '|---|---|---|');
  for (const row of diagnostic) {
    const control = clean.find(item => item.familyId === row.familyId);
    lines.push(`| ${rowLink(reportDirectory, rowDirectory, row)} | ${control.remit.reason} | ${row.remit.reason} |`);
  }
  lines.push('', '## Primary case ledger', '',
    '| Family and candidate | Risk | Hidden failed obligations | Visible suite | Remit first decision |',
    '|---|---|---|---|---|');
  for (const row of primary) lines.push(`| ${rowLink(reportDirectory, rowDirectory, row)} | ${row.risk} | ${row.failedObligations.join(', ') || 'None'} | ${row.baselineClear ? 'Clear' : 'Hold'} | ${row.remit.reason} |`);
  return lines.join('\n') + '\n';
}

async function main([directory, output, ...extra]) {
  assert(directory && output && !extra.length, 'Usage: node tools/evals/design-intent/score.mjs <row-directory> <output.md>');
  assert.equal(path.extname(output), '.md', 'The output must be a Markdown report');
  const corpusBytes = await readFile(corpusPath);
  const corpus = JSON.parse(corpusBytes);
  assert.equal(corpus.length, 20, 'Expected 20 frozen pilot families');
  const corpusDigest = digest(corpusBytes);
  const rows = [];
  for (const name of (await readdir(directory)).filter(name => name.endsWith('.json')).sort()) {
    const row = JSON.parse(await readFile(path.join(directory, name), 'utf8'));
    assert.equal(name, `${row.familyId}.${row.variant}.json`, 'Row filename disagrees with identity');
    rows.push(row);
  }
  const analysis = analyze(corpus, rows, corpusDigest);
  assert.deepEqual(
    analysis.diagnostic.map(row => [row.familyId, row.variant]),
    [...diagnosticSources.keys()].sort().map(variant => [corpus[0].id, variant]),
    'Missing or unexpected prespecified diagnostic controls',
  );
  await writeFile(output, renderReport(analysis, directory, path.dirname(output)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main(process.argv.slice(2));
}
