/**
 * The event popover of the activity panel: the main facts of one event.
 * The `event` parameter of the query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of services that the Services field names. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the open event. It is null when the store loads, holds no such event, or the filter hides it. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvents(state).find((item) => item.id === query.event);
  if (event === undefined) return null;
  const filtered = selectKinds(state).some((kind) => kind.id === query.kind);
  return filtered && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field: the first three names, then the number of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const more = list.length - SERVICE_LIMIT;
  const text = list.slice(0, SERVICE_LIMIT).join(', ');
  return more > 0 ? `${text} +${more} more` : text;
}

/** Returns the text of the Detail field: trimmed and cut to 140 characters with an ellipsis. */
export function shortDetail(text) {
  const characters = Array.from(typeof text === 'string' ? text.trim() : '');
  if (characters.length === 0) return 'No details.';
  return characters.length > DETAIL_LIMIT ? `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…` : characters.join('');
}

/** Returns the address of a query with the parameters in order, without the `event` parameter unless `id` is given. */
function hrefWith(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of an event. It always opens the event. */
export function eventHref(query, id) {
  return hrefWith(query, id);
}

/** Returns the Close link: the query without the `event` parameter. */
export function closeHref(query) {
  return hrefWith(query);
}

/** Returns the HTML of one field: a label and its value. The value is HTML. */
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
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-event-detail__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
