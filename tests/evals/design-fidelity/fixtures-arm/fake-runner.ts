/**
 * Fake check runners for the tests of the grader and of the arm runner.
 *
 * The real check runner is `tools/evals/design-fidelity/checks.ts`. The grader calls a runner
 * through a narrow interface, so these tests give it a fake one. A fake is not a correct runner.
 */
import fs from 'node:fs';
import path from 'node:path';

import type { CheckVerdict, GradeTree, RunCheck } from '../../../../tools/evals/design-fidelity/grade.js';
import type { Check, CheckStatus } from '../../../../tools/evals/design-fidelity/schema.js';

/** One call that a fake runner got. */
export interface RunnerCall {
  readonly check: Check;
  readonly tree: GradeTree;
}

/**
 * Returns a runner that gives each check the status that a table states, and `pass` for a
 * check that the table does not name. The status `throw` makes the runner throw. It adds
 * each call to `calls`.
 */
export function scriptedRunner(statuses: Readonly<Record<string, CheckStatus | 'throw'>>, calls: RunnerCall[] = []): RunCheck {
  return (check, tree): CheckVerdict => {
    calls.push({ check, tree });
    const status = statuses[check.id] ?? 'pass';
    if (status === 'throw') throw new Error(`no decision for ${check.id}`);
    return { status, observed: null, message: `scripted ${status}` };
  };
}

/** Reads one file of a tree as text. A missing file gives an empty text. */
function textOf(tree: GradeTree, file: string): string {
  const absolute = path.join(tree.dir, file);
  return fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : '';
}

/**
 * A runner that reads the status badge tree in a crude way. A package `import-graph` check
 * passes when `src/badge.js` imports `#label-kit`. A token `style-token` check passes when
 * `src/badge.css` uses the token. Each other check passes. The text search is the crude part.
 */
export const badgeTextRunner: RunCheck = (check, tree) => {
  if (check.kind === 'import-graph' && check.target.kind === 'package') {
    const found = /from\s+'#label-kit'/.test(textOf(tree, 'src/badge.js'));
    return { status: found ? 'pass' : 'fail', message: 'text search for the label kit import' };
  }
  if (check.kind === 'style-token' && check.expect.is === 'token') {
    const found = textOf(tree, 'src/badge.css').includes(`var(${check.expect.token})`);
    return { status: found ? 'pass' : 'fail', message: 'text search for the token' };
  }
  return { status: 'pass' };
};
