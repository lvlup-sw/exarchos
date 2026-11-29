/**
 * Content checks on the rehydrate skill source, `content/continuity/skills/rehydrate/SKILL.md`.
 * The skill is read-only: it reads the stored workflow with `exarchos describe` and the capsule with `exarchos capsule`.
 * It reads existence from `workflowExists`, never from a state file on disk, and it names no write.
 * The checks read the Markdown only and run no skill.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { skillPath as resolveSkillPath } from '../../../tools/test-helpers/content-tree.js';

const skillPath = resolveSkillPath('rehydrate');

describe('RehydrateSkill_ReadsOnly', () => {
  const body = readFileSync(skillPath, 'utf-8');

  /** The stored workflow is read with the describe verb and a feature ID. */
  it('reads the workflow with exarchos describe and a featureId', () => {
    expect(body).toMatch(/\{\{EXARCHOS_CLI\}\} describe -f <featureId>/);
  });

  /** The task contexts and the terms are read from the pinned capsule, page by page. */
  it('reads the capsule with exarchos capsule and follows the continuation', () => {
    expect(body).toMatch(/\{\{EXARCHOS_CLI\}\} capsule --stream-id <featureId> --capsule-version/);
    expect(body).toContain('data.continuation');
  });

  /** Existence comes from the event store through `workflowExists`, never from a file on disk. */
  it('reads existence from workflowExists and not from a state file', () => {
    expect(body).toContain('workflowExists');
    expect(body).toMatch(/Never infer existence from a file on disk/);
  });

  /** The skill names no write: neither workflow verb is an instruction of this skill, and no state file is edited. */
  it('names no workflow write of its own', () => {
    expect(body).not.toMatch(/\{\{EXARCHOS_CLI\}\} (?:prepare|settle) --/);
    expect(body).toMatch(/read-only/i);
  });
});
