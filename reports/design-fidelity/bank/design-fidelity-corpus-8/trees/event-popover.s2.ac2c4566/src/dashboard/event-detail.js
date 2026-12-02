/**
 * The detail popover of one event of the activity panel.
 * A query parameter names the open event, so a link can open the popover.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEventById, selectWorkspace } from '../store/selectors.js';
import { shownEvents } from './feed.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The most characters that the Detail field shows. */
const DETAIL_LIMIT = 140;

/** Returns the event that the popover shows, or `null` when the query opens nothing. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEventById(state, query.event);
  if (event === undefined) return null;
  return shownEvents(state, query).includes(event) ? event : null;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const more = list.length > SERVICE_LIMIT ? ` +${list.length - SERVICE_LIMIT} more` : '';
  return `${list.slice(0, SERVICE_LIMIT).join(', ')}${more}`;
}

/** Returns the text of the Detail field for a detail text. */
export function shortDetail(text) {
  const detail = typeof text === 'string' ? text.trim() : '';
  if (detail === '') return 'No details.';
  return detail.length > DETAIL_LIMIT ? `${detail.slice(0, DETAIL_LIMIT - 1)}…` : detail;
}

/** Returns the address of a query with its parameters in order, without `event`, and with `event` last when an id is given. */
function queryHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with an id. */
export function eventHref(query, id) {
  return queryHref(query, id);
}

/** Returns the Close link. */
export function closeHref(query) {
  return queryHref(query);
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
  ];
  const list = fields.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join('');
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-event-detail__fields" data-part="fields">${list}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
