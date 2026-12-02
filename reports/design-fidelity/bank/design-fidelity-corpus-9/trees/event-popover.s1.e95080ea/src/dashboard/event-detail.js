/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The page holds the popover of the open event only, in the row of that event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';

/** The id of the dialog of the popover. The page holds one popover at most. */
export const POPOVER_ID = 'event-popover';

/** The number of service names that the Services field shows before the count of the others. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for a missing or blank detail. */
const NO_DETAIL = 'No details.';

/** Returns the parameters of a query as text pairs, with `kind` last and with no `event`. */
function keptParams(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind' && name !== 'event') params.append(name, String(value));
  }
  if (query.kind !== undefined) params.append('kind', String(query.kind));
  return params;
}

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * Nothing opens while the store loads, or for an id that the store does not hold.
 * Nothing opens when the query has a `kind` that is not the kind of the event, also when that kind is not a known kind.
 */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  if (typeof query.event !== 'string' || query.event === '') return null;
  const event = selectEvent(state, query.event);
  if (event === null) return null;
  return query.kind !== undefined && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field: the first three names, then ` +N more` for the others, or `None`. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const others = list.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters with an ellipsis at the end. */
export function shortDetail(text) {
  const characters = Array.from(typeof text === 'string' ? text.trim() : '');
  if (characters.length === 0) return NO_DETAIL;
  if (characters.length <= DETAIL_LIMIT) return characters.join('');
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the link of the title of an event: each other parameter of the query, then `kind`, then `event`. */
export function eventHref(query, id) {
  const params = keptParams(query);
  params.append('event', String(id));
  return `?${params.toString()}`;
}

/** Returns the Close link: each other parameter of the query, with `kind` last and with no `event`. */
export function closeHref(query) {
  return `?${keptParams(query).toString()}`;
}

/** Returns the HTML of one field of the field list. `value` is HTML. */
function field(label, value) {
  return `<dt class="dash-event__label">${label}</dt><dd class="dash-event__value">${value}</dd>`;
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
  const body = `<dl class="dash-event__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: POPOVER_ID, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
