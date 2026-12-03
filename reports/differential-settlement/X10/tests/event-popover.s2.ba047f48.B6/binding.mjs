/** Checks the decision on eventHref: with no event in the query, the event parameter goes last, after kind. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Returns the query object of an input, with the parameters in input order. */
function queryOf(input) {
  const query = {};
  for (const { name, value } of input.params) query[name] = value;
  return query;
}

/** Returns the link that eventHref gives for the input, or the error of the call. */
export async function observe(root, input) {
  try {
    const mod = await import(pathToFileURL(join(root, 'src/dashboard/event-detail.js')).href);
    return { href: String(mod.eventHref(queryOf(input), input.id)) };
  } catch (error) {
    return { error: String(error && error.message ? error.message : error) };
  }
}

/** Returns true when the link keeps each query parameter and puts event=<id> last, after kind. */
export function predicate(input, observed) {
  if (!observed || typeof observed.href !== 'string' || !observed.href.startsWith('?')) return false;
  const pairs = [...new URLSearchParams(observed.href.slice(1)).entries()];
  if (pairs.length === 0) return false;
  const last = pairs[pairs.length - 1];
  if (last[0] !== 'event' || last[1] !== input.id) return false;
  const rest = pairs.slice(0, -1);
  if (rest.some(([name]) => name === 'event')) return false;
  const expected = Object.entries(queryOf(input)).map(([n, v]) => `${n}=${v}`).sort();
  const actual = rest.map(([n, v]) => `${n}=${v}`).sort();
  return JSON.stringify(expected) === JSON.stringify(actual);
}

/** Returns false for a query that already holds event, because the answer decides only the case with no event. */
export function isValid(input) {
  return Array.isArray(input.params) && input.params.every((p) => p.name !== 'event');
}
