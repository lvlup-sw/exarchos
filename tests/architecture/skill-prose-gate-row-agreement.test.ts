/**
 * The outcome table of the delegate skill names each settlement outcome, which outcomes verify, and the next call of each,
 * as the outcome rules state. No passage of `content/` gives a call of the retired kill probe.
 *
 * @oracle-sources: ../../content/delivery/skills/delegate/SKILL.md, ../../src/verbs/settle/adjudicate.ts
 *
 * The model reads the prose, and the code checks the row. No generator joins them: the skills
 * renderer is in `src/install`, which must not import `src/verbs`. The outcome table has a
 * machine-readable shape. This test reads the table and compares it with the outcome rules. It
 * fails when the prose and the code disagree.
 *
 * The test reads only the content source. `render:guard` pins `rendered/` to `content/`.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { SETTLEMENT_OUTCOME_RULES, SETTLEMENT_OUTCOMES } from '../../src/verbs/settle/adjudicate.js';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** The skill whose outcome table the test compares with the outcome rules. */
const DELEGATE_SKILL = 'content/delivery/skills/delegate/SKILL.md';

/** The root of the content source that the census of probe-call passages reads. */
const CONTENT_ROOT = 'content';

/** The content files that still call the retired kill probe. The census reads each file with the passage reader. */
function probeCallCensus(files: ReadonlyMap<string, string>): readonly string[] {
  return [...files]
    .filter(([, markdown]) => probeCallPassages(markdown).length > 0)
    .map(([file]) => `${file} calls the retired check_test_adequacy`);
}

/** The repo-relative paths of the Markdown files under a repo-relative directory, sorted. */
function markdownFilesUnder(directory: string): readonly string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(REPO_ROOT, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) found.push(...markdownFilesUnder(relative));
    else if (entry.isFile() && entry.name.endsWith('.md')) found.push(relative);
  }
  return found.sort();
}

/** The heading row of the outcome table. The rows under it name one outcome each. */
const OUTCOME_TABLE_HEADING = '| Outcome | What settlement verified | Next call |';

/** One row of the outcome table: the outcome, what settlement verified, and the next call. */
const OUTCOME_ROW = /^\| `([a-z][a-z-]*)` \| ([^|]+) \| ([^|]+) \|$/;

/** The next call of an outcome rule as a cell of the table: the rule text, with a capital first letter. */
function nextCallCell(next: string): string {
  return `${next.charAt(0).toUpperCase()}${next.slice(1)}`;
}

/**
 * How the outcome table disagrees with the outcome rules. The table names each outcome once.
 * The verified cell is `Nothing` exactly for an outcome that verifies nothing. The next-call cell is the next call of the rule.
 */
function outcomeTableDisagreements(markdown: string): readonly string[] {
  const lines = markdown.split('\n');
  const heading = lines.indexOf(OUTCOME_TABLE_HEADING);
  if (heading < 0) return ['no outcome table'];
  const rows: RegExpExecArray[] = [];
  for (const line of lines.slice(heading + 2)) {
    const row = OUTCOME_ROW.exec(line);
    if (row === null) break;
    rows.push(row);
  }
  const named = rows.map((row) => row[1] ?? '');
  const problems: string[] = [
    ...SETTLEMENT_OUTCOMES.filter((outcome) => !named.includes(outcome)).map(
      (outcome) => `the outcome table does not name ${outcome}`,
    ),
    ...named
      .filter((outcome) => !SETTLEMENT_OUTCOMES.some((known) => known === outcome))
      .map((outcome) => `the outcome table names ${outcome}, which is not an outcome`),
    ...named
      .filter((outcome, i) => named.indexOf(outcome) !== i)
      .map((outcome) => `the outcome table names ${outcome} more than once`),
  ];
  for (const [, outcome = '', verified = '', next = ''] of rows) {
    const rule = SETTLEMENT_OUTCOMES.find((known) => known === outcome);
    if (rule === undefined) continue;
    const { verifies, next: ruleNext } = SETTLEMENT_OUTCOME_RULES[rule];
    if ((verified === 'Nothing') === verifies) {
      problems.push(`the outcome table says ${outcome} verified "${verified}", and the rule says verifies=${String(verifies)}`);
    }
    if (next !== nextCallCell(ruleNext)) {
      problems.push(`the outcome table gives ${outcome} the next call "${next}", and the rule gives "${nextCallCell(ruleNext)}"`);
    }
  }
  return problems.sort();
}

/** A prose line that tells the reader to run the kill probe. */
const PROBE_CALL_LINE = /^Run `check_test_adequacy`/;

/** A line that opens or closes a fenced block. */
const FENCE = /^\s*```/;

/**
 * The passages that call the kill probe. A passage is a fenced block that holds a `check_test_adequacy` call, or a
 * prose line outside a block that tells the reader to run `check_test_adequacy`.
 */
function probeCallPassages(markdown: string): readonly string[] {
  const passages: string[] = [];
  let block: string[] | undefined;
  for (const line of markdown.split('\n')) {
    if (FENCE.test(line)) {
      if (block === undefined) {
        block = [];
        continue;
      }
      const text = block.join('\n');
      if (text.includes('action: "check_test_adequacy"')) passages.push(text);
      block = undefined;
      continue;
    }
    if (block !== undefined) block.push(line);
    else if (PROBE_CALL_LINE.test(line)) passages.push(line);
  }
  return passages;
}

describe('SkillProse — the outcome table and the retired kill probe', () => {
  /**
   * The test seeds four defects in the outcome table. They are a changed next call, a wrong
   * verified cell, a dropped row, and no table. Each one is named.
   */
  it('SkillProse_SeededOutcomeTableDisagreement_NamesTheOutcome', () => {
    const markdown = readFileSync(join(REPO_ROOT, DELEGATE_SKILL), 'utf8');
    expect(outcomeTableDisagreements(markdown)).toEqual([]);

    const wrongCall = markdown.replace(
      /^(\| `rejected` \| Nothing \|) Settle the correction under a new batchId \|$/m,
      '$1 Prepare, then settle under the new capsule |',
    );
    expect(wrongCall).not.toBe(markdown);
    expect(outcomeTableDisagreements(wrongCall)).toEqual([
      'the outcome table gives rejected the next call "Prepare, then settle under the new capsule", and the rule gives "Settle the correction under a new batchId"',
    ]);

    const wrongVerified = markdown.replace(/^(\| `settled` \|) Each required task is complete (\|)/m, '$1 Nothing $2');
    expect(wrongVerified).not.toBe(markdown);
    expect(outcomeTableDisagreements(wrongVerified)).toEqual([
      'the outcome table says settled verified "Nothing", and the rule says verifies=true',
    ]);

    const dropped = markdown.replace(/^\| `deviation-pending` \| .+ \|\n/m, '');
    expect(dropped).not.toBe(markdown);
    expect(outcomeTableDisagreements(dropped)).toEqual(['the outcome table does not name deviation-pending']);

    const silent = markdown.replace(OUTCOME_TABLE_HEADING, '| Outcome | Next call |');
    expect(outcomeTableDisagreements(silent)).toEqual(['no outcome table']);
  });

  /**
   * The census reads each Markdown file of `content/` with the passage reader of the judge.
   * The kill probe is retired, so no file must hold a call of it. A seeded file produces a finding.
   */
  it('SkillProse_NoContentPassage_CallsTheRetiredKillProbe', () => {
    const files = new Map(
      markdownFilesUnder(CONTENT_ROOT).map((file): [string, string] => [file, readFileSync(join(REPO_ROOT, file), 'utf8')]),
    );
    expect(files.size).toBeGreaterThan(0);
    expect(probeCallCensus(files)).toEqual([]);

    const seeded = new Map(files).set(
      'content/seeded/SKILL.md',
      '```typescript\nexarchos_orchestrate({\n  action: "check_test_adequacy",\n})\n```\n',
    );
    expect(probeCallCensus(seeded)).toEqual(['content/seeded/SKILL.md calls the retired check_test_adequacy']);
  });


});
