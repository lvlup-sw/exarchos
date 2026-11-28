/**
 * Each skill whose workflow changes phase must name the canonical mechanism, and never
 * `action: "update"` with `updates: { phase: ... }`. The runtime rejects a `phase` key in
 * `updates` with `INVALID_INPUT`. The mechanism is the settle: it moves the phase in its commit.
 *
 * The suite reads the skill sources, because each command is a shim that points to its skill.
 * A skill names a transition target as a phase name in prose, so the target check is a
 * word match on the phase name.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

const SKILLS_WITH_PHASE_TRANSITIONS: ReadonlyArray<{
  name: string;
  file: string;
  /** The canonical phase-change mechanism marker the skill must contain. */
  mechanism: RegExp;
  expectedTargets: readonly string[];
}> = [
  /** Prepare walks the plan phase to `implementing`, and the settle of the task walks to `completed`. */
  { name: 'oneshot', file: 'content/delivery/skills/oneshot/SKILL.md', mechanism: /\{\{EXARCHOS_CLI\}\} settle/, expectedTargets: ['implementing', 'completed'] },
  /** The settle of the fix walks the stage path of the track to `completed`. */
  { name: 'debug', file: 'content/remediation/skills/debug/SKILL.md', mechanism: /\{\{EXARCHOS_CLI\}\} settle/, expectedTargets: ['hotfix-implement', 'debug-implement', 'completed'] },
  /** The settle of the task and documentation claims walks the stage path of the track to `completed`. */
  { name: 'refactor', file: 'content/remediation/skills/refactor/SKILL.md', mechanism: /\{\{EXARCHOS_CLI\}\} settle/, expectedTargets: ['polish-implement', 'overhaul-delegate', 'completed'] },
  /** The settle of the two document claims walks `gathering` and `synthesizing` to `completed`. */
  { name: 'discover', file: 'content/design/skills/discover/SKILL.md', mechanism: /\{\{EXARCHOS_CLI\}\} settle/, expectedTargets: ['gathering', 'synthesizing', 'completed'] },
  /**
   * The review skill moves the phase only through the settle of its critic claim. That settle walks
   * review to synthesize to completed, and never to delegate or blocked, so `completed` is the target.
   */
  { name: 'review', file: 'content/review/skills/review/SKILL.md', mechanism: /\{\{EXARCHOS_CLI\}\} settle/, expectedTargets: ['completed'] },
  /** Synthesis starts after the boundary settle, which moved the workflow to completed in its commit. */
  { name: 'synthesize', file: 'content/synthesis/skills/synthesize/SKILL.md', mechanism: /The settle that judges the boundary moves the workflow to `completed`/, expectedTargets: ['completed'] },
];

/** Escape regex metacharacters so dynamic target strings are matched literally. */
function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('command phase-transition canonical pattern (#1370 PR-2 F2; DR-3 fold-in)', () => {
  for (const cmd of SKILLS_WITH_PHASE_TRANSITIONS) {
    /**
     * `[^}]*` keeps the match inside one object literal. A lazy `[\s\S]*?` joins an unrelated
     * `updates: {` to a `phase:` in a later code block, which is a false positive.
     */
    it(`${cmd.name}_PhaseChange_UsesTransitionActionNotUpdatesPhase`, () => {
      const body = fs.readFileSync(path.join(REPO_ROOT, cmd.file), 'utf8');

      expect(
        body,
        `${cmd.name}: must not instruct \`updates: { phase: ... }\` pattern (runtime rejects with INVALID_INPUT)`,
      ).not.toMatch(/updates\s*:\s*\{[^}]*\bphase\s*:/);
    });

    it(`${cmd.name}_PhaseChange_NamesTransitionAction`, () => {
      const body = fs.readFileSync(path.join(REPO_ROOT, cmd.file), 'utf8');
      expect(
        body,
        `${cmd.name}: must document the canonical phase-change mechanism (${cmd.mechanism})`,
      ).toMatch(cmd.mechanism);
    });

    for (const target of cmd.expectedTargets) {
      it(`${cmd.name}_PhaseChange_DocumentsTransitionTo_${target.replace(/-/g, '_')}`, () => {
        const body = fs.readFileSync(path.join(REPO_ROOT, cmd.file), 'utf8');
        expect(
          body,
          `${cmd.name}: must document the transition target phase "${target}"`,
        ).toMatch(new RegExp(`\\b${escapeRegex(target)}\\b`));
      });
    }
  }
});
