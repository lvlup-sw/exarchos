/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The page holds the popover of the open event only.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';
import { shownEvents } from './feed-order.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the detail text that the popover shows, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field when an event has no detail text. */
const NO_DETAIL = 'No details.';

/** Returns the open event of the query, as the store holds it, or `null`. A hidden event or an unknown id gives `null`. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  if (typeof query.event !== 'string') return null;
  const event = selectEvents(state).find(({ id }) => id === query.event);
  if (event === undefined) return null;
  const filtered = selectKinds(state).some(({ id }) => id === query.kind);
  return filtered && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names = []) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  const others = names.length - SERVICE_LIMIT;
  return others > 0 ? `${shown} +${others} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters with an ellipsis. */
export function shortDetail(text) {
  const detail = typeof text === 'string' ? text.trim() : '';
  if (detail === '') return NO_DETAIL;
  return detail.length > DETAIL_LIMIT ? `${detail.slice(0, DETAIL_LIMIT - 1)}…` : detail;
}

/** Returns the address of a query without its `event` parameter, as a list of parameters. */
function otherParams(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  return params;
}

/** Returns the link of the title of an event: each other parameter in its order, then the event. */
export function eventHref(query, id) {
  const params = otherParams(query);
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the Close link: each other parameter of the query in its order. */
export function closeHref(query) {
  return `?${otherParams(query).toString()}`;
}

/** Returns the HTML of one field: a label and its value. The value is HTML. */
function field(label, value) {
  return `<dt>${label}</dt><dd>${value}</dd>`;
}

/** Returns the Previous and Next buttons of an event. An end of the shown list has no button for that side. */
function stepButtons(state, query, event) {
  const shown = shownEvents(state, query);
  const index = shown.findIndex(({ id }) => id === event.id);
  const step = (target, label, action) =>
    target === undefined ? [] : [button({ content: label, href: eventHref(query, target.id), variant: 'secondary', attrs: { 'data-action': action } })];
  return [...step(shown[index - 1], 'Previous', 'previous'), ...step(shown[index + 1], 'Next', 'next')];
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
    ...stepButtons(state, query, event),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-activity__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
