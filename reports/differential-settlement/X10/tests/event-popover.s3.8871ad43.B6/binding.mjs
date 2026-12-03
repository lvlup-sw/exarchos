/** Check over a domain: where eventHref puts the event parameter in the title link of an event row. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Builds the query object of an input. Names keep the order of the list. */
function queryOf(input) {
  const query = {};
  for (const { name, value } of input.params) query[name] = value;
  return query;
}

/** Each parameter name occurs at most once, because the query is an object. */
export function isValid(input) {
  const names = input.params.map((p) => p.name);
  return new Set(names).size === names.length;
}

/** Calls eventHref of the change and returns the link with its parameters in order. */
export async function observe(root, input) {
  let mod;
  try {
    mod = await import(pathToFileURL(join(root, 'src/dashboard/event-detail.js')).href);
  } catch (error) {
    return { error: `event-detail.js does not load: ${error.message}` };
  }
  if (typeof mod.eventHref !== 'function') return { error: 'eventHref is not exported' };
  const href = await mod.eventHref(queryOf(input), input.id);
  if (typeof href !== 'string') return { error: 'eventHref did not return a string', href: String(href) };
  return { href, entries: href.startsWith('?') ? [...new URLSearchParams(href.slice(1))] : null };
}

/** The event parameter replaces an existing event in place, or comes after the other parameters in query order. */
export function predicate(input, observed) {
  if (!observed || observed.error || !observed.entries) return false;
  const expected = input.params.map(({ name, value }) => [name, name === 'event' ? input.id : value]);
  if (!input.params.some((p) => p.name === 'event')) expected.push(['event', input.id]);
  return JSON.stringify(observed.entries) === JSON.stringify(expected);
}
