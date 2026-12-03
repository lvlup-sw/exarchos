/**
 * The event popover of the activity panel: the main facts of one event, in the row of the event.
 * The `event` parameter of the query names the open event, so a link can open it.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The highest length of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the event that the popover shows, as the store holds it, or `null`. Nothing opens while the store loads. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading' || typeof query.event !== 'string') return null;
  return selectEvents(state).find((event) => event.id === query.event) ?? null;
}

/** Returns the text of the Services field: the first three names, then the number of the others. */
export function serviceSummary(names) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  return names.length > SERVICE_LIMIT ? `${shown} +${names.length - SERVICE_LIMIT} more` : shown;
}

/** Returns the text of the Detail field: the detail with no white space at its ends, cut to the limit. */
export function shortDetail(text) {
  const characters = Array.from(String(text ?? '').trim());
  if (characters.length <= DETAIL_LIMIT) return characters.join('');
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('').trimEnd()}…`;
}

/** Returns the address of a query without its `event` parameter, and with the event of `id` when it is given. */
function queryHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with that id. It opens the popover of the event. */
export function eventHref(query, id) {
  return queryHref(query, id);
}

/** Returns the Close link: the query with no `event` parameter. */
export function closeHref(query) {
  return queryHref(query);
}

/** Returns one field of the list: a label and a value. `value` is HTML. */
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
    field('Services', escapeHtml(serviceSummary(event.services ?? []))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-activity__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
