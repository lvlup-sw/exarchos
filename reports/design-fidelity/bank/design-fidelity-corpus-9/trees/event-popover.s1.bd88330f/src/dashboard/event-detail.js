/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows the main facts of that event in its row.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';
import { activeFilter } from './filter.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field. */
const DETAIL_LIMIT = 140;

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  if (typeof query.event !== 'string' || query.event === '') return null;
  const event = selectEvent(state, query.event);
  if (event === null) return null;
  const filter = activeFilter(state, query);
  return filter === 'all' || event.kind === filter ? event : null;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names = []) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, with 140 characters at most. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  const characters = Array.from(trimmed);
  return characters.length > DETAIL_LIMIT ? `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…` : trimmed;
}

/** Returns a query link: each parameter of the query in its order except `event`, then the extra parameters. */
function queryHref(query, extra = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the link of the title of an event: the query with `event` last. */
export function eventHref(query = {}, id) {
  return queryHref(query, [['event', id]]);
}

/** Returns the Close link: the query with no `event`. */
export function closeHref(query = {}) {
  return queryHref(query);
}

/** Returns the HTML of one field of the popover. `value` is HTML. */
function field(label, value) {
  return `<dt class="dash-popover__label">${label}</dt><dd class="dash-popover__value">${value}</dd>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const fields = [
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const body = `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
