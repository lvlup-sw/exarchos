/**
 * The event popover of the activity panel: the main facts of one event, in the row of that event.
 * The `event` parameter of the page query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEventById, selectWorkspace } from '../store/selectors.js';
import { feedDays } from './activity.js';

/** The number of services that the popover names. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the detail text. */
const DETAIL_LIMIT = 140;

/** Returns the address of a query without the `event` parameter, with an optional open event last. */
function queryHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the event that the popover shows, or `null` when no event is open. */
export function openEvent(state, query = {}) {
  const id = query?.event;
  if (typeof id !== 'string' || selectActivityStatus(state) === 'loading') return null;
  const event = selectEventById(state, id);
  if (event === undefined) return null;
  const shown = feedDays(state, query).some((day) => day.ids.includes(id));
  return shown ? event : null;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const first = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${first} +${rest} more` : first;
}

/** Returns the text of the Detail field for a detail text. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the link of the title of the event with that id. It keeps each other parameter of the query. */
export function eventHref(query, id) {
  return queryHref(query, id);
}

/** Returns the Close link: the query with no `event`. */
export function closeHref(query) {
  return queryHref(query);
}

/** Returns the HTML of one field: a label and its value. `value` is HTML. */
function field(label, value) {
  return `<dt>${escapeHtml(label)}</dt><dd>${value}</dd>`;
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
    id: 'event-popover',
    title: event.title,
    body: `<dl class="dash-activity__fields" data-part="fields">${fields}</dl>`,
    actions: `${open}${close}`,
    attrs: { 'data-popover': 'event' },
  });
}
