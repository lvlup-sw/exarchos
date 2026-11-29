/**
 * The delegate skill tells the coordinator to read `phaseMove` of the settle receipt, and it names no phase verb.
 * Settlement moves the phase in its commit. A stayed or not-decided move is recovered with another settle or another prepare.
 * The coordinator lands each head on the integration ref before the review and the settle.
 * Each skill text of an implementation-complete edge tells the agent to write `implementation.complete` before the call.
 *
 * Each assertion binds the skill text to a literal pattern. The test reads only the content source.
 * `render:guard` pins `rendered/` to `content/`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

const DELEGATE_SKILL = 'content/delivery/skills/delegate/SKILL.md';
const WORKED_EXAMPLE = 'content/delivery/skills/delegate/references/worked-example.md';
const PHASE_TRANSITIONS = 'content/continuity/skills/checkpoint/references/phase-transitions.md';

/** The track texts of the three implementation-complete edges, each with the edge that it names and its target. */
const IMPLEMENTATION_COMPLETE_TRACKS: readonly { readonly file: string; readonly edge: string; readonly target: string }[] = [
  { file: 'content/remediation/skills/debug/references/hotfix-track.md', edge: '`hotfix-implement → hotfix-validate`', target: 'hotfix-validate' },
  { file: 'content/remediation/skills/debug/references/thorough-track.md', edge: '`debug-implement → debug-validate`', target: 'debug-validate' },
  { file: 'content/remediation/skills/refactor/references/polish-track.md', edge: '`polish-implement → polish-validate`', target: 'polish-validate' },
];

/** The rows of the checkpoint table whose guard is `implementation-complete`. */
const IMPLEMENTATION_COMPLETE_ROWS: readonly string[] = [
  '| `debug-implement` | `debug-validate` | `implementation-complete` |',
  '| `hotfix-implement` | `hotfix-validate` | `implementation-complete` |',
  '| `polish-implement` | `polish-validate` | `implementation-complete` |',
];

function read(file: string): string {
  return readFileSync(join(REPO_ROOT, file), 'utf8');
}

/** The sentences of a text. A sentence ends at a period that a space or a line end follows. */
function sentencesOf(text: string): string[] {
  return text
    .split('\n')
    .flatMap((line) => line.split(/(?<=\.)\s+/))
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

/** The text of the section that starts at a level-two heading, up to the next level-two heading. */
function sectionOf(text: string, heading: string): string {
  const start = text.indexOf(`\n## ${heading}\n`);
  if (start === -1) throw new Error(`no section "## ${heading}"`);
  const next = text.indexOf('\n## ', start + 1);
  return next === -1 ? text.slice(start) : text.slice(start, next);
}

/** The one line of a text that holds a phrase. A missing or a repeated phrase throws. */
function lineWith(text: string, phrase: string): string {
  const lines = text.split('\n').filter((line) => line.includes(phrase));
  if (lines.length !== 1) throw new Error(`expected one line with ${JSON.stringify(phrase)}, found ${lines.length}`);
  return lines[0] ?? '';
}

describe('the delegate skill reads phaseMove from the settle receipt', () => {
  /** The skill reads `phaseMove` of the receipt, and neither the skill nor its worked example calls a phase verb. */
  it('SkillText_TheDelegateSkill_ReadsPhaseMoveAndCallsNoPhaseVerb', () => {
    const skill = read(DELEGATE_SKILL);
    const example = read(WORKED_EXAMPLE);
    expect(skill).toMatch(/Read `phaseMove` of the receipt:/);
    expect(skill).toContain('There is no other phase verb.');
    for (const text of [skill, example]) {
      expect(text).not.toMatch(/action: "transition"/);
      expect(text).not.toMatch(/exarchos_workflow/);
    }
  });

  /** On `stayed` and on `not-decided`, the next step is another settle or another prepare, never a phase move by hand. */
  it('SkillText_TheDelegateSkill_RecoversAStayedMoveWithAnotherSettle', () => {
    const skill = read(DELEGATE_SKILL);
    const stayed = lineWith(skill, '| `stayed` |');
    expect(stayed).toContain('`phaseMove.edges`');
    expect(stayed).toContain('Correct the false facts, then settle a new batch on the same capsule');
    const notDecided = lineWith(skill, '| `not-decided` |');
    expect(notDecided).toContain('settle again or prepare again');
  });

  /** A `PHASE_LEVEL_FAILED` warning is reported to a person, and the skill calls nothing for it. */
  it('SkillText_TheDelegateSkill_ReportsALevelWarning', () => {
    const sentences = sentencesOf(read(DELEGATE_SKILL));
    const level = sentences.filter((sentence) => sentence.includes('`PHASE_LEVEL_FAILED`'));
    expect(level).toHaveLength(1);
    expect(sentences).toContain('Report the warning to a person.');
  });

  /** The coordinator lands each head on the integration ref before the review and the settle. */
  it('SkillText_TheDelegateSkill_LandsBeforeTheReviewAndTheSettle', () => {
    const skill = read(DELEGATE_SKILL);
    const landAt = skill.indexOf('### Land each head on the integration ref');
    const reviewAt = skill.indexOf('## Step 4: Review');
    const settleAt = skill.indexOf('## Step 5: Settle');
    expect(landAt).toBeGreaterThanOrEqual(0);
    expect(reviewAt).toBeGreaterThan(landAt);
    expect(settleAt).toBeGreaterThan(reviewAt);
    expect(skill).not.toMatch(/auto-transitions through `feature\/merge-pending`/);
    const example = read(WORKED_EXAMPLE);
    expect(example.indexOf('## 3. Collect and land')).toBeLessThan(example.indexOf('## 5. Settle'));
    expect(example).not.toMatch(/the merge-pending detour/);
  });
});

describe('each skill text of an implementation-complete edge names the field', () => {
  /** Each track writes `implementation.complete: true` with `update` before it calls `transition`, and the table names the field. */
  it('SkillText_EachImplementationCompleteEdge_NamesTheField', () => {
    for (const track of IMPLEMENTATION_COMPLETE_TRACKS) {
      const paragraph = lineWith(read(track.file), `${track.edge} guard requirements`);
      const writeAt = paragraph.indexOf('write `implementation.complete: true` with `update`');
      const callAt = paragraph.indexOf(`call \`transition\` with \`target: "${track.target}"\``);
      expect(writeAt, track.file).toBeGreaterThanOrEqual(0);
      expect(callAt, track.file).toBeGreaterThan(writeAt);
    }
    const table = read(PHASE_TRANSITIONS);
    for (const row of IMPLEMENTATION_COMPLETE_ROWS) {
      expect(lineWith(table, row)).toBe(`${row} Set \`implementation.complete = true\` |`);
    }
    expect(table).not.toMatch(/`implementation-complete` \| Always passes \|/);
  });
});
