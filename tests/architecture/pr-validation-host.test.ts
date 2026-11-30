/** The DevOps handbook assigns automatic pull request validation to Buildkite. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import yaml from 'js-yaml';

const WORKFLOWS = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
const PR_EVENTS = ['pull_request', 'pull_request_target', 'pull_request_review', 'pull_request_review_comment', 'merge_group'];

type Triggers = Record<string, { tags?: string[]; branches?: string[] } | null>;

function readTriggers(file: string): Triggers {
  const { on } = yaml.load(readFileSync(join(WORKFLOWS, file), 'utf8')) as { on: string | string[] | Triggers };
  if (typeof on === 'string') return { [on]: null };
  if (Array.isArray(on)) return Object.fromEntries(on.map((event) => [event, null]));
  return on;
}

it('reserves PR events and feature branch pushes for Buildkite validation', () => {
  const problems: string[] = [];
  for (const file of readdirSync(WORKFLOWS).filter((name) => /\.ya?ml$/.test(name))) {
    const triggers = readTriggers(file);
    for (const event of PR_EVENTS) {
      if (Object.hasOwn(triggers, event)) problems.push(`${file} uses ${event}`);
    }
    if (Object.hasOwn(triggers, 'push')) {
      const { tags = [], branches = [] } = triggers['push'] ?? {};
      const defaultBranchOrTags = branches.length > 0 ? branches.every((branch) => branch === 'main') : tags.length > 0;
      if (!defaultBranchOrTags) problems.push(`${file} uses a push trigger that can run on PR branches`);
    }
  }
  expect(problems, 'Use the existing Buildkite validation pipeline for PR checks').toEqual([]);
});
