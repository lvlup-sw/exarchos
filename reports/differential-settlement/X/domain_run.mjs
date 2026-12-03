/**
 * Runs one test over a domain on one project tree. It makes no model call.
 *
 * usage: node domain_run.mjs <binding.mjs> <cases.json> <root of the tree>
 *
 * The binding gives observe(root, input) and predicate(input, observed), and it can give isValid(input).
 * The script prints one JSON line last: the outcome and the observation of each case.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [bindingPath, casesPath, root] = process.argv.slice(2);
const short = (error) => String((error && error.message) || error).slice(0, 300);

async function main() {
  let binding;
  let cases;
  try {
    binding = await import(pathToFileURL(bindingPath).href);
    cases = JSON.parse(readFileSync(casesPath, 'utf8'));
    if (typeof binding.observe !== 'function' || typeof binding.predicate !== 'function') throw new Error('the binding needs observe and predicate');
    if (!Array.isArray(cases)) throw new Error('cases.json is not a list');
  } catch (error) {
    return { load: short(error), rows: [] };
  }
  const rows = [];
  for (const input of cases) {
    const row = { input };
    try {
      if (typeof binding.isValid === 'function' && !(await binding.isValid(input))) {
        row.outcome = 'invalid';
      } else {
        const observed = await binding.observe(root, input);
        row.observed = observed === undefined ? null : observed;
        row.outcome = (await binding.predicate(input, observed)) === true ? 'pass' : 'fail';
      }
    } catch (error) {
      row.outcome = 'error';
      row.message = short(error);
    }
    rows.push(row);
  }
  return { rows };
}

const result = await main();
console.log(`\n${JSON.stringify(result)}`);
