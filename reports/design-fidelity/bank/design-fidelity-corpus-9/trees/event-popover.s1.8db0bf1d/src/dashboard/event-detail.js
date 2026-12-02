/**
 * The event popover of the activity panel: the main facts of one event, in the row of that event.
 * The `event` parameter of the page query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEventById, selectWorkspace } from '../store/selectors.js';
import { feedDays } from './activity.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the query as a link: each parameter in its order, except those that `skip` names, then the `extra` ones. */
function queryHref(query, skip, extra = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!skip.includes(name)) params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/**
 * Returns the event that the popover shows, or `null`. Nothing opens while the store loads, for an unknown id,
 * or for an event that the active filter hides.
 */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || selectActivityStatus(state) === 'loading') return null;
  const event = selectEventById(state, query.event);
  if (event === undefined) return null;
  return feedDays(state, query).some((day) => day.ids.includes(event.id)) ? event : null;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  return list.length > SERVICE_LIMIT ? `${shown} +${list.length - SERVICE_LIMIT} more` : shown;
}

/** Returns the text of the Detail field: no white space at the ends, and at most 140 characters. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  return trimmed.length > DETAIL_LIMIT ? `${trimmed.slice(0, DETAIL_LIMIT - 1)}…` : trimmed;
}

/** Returns the link of the title of an event: the other parameters of the query, then the event. */
export function eventHref(query, id) {
  return queryHref(query, ['event'], [['event', id]]);
}

/** Returns the Close link: the query without the event. */
export function closeHref(query) {
  return queryHref(query, ['event']);
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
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
    .map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`)
    .join('');
  const actions =
    button({
      content: 'Open event page',
      href: `/events/${encodeURIComponent(event.id)}`,
      variant: 'primary',
      attrs: { 'data-action': 'open-page' },
    }) +
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-event-detail__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
