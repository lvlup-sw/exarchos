/**
 * The event popover of the activity panel: the main facts of one event.
 * The `event` parameter of the query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEventById, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The number of characters that the Detail field shows at most. */
const DETAIL_LIMIT = 140;

/** Returns the event that the query names, or `null` when none is open. Nothing opens while the store loads. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  return typeof query.event === 'string' ? selectEventById(state, query.event) : null;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names) {
  if (names.length === 0) return 'None';
  const listed = names.slice(0, SERVICE_LIMIT).join(', ');
  const more = names.length - SERVICE_LIMIT;
  return more > 0 ? `${listed} +${more} more` : listed;
}

/** Returns the text of the Detail field: the trimmed detail, cut to the limit with an ellipsis. */
export function shortDetail(text) {
  const characters = Array.from(String(text).trim());
  if (characters.length <= DETAIL_LIMIT) return characters.join('');
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the address of a page with the query parameters that are not `event`, in their order, then `event` when given. */
function hrefWith(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with this id. */
export function eventHref(query, id) {
  return hrefWith(query, id);
}

/** Returns the Close link: the query without the event. */
export function closeHref(query) {
  return hrefWith(query);
}

/** Returns the HTML of one label and value pair. The value is HTML that the caller escapes. */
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
    field('Detail', escapeHtml(shortDetail(event.detail ?? ''))),
  ].join('');
  const open = button({
    content: 'Open event page',
    href: `/events/${encodeURIComponent(event.id)}`,
    variant: 'primary',
    attrs: { 'data-action': 'open-page' },
  });
  const close = button({
    content: `${icon('close')}Close`,
    href: closeHref(query),
    variant: 'quiet',
    attrs: { 'data-action': 'close' },
  });
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-event-detail__fields" data-part="fields">${fields}</dl>`,
    actions: open + close,
    attrs: { 'data-popover': 'event' },
  });
}
