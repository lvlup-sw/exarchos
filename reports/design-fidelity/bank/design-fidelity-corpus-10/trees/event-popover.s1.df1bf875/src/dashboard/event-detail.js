/**
 * The event popover of the activity panel.
 * The `event` parameter of the query names the open event, so a link can open it.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectWorkspace } from '../store/selectors.js';
import { feedDays } from './activity.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The highest length of the detail text, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the detail field when the event has no detail text. */
const NO_DETAIL = 'No details.';

/** Returns the event that the popover shows, or `null`. A hidden, unknown or loading event gives `null`. */
export function openEvent(state, query = {}) {
  const id = query.event;
  if (typeof id !== 'string' || selectActivityStatus(state) === 'loading') return null;
  const shown = feedDays(state, query).some((day) => day.ids.includes(id));
  return shown ? (selectEvents(state).find((event) => event.id === id) ?? null) : null;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names = []) {
  if (names.length === 0) return 'None';
  const listed = names.slice(0, SERVICE_LIMIT).join(', ');
  return names.length > SERVICE_LIMIT ? `${listed} +${names.length - SERVICE_LIMIT} more` : listed;
}

/** Returns the text of the Detail field. A long text is cut to 140 characters with the ellipsis. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  return trimmed.length > DETAIL_LIMIT ? `${trimmed.slice(0, DETAIL_LIMIT - 1)}…` : trimmed;
}

/** Returns the address of a query without the `event` parameter, with an optional event added last. */
function hrefWith(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of an event: each other parameter in order, then the event. */
export function eventHref(query, id) {
  return hrefWith(query, id);
}

/** Returns the Close link: each other parameter of the query in order. */
export function closeHref(query) {
  return hrefWith(query);
}

/** Returns the HTML of the popover of the open event, or an empty text. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const field = (label, value) => `<dt>${label}</dt><dd>${value}</dd>`;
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
    id: `event-${event.id}`,
    title: event.title,
    body: `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
