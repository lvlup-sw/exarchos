/**
 * The event popover of the activity panel: the main facts of one event, in the row of that event.
 * The `event` parameter of the query names the open event, because the dashboard has no script.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';
import { activeFilter, queryHref } from './feed-query.js';

/** The id of the popover element. A page holds one popover at most. */
const POPOVER_ID = 'event-popover';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The highest number of characters that the Detail field shows. */
const DETAIL_LIMIT = 140;

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * Nothing is open while the store loads, for an unknown id, or for an event that the filter hides.
 */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, query.event);
  if (event === null) return null;
  const filter = activeFilter(state, query);
  return filter === 'all' || event.kind === filter ? event : null;
}

/** Returns the text of the Services field: the first three names, then the number of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  return list.length > SERVICE_LIMIT ? `${shown} +${list.length - SERVICE_LIMIT} more` : shown;
}

/**
 * Returns the text of the Detail field: the detail with no white space at its two ends.
 * A text above the limit ends with `…` at the limit. A character is one code point.
 */
export function shortDetail(text) {
  const detail = text === null || text === undefined ? '' : String(text).trim();
  if (detail === '') return 'No details.';
  const characters = Array.from(detail);
  return characters.length > DETAIL_LIMIT ? `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…` : detail;
}

/** Returns the link of the title of an event: each other parameter of the query in its order, then the event. */
export function eventHref(query = {}, id) {
  return queryHref(query, ['event'], { name: 'event', value: id });
}

/** Returns the Close link: the query with no event. */
export function closeHref(query = {}) {
  return queryHref(query, ['event']);
}

/** Returns the HTML of one field: a `dt` with the label, then a `dd` with the value. `value` is HTML. */
function field(label, value) {
  return `<dt class="dash-event__label">${escapeHtml(label)}</dt><dd class="dash-event__value">${value}</dd>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const fields = [
    field('When', stampTag(event.at, selectWorkspace(state).utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: POPOVER_ID,
    title: event.title,
    body: `<dl class="dash-event__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
