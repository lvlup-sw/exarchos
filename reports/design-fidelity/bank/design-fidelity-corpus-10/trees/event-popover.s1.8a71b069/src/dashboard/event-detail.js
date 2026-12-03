/** The event popover of the activity panel: the main facts of one event, open through the `event` parameter of the query. */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';
import { activeFilter } from './feed-filter.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the ellipsis of a cut text. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for a missing or empty detail. */
const NO_DETAIL = 'No details.';

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading' || typeof query.event !== 'string') return null;
  const event = selectEvent(state, query.event);
  if (event === undefined) return null;
  const filter = activeFilter(state, query);
  return filter === 'all' || event.kind === filter ? event : null;
}

/** Returns the text of the Services field: the first three names, then ` +N more` for the others, or `None`. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  return list.length > SERVICE_LIMIT ? `${shown} +${list.length - SERVICE_LIMIT} more` : shown;
}

/** Returns the text of the Detail field: the trimmed detail cut to 140 characters, or `No details.`. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  const characters = Array.from(trimmed);
  return characters.length > DETAIL_LIMIT ? `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…` : trimmed;
}

/** Returns an address from the parameters of a query: the given ones, then the kind last. */
function href(query, drop, extra) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind' && !drop.includes(name)) params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  if (query.kind !== undefined) params.append('kind', query.kind);
  return `?${params.toString()}`;
}

/** Returns the link of the title of an event: it opens that event and keeps each other parameter. */
export function eventHref(query, id) {
  return href(query, ['event'], [['event', id]]);
}

/** Returns the Close link: the query without the `event` parameter. */
export function closeHref(query) {
  return href(query, ['event'], []);
}

/** Returns the HTML of the popover of the open event, or an empty text. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const fields = [
    ['When', stampTag(event.at, utcOffsetMinutes)],
    ['Actor', escapeHtml(event.actor)],
    ['Services', escapeHtml(serviceSummary(event.services))],
    ['Detail', escapeHtml(shortDetail(event.detail))],
  ]
    .map(([label, value]) => `<dt class="dash-popover__label">${label}</dt><dd class="dash-popover__value">${value}</dd>`)
    .join('');
  const body = `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`;
  const actions =
    button({
      content: 'Open event page',
      href: `/events/${encodeURIComponent(event.id)}`,
      variant: 'primary',
      attrs: { 'data-action': 'open-page' },
    }) +
    button({
      content: `${icon('close')} Close`,
      href: closeHref(query),
      variant: 'quiet',
      attrs: { 'data-action': 'close' },
    });
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
