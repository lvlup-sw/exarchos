/**
 * The event popover of the activity panel: the main facts of one event.
 * The `event` parameter of the page query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the detail text, with the cut mark. */
const DETAIL_LIMIT = 140;

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || selectActivityStatus(state) === 'loading') return null;
  return selectEvents(state).find((event) => event.id === query.event) ?? null;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  if (names.length === 0) return 'None';
  const listed = names.slice(0, SERVICE_LIMIT).join(', ');
  const others = names.length - SERVICE_LIMIT;
  return others > 0 ? `${listed} +${others} more` : listed;
}

/** Returns the text of the Detail field: the detail with no white space at its ends, cut to the limit. */
export function shortDetail(text) {
  const trimmed = String(text).trim();
  return trimmed.length > DETAIL_LIMIT ? `${trimmed.slice(0, DETAIL_LIMIT - 1)}…` : trimmed;
}

/** Returns an address of the page with the parameters of a query, in order, and the kind last. */
function pageHref(query, extra = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind' && name !== 'event') params.append(name, value);
  }
  for (const [name, value] of Object.entries(extra)) params.append(name, value);
  if (query.kind !== undefined) params.append('kind', query.kind);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with that id. */
export function eventHref(query, id) {
  return pageHref(query, { event: id });
}

/** Returns the Close link: the query with no `event` parameter. */
export function closeHref(query) {
  return pageHref(query);
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const field = (label, value) => `<dt class="dash-popover__label">${label}</dt><dd class="dash-popover__value">${value}</dd>`;
  const fields = [
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
