/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover reads its data through the selectors of the store.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the event that the query names and the active filter shows, or `null`. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvents(state).find(({ id }) => id === query.event);
  if (event === undefined) return null;
  const filtered = selectKinds(state).some(({ id }) => id === query.kind);
  return filtered && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const more = list.length - SERVICE_LIMIT;
  return more > 0 ? `${shown} +${more} more` : shown;
}

/** Returns the text of the Detail field: trimmed, and cut to 140 characters with a final ellipsis. */
export function shortDetail(text) {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (clean === '') return 'No details.';
  const characters = Array.from(clean);
  if (characters.length <= DETAIL_LIMIT) return clean;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('').trimEnd()}…`;
}

/** Returns the address of a query with the `event` parameter set. */
export function eventHref(query, id) {
  const params = new URLSearchParams();
  let placed = false;
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
    else if (!placed) {
      params.append('event', id);
      placed = true;
    }
  }
  if (!placed) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the address of a query without the `event` parameter. */
export function closeHref(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  return `?${params.toString()}`;
}

/** Returns the HTML of one label and value pair. The value is HTML. */
function field(label, value) {
  return `<dt>${label}</dt><dd>${value}</dd>`;
}

/** Returns the HTML of the popover of the open event, or an empty text. */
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
  const open = button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } });
  const close = button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({
    id: `popover-${event.id}`,
    title: event.title,
    body: `<dl data-part="fields">${fields}</dl>`,
    actions: `${open}${close}`,
    attrs: { 'data-popover': 'event' },
  });
}
