/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows the main facts of that event in the row of the event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field shows. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The character at the end of a detail text that is cut. */
const ELLIPSIS = '…';

/** Returns the event that the popover shows, as the store holds it, or `null`. Nothing opens while the store loads. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const id = query.event;
  if (typeof id !== 'string' || id === '') return null;
  return selectEvent(state, id);
}

/** Returns the text of the Services field: the first three names, then the number of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const others = list.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/** Returns the text of the Detail field: the text with no white space at its ends, cut to the limit. */
export function shortDetail(text) {
  const trimmed = String(text ?? '').trim();
  if (trimmed.length <= DETAIL_LIMIT) return trimmed;
  return `${trimmed.slice(0, DETAIL_LIMIT - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;
}

/** Returns the address of a query with one change: each other parameter in its order, then the event if one is given. */
function queryHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, String(value));
  }
  if (id !== null) params.append('event', String(id));
  return `?${params.toString()}`;
}

/** Returns the link of the title of an event: the query of the page with that event open. */
export function eventHref(query = {}, id) {
  return queryHref(query, id);
}

/** Returns the Close link: the query of the page with no open event. */
export function closeHref(query = {}) {
  return queryHref(query, null);
}

/** Returns the HTML of one field of the popover. `value` is HTML, and the caller escapes its text. */
function field(label, value) {
  return `<dt class="dash-popover__label">${escapeHtml(label)}</dt><dd class="dash-popover__value">${value}</dd>`;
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
  const body = `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
