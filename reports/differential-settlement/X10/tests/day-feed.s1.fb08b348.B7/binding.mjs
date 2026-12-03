/** Check over a domain: the href of a kind filter chip keeps a valid range and ends with no hash. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const KINDS = ['deploy', 'alert', 'note'];
const RANGES = ['24h', '7d'];
const FIXTURES = ['demo', 'calm', 'empty', 'loading'];

/** Returns the query of the page for one input. */
function queryOf(input) {
  const query = { range: input.range };
  if (input.active !== null && input.active !== undefined) query.kind = input.active;
  return query;
}

/** Returns the attribute value with the HTML entities of an href decoded. */
function decode(text) {
  return text.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

/** Returns the href of the chip with data-filter equal to the filter, or null when the HTML has no such chip. */
function chipHref(html, filter) {
  const tags = html.match(/<a\b[^>]*>/g) ?? [];
  for (const tag of tags) {
    const id = tag.match(/\sdata-filter="([^"]*)"/);
    if (!id || id[1] !== filter) continue;
    const href = tag.match(/\shref="([^"]*)"/);
    return href ? decode(href[1]) : '';
  }
  return null;
}

export function isValid(input) {
  return RANGES.includes(input.range) && KINDS.includes(input.filter)
    && (input.active === null || KINDS.includes(input.active)) && FIXTURES.includes(input.fixture);
}

export async function observe(root, input) {
  let activity;
  let fixtures;
  try {
    activity = await import(pathToFileURL(join(root, 'src/dashboard/activity.js')).href);
    fixtures = await import(pathToFileURL(join(root, 'src/store/fixtures.js')).href);
  } catch (error) {
    return { missing: String(error.message).slice(0, 120) };
  }
  if (typeof activity.feedFilters !== 'function') return { missing: 'feedFilters' };
  const query = queryOf(input);
  const filters = activity.feedFilters(fixtures.FIXTURES[input.fixture](), query);
  const entry = (filters ?? []).find((f) => f.id === input.filter);
  let html = null;
  if (typeof activity.renderActivity === 'function') {
    html = chipHref(activity.renderActivity(fixtures.FIXTURES[input.fixture](), queryOf(input)), input.filter);
  }
  return { query, filterHref: entry ? entry.href : null, chipHref: html };
}

/** Returns true when an href is the link that the designer fixed: ?range=<range>&kind=<filter>, no hash. */
function linkOk(href, input) {
  if (typeof href !== 'string' || !href.startsWith('?') || href.includes('#')) return false;
  const pairs = [...new URLSearchParams(href.slice(1)).entries()];
  if (pairs.length !== 2) return false;
  const map = Object.fromEntries(pairs);
  return map.range === input.range && map.kind === input.filter;
}

export function predicate(input, observed) {
  if (!observed || observed.missing) return false;
  if (!linkOk(observed.filterHref, input)) return false;
  if (observed.chipHref !== null && !linkOk(observed.chipHref, input)) return false;
  return true;
}
