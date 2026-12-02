/**
 * The event popover of the activity panel: the main facts of one event, in the row of that event.
 * The `event` parameter of the query names the open event. The page holds one popover at most.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';
import { activeFilter, queryHref } from './query.js';

/** The id of the popover element. The page holds one popover at most, so one id is sufficient. */
const POPOVER_ID = 'event-popover';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The highest number of characters that the Detail field shows. */
const DETAIL_LIMIT = 140;

/** The text of the Services field for an event with no service. */
const NO_SERVICES = 'None';

/** The text of the Detail field for an event with no detail. */
const NO_DETAIL = 'No details.';

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * Nothing opens while the store loads, for an unknown id, or for an event that the filter hides.
 */
export function openEvent(state, query = {}) {
  if (query.event === undefined || selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, query.event);
  if (event === null) return null;
  const filter = activeFilter(state, query);
  return filter === 'all' || event.kind === filter ? event : null;
}

/**
 * Returns the text of the Services field: the first three names in their order, then the
 * number of the others. A list with no name gives `None`.
 */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return NO_SERVICES;
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const others = list.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/**
 * Returns the text of the Detail field: the detail with no white space at its two ends.
 * A text above the limit keeps one character less than the limit, then `…`.
 * A text that is missing or has only white space gives `No details.`
 */
export function shortDetail(text) {
  const trimmed = text === undefined || text === null ? '' : String(text).trim();
  if (trimmed === '') return NO_DETAIL;
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the link of the title of an event: each other parameter of the query in its order, then the event. */
export function eventHref(query = {}, id) {
  return queryHref(query, ['event'], ['event', id]);
}

/** Returns the Close link: the query with no event. */
export function closeHref(query = {}) {
  return queryHref(query, ['event']);
}

/** Returns the HTML of one field: the label, then the value. `value` is HTML. */
function field(label, value) {
  return `<dt class="dash-activity__label">${escapeHtml(label)}</dt><dd class="dash-activity__value">${value}</dd>`;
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
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: POPOVER_ID,
    title: event.title,
    body: `<dl class="dash-activity__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
