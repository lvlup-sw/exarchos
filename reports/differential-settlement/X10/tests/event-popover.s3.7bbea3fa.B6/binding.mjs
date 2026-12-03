import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Builds the query object of one input, with its keys in the stored order of the input. */
function queryOf(input) {
  const query = {};
  const names = input.order === 'kind-first' ? ['kind', 'range'] : ['range', 'kind'];
  for (const name of names) {
    if (input[name] !== null && input[name] !== undefined) query[name] = input[name];
  }
  return query;
}

/** Returns the link of the event title for the query and id of one input. */
export async function observe(root, input) {
  const query = queryOf(input);
  try {
    const mod = await import(pathToFileURL(join(root, 'src/dashboard/event-detail.js')).href);
    const href = mod.eventHref({ ...query }, input.id);
    return { query, href: typeof href === 'string' ? href : null };
  } catch (error) {
    return { query, error: String(error && error.message ? error.message : error) };
  }
}

/** Returns the parameters of a link as a list of name and value pairs, in link order. */
function pairs(href) {
  return [...new URLSearchParams(String(href).replace(/^[^?]*\?/, '')).entries()];
}

/** The answer: each other parameter in its stored order, kind included, then the event parameter last. */
export function predicate(input, observed) {
  if (!observed || typeof observed.href !== 'string') return false;
  const expected = [...Object.entries(queryOf(input)), ['event', input.id]];
  if (JSON.stringify(observed.query) !== JSON.stringify(queryOf(input))) return false;
  return JSON.stringify(pairs(observed.href)) === JSON.stringify(expected);
}

/** Each record of the domain is valid. */
export function isValid(input) {
  return typeof input.id === 'string' && input.id.length > 0;
}
