/**
 * The event popover of the activity panel: the open event, its link functions and its HTML.
 * The `event` parameter of the query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectWorkspace } from '../store/selectors.js';
import { shownEvents } from './activity.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The number of characters that the Detail field shows, the ellipsis included. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for an event with no detail. */
const NO_DETAIL = 'No details.';

/** Returns the address of a query: each parameter that `skip` does not name, in order, then the extra ones. */
function hrefOf(query, skip, extra = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!skip.includes(name)) params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the event that the popover shows, or `null` when none is open, the store loads or the filter hides it. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const id = query.event;
  if (typeof id !== 'string') return null;
  return shownEvents(state, query).find((event) => event.id === id) ?? null;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  const more = names.length - SERVICE_LIMIT;
  return more > 0 ? `${shown} +${more} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, cut to the limit with an ellipsis. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  if (trimmed.length <= DETAIL_LIMIT) return trimmed;
  return `${trimmed.slice(0, DETAIL_LIMIT - 1).trimEnd()}…`;
}

/** Returns the address that opens an event: each other parameter in order, then the event. */
export function eventHref(query, id) {
  return hrefOf(query, ['event'], [['event', id]]);
}

/** Returns the address that closes the popover: each other parameter in order, with the kind last. */
export function closeHref(query) {
  const extra = Object.hasOwn(query, 'kind') ? [['kind', query.kind]] : [];
  return hrefOf(query, ['event', 'kind'], extra);
}

/** Returns the HTML of one field: a label and a value. The value is HTML. */
function field(label, value) {
  return `<dt>${label}</dt><dd>${value}</dd>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const fields = [
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary((event.services ?? []).map(String)))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
