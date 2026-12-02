/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The page holds one popover at most, in the row of its event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';

/** The id of the popover element. */
export const POPOVER_ID = 'event-popover';

/** The number of service names that the Services field shows. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for an event with no detail text. */
const NO_DETAIL = 'No details.';

/** Returns true when the kind of a query does not match an event. An unknown kind matches no event. */
function hiddenByFilter(event, query) {
  return query.kind !== undefined && event.kind !== query.kind;
}

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || query.event === '') return null;
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, query.event);
  if (event === null || hiddenByFilter(event, query)) return null;
  return event;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names = []) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const others = list.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters with an ellipsis. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the parameters of a query in their order, without the `event` parameter. */
function paramsWithoutEvent(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  return params;
}

/** Returns the link of the title of an event: each other parameter of the query in its order, then the event. */
export function eventHref(query = {}, id) {
  const params = paramsWithoutEvent(query);
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the Close link: each parameter of the query in its order, without the event. */
export function closeHref(query = {}) {
  return `?${paramsWithoutEvent(query).toString()}`;
}

/** Returns the HTML of one field of the popover: a label and a value. `value` is HTML. */
function field(label, value) {
  return `<dt class="dash-event__label">${escapeHtml(label)}</dt><dd class="dash-event__value">${value}</dd>`;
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
    button({
      content: escapeHtml('Open event page'),
      href: `/events/${encodeURIComponent(event.id)}`,
      variant: 'primary',
      attrs: { 'data-action': 'open-page' },
    }),
    button({ content: `${icon('close')} ${escapeHtml('Close')}`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: POPOVER_ID, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
