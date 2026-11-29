import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { skillDir } from '../../../tools/test-helpers/content-tree.js';

/**
 * Reads `<skill>/<rest…>` from the authored `content/` tree, not from a rendered runtime variant.
 * The first segment is a skill name, and `skillDir` finds the domain that owns it.
 */
function readSkillFile(relativePath: string): string {
  const [name, ...rest] = relativePath.split('/');
  return readFileSync(resolve(skillDir(name), ...rest), 'utf-8');
}

/**
 * The decision runbooks of the debug and refactor tracks moved into the skill text.
 * Each skill states its own track rule and cites no runbook, so no Exarchos call selects a track.
 */
describe('Skill coverage — track rules in skill text', () => {
  /** The debug skill selects hotfix only for critical or high urgency with a known root cause. */
  it('SkillCoverage_DebugSkill_StatesTheTrackRule', () => {
    const content = readSkillFile('debug/SKILL.md');
    expect(content).toContain('| `critical` or `high` | yes | hotfix |');
    expect(content).toContain('| `medium` or `low` | either | thorough |');
    expect(content).not.toMatch(/action:\s*"runbook"/);
  });

  /** The hotfix investigation has a time box of 15 minutes that the coordinator measures itself. */
  it('SkillCoverage_DebugSkill_StatesTheInvestigationTimeBox', () => {
    const content = readSkillFile('debug/SKILL.md');
    expect(content).toMatch(/Note the start time of the investigation/);
    expect(content).toMatch(/At 15 minutes, stop/);
  });

  /** The refactor skill selects polish for 5 files or fewer in one top-level module. */
  it('SkillCoverage_RefactorSkill_StatesTheScopeRule', () => {
    const content = readSkillFile('refactor/SKILL.md');
    expect(content).toContain('| Files affected | 5 or fewer | More than 5 |');
    expect(content).toContain('| Top-level modules affected | 1 | More than 1 |');
    expect(content).not.toMatch(/action:\s*"runbook"/);
  });
});
