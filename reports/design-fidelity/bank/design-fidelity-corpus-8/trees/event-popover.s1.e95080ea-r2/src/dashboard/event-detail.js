/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows the main facts of the event in the row of the event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectKindFilter, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The id of the popover. The page holds one popover at most. */
export const EVENT_POPOVER_ID = 'event-popover';

/** The number of service names that the Services field shows. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the ellipsis of a cut text. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for an event with no detail text. */
const NO_DETAIL = 'No details.';

/** The parameters that a link puts first, in this order. The `event` parameter is always last. */
const LEAD_PARAMS = ['range', 'kind'];

/** The text of the Services field for an event with no service. */
const NO_SERVICE = 'None';

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * Nothing opens while the store loads, for an unknown id, for an unknown kind, or for an event that the kind filter hides.
 */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  if (typeof query.event !== 'string') return null;
  if (query.kind !== undefined && !selectKinds().some(({ id }) => id === query.kind)) return null;
  const event = selectEvent(state, query.event);
  if (event === null) return null;
  const filter = selectKindFilter(query);
  return filter === 'all' || event.kind === filter ? event : null;
}

/** Returns the text of the Services field: the first three names in stored order, then the count of the others. */
export function serviceSummary(names = []) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return NO_SERVICE;
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/**
 * Returns the text of the Detail field. The text loses the white space at its two ends.
 * A text above 140 characters keeps its first 139 characters, then an ellipsis.
 */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  const characters = Array.from(trimmed);
  return characters.length > DETAIL_LIMIT ? `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…` : trimmed;
}

/**
 * Returns the parameters of a query with no `event` parameter.
 * The `range` and `kind` parameters come first, then each other parameter in the order of the query.
 */
function withoutEvent(query) {
  const params = new URLSearchParams();
  for (const name of LEAD_PARAMS) {
    if (Object.hasOwn(query, name)) params.append(name, query[name]);
  }
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event' && !LEAD_PARAMS.includes(name)) params.append(name, value);
  }
  return params;
}

/** Returns the link of the title of an event: `range`, `kind`, each other parameter of the query, then the event. */
export function eventHref(query = {}, id) {
  const params = withoutEvent(query);
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the Close link: `range`, `kind`, then each other parameter of the query, with no event. */
export function closeHref(query = {}) {
  return `?${withoutEvent(query).toString()}`;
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
  return popover({ id: EVENT_POPOVER_ID, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
