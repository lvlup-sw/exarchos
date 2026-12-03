/**
 * The event popover of the activity panel: the main facts of one event, open in the row of the event.
 * The `event` parameter of the page query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEventById, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The highest length of the Detail field, with the ellipsis of a cut text. */
const DETAIL_LIMIT = 140;

/** Returns the address of a page with the parameters of a query, in their order. */
function queryHref(entries) {
  const params = new URLSearchParams();
  for (const [name, value] of entries) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns true when the filter of the query hides the event. */
function hiddenByFilter(state, query, event) {
  return selectKinds(state).some((kind) => kind.id === query.kind) && event.kind !== query.kind;
}

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || selectActivityStatus(state) === 'loading') return null;
  const event = selectEventById(state, query.event);
  if (event === undefined || hiddenByFilter(state, query, event)) return null;
  return event;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names = []) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  return names.length > SERVICE_LIMIT ? `${shown} +${names.length - SERVICE_LIMIT} more` : shown;
}

/** Returns the text of the Detail field: the trimmed detail, cut to 140 characters with an ellipsis. */
export function shortDetail(text) {
  const detail = typeof text === 'string' ? text.trim() : '';
  if (detail === '') return 'No details.';
  return detail.length > DETAIL_LIMIT ? `${detail.slice(0, DETAIL_LIMIT - 1)}…` : detail;
}

/** Returns the link of the title of an event: the query with the `event` parameter set to the id. */
export function eventHref(query = {}, id) {
  const others = Object.entries(query).filter(([name]) => name !== 'event');
  return queryHref([...others, ['event', id]]);
}

/** Returns the Close link: the query without the `event` parameter. */
export function closeHref(query = {}) {
  return queryHref(Object.entries(query).filter(([name]) => name !== 'event'));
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
    body: `<dl class="dash-activity__fields" data-part="fields">${list}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
