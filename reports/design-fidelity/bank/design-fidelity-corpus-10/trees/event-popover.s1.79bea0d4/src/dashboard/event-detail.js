/**
 * The event popover of the activity panel: the main facts of one event, open by the `event` parameter of the query.
 * The popover shows only an event that the feed shows with the active filter.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectEvents, selectWorkspace } from '../store/selectors.js';
import { feedStatus, feedDays } from './activity.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The longest text of the Detail field, with the ellipsis of a cut text. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for a missing detail. */
const NO_DETAIL = 'No details.';

/** The text of the Services field for an event with no service. */
const NO_SERVICES = 'None';

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || feedStatus(state, query) !== 'ready') return null;
  const shown = feedDays(state, query).some((day) => day.ids.includes(query.event));
  if (!shown) return null;
  return selectEvents(state).find((event) => event.id === query.event) ?? null;
}

/** Returns the text of the Services field: the first three names, and the count of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return NO_SERVICES;
  const text = list.slice(0, SERVICE_LIMIT).join(', ');
  const more = list.length - SERVICE_LIMIT;
  return more > 0 ? `${text} +${more} more` : text;
}

/** Returns the text of the Detail field: the trimmed text, cut to 140 characters in all. */
export function shortDetail(text) {
  const detail = typeof text === 'string' ? text.trim() : '';
  if (detail === '') return NO_DETAIL;
  return detail.length > DETAIL_LIMIT ? `${detail.slice(0, DETAIL_LIMIT - 1)}…` : detail;
}

/** Returns the address of a query without the `event` parameter, with the other parameters in order, and then the event if given. */
function queryHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with that id. */
export function eventHref(query, id) {
  return queryHref(query, id);
}

/** Returns the Close link: the query without the event. */
export function closeHref(query) {
  return queryHref(query);
}

/** Returns the HTML of one field of the popover. */
function field(label, valueHtml) {
  return `<dt>${label}</dt><dd>${valueHtml}</dd>`;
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
    id: 'event-popover',
    title: event.title,
    body: `<dl class="dash-activity__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
