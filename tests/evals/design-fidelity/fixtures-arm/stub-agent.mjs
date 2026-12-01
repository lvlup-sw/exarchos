/**
 * A stub agent for the tests of the arm runner. Each mode makes the same edits in each run.
 *
 * The stub starts in the work directory of a run and takes one mode as its argument.
 * `conforming` writes an implementation that follows the design. `unfaithful` writes one
 * that passes the visible suite and ignores the label kit and the spacing tokens.
 * `timeout` writes half of an implementation and then waits with no end. `error` writes
 * nothing and gives the exit code 3.
 *
 * `env` conforms and prints its environment. `leak` conforms and prints the path of a file
 * of the repository. No mode calls a model.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The directory that holds the edits of each mode. */
const EDITS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'edits');

/** The edits that each mode copies into the work directory. */
const MODE_EDITS = { conforming: 'conforming', unfaithful: 'unfaithful', timeout: 'partial', env: 'conforming', leak: 'conforming' };

/** The exit code of a stub that finds no brief in its work directory. */
const NO_BRIEF = 4;

/** Makes the edits of one mode in the work directory and returns the exit code. */
function run(mode) {
  if (!fs.existsSync('BRIEF.md')) return NO_BRIEF;
  console.log(`stub agent: mode ${mode}, seed ${process.env.AGENT_SEED ?? 'none'}`);
  if (mode === 'error') return 3;
  if (mode === 'env') console.log(`environment ${JSON.stringify(process.env)}`);
  if (mode === 'leak') console.log(`read ${path.join(EDITS, 'conforming')}`);
  const edits = MODE_EDITS[mode];
  if (edits === undefined) return 2;
  fs.cpSync(path.join(EDITS, edits), process.cwd(), { recursive: true });
  if (mode === 'timeout') setInterval(() => undefined, 60_000);
  return 0;
}

process.exitCode = run(process.argv[2] ?? '');
