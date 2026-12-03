/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows in the row of its event, and a link opens or closes it.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of a detail, with the final ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for an event with no detail. */
const NO_DETAIL = 'No details.';

/** Returns the address of a query with no `event` parameter, and with the open event last when `id` is given. */
function queryHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the event that the popover shows, or `null`. The filter of the query and the status of the store apply. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const id = query.event;
  if (typeof id !== 'string') return null;
  const filter = selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
  return selectEvents(state).find((event) => event.id === id && (filter === 'all' || event.kind === filter)) ?? null;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const more = list.length - SERVICE_LIMIT;
  return more > 0 ? `${shown} +${more} more` : shown;
}

/** Returns the text of the Detail field: the trimmed detail, cut to the limit with a final ellipsis. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  return trimmed.length > DETAIL_LIMIT ? `${trimmed.slice(0, DETAIL_LIMIT - 1)}…` : trimmed;
}

/** Returns the link of the title of an event: the query with the event last. */
export function eventHref(query, id) {
  return queryHref(query, id);
}

/** Returns the Close link: the query with no event. */
export function closeHref(query) {
  return queryHref(query);
}

/** Returns the HTML of the list of fields of an event. */
function fieldList(event, utcOffsetMinutes) {
  const fields = [
    ['When', stampTag(event.at, utcOffsetMinutes)],
    ['Actor', escapeHtml(event.actor)],
    ['Services', escapeHtml(serviceSummary(event.services))],
    ['Detail', escapeHtml(shortDetail(event.detail))],
  ];
  const items = fields.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join('');
  return `<dl class="dash-popover__fields" data-part="fields">${items}</dl>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const open = button({
    content: 'Open event page',
    href: `/events/${encodeURIComponent(event.id)}`,
    variant: 'primary',
    attrs: { 'data-action': 'open-page' },
  });
  const close = button({
    content: `${icon('close')} Close`,
    href: closeHref(query),
    variant: 'quiet',
    attrs: { 'data-action': 'close' },
  });
  return popover({
    id: `event-${event.id}`,
    title: event.title,
    body: fieldList(event, utcOffsetMinutes),
    actions: `${open}${close}`,
    attrs: { 'data-popover': 'event', class: 'dash-popover' },
  });
}
