/**
 * The event popover of the activity panel.
 * The `event` parameter of the query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectWorkspace } from '../store/selectors.js';
import { feedDays } from './activity.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the detail text that the popover shows at most. */
const DETAIL_LIMIT = 140;

/** Returns the address of a query: each parameter in its order, except the named ones. */
function queryHref(query, skip, extra = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (!skip.includes(name)) params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the event that the query opens, or `null`. Nothing opens while the store loads or when the filter hides the event. */
export function openEvent(state, query = {}) {
  const id = query?.event;
  if (typeof id !== 'string' || selectActivityStatus(state) === 'loading') return null;
  const shown = feedDays(state, query).some((day) => day.ids.includes(id));
  if (!shown) return null;
  return selectEvents(state).find((event) => event.id === id) ?? null;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const text = list.slice(0, SERVICE_LIMIT).join(', ');
  const others = list.length - SERVICE_LIMIT;
  return others > 0 ? `${text} +${others} more` : text;
}

/** Returns the text of the Detail field for a detail text. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the link of the title of the event with that id: the query with `event` last. */
export function eventHref(query, id) {
  return queryHref(query, ['event'], [['event', id]]);
}

/** Returns the Close link: the query with no `event`. */
export function closeHref(query) {
  return queryHref(query, ['event']);
}

/** Returns the HTML of one field: a label and a value. `value` is HTML. */
function field(label, value) {
  return `<dt class="dash-popover__label">${label}</dt><dd class="dash-popover__value">${value}</dd>`;
}

/** Returns the HTML of the popover of the open event, or an empty text. */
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
    button({
      content: 'Open event page',
      href: `/events/${encodeURIComponent(event.id)}`,
      variant: 'primary',
      attrs: { 'data-action': 'open-page' },
    }),
    button({
      content: `${icon('close')} Close`,
      href: closeHref(query),
      variant: 'quiet',
      attrs: { 'data-action': 'close' },
    }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
