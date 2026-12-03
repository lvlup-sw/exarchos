/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The functions here pick the event, build its links and write the HTML of the popover.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The most service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The most characters of a detail, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the address of a query without the parameters in `skip`, with `extra` pairs last. */
function hrefOf(query, skip, extra = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!skip.includes(name)) params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the event that the popover shows, or `null` when none is open or its row is not shown. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvents(state).find((candidate) => candidate.id === query.event);
  if (event === undefined) return null;
  const filtered = selectKinds(state).some((kind) => kind.id === query.kind);
  return filtered && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field: the first three names, then the count of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const more = list.length - SERVICE_LIMIT;
  return more > 0 ? `${shown} +${more} more` : shown;
}

/** Returns the text of the Detail field: trimmed, cut to 140 characters, or a note when it is blank. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the link of the title of an event. The title of the open event links to the Close address. */
export function eventHref(query, id) {
  if (query.event === id) return closeHref(query);
  return hrefOf(query, ['event'], [['event', id]]);
}

/** Returns the Close link: the query without the event. */
export function closeHref(query) {
  return hrefOf(query, ['event']);
}

/** Returns one field of the popover. */
function field(label, valueHtml) {
  return `<dt>${label}</dt><dd>${valueHtml}</dd>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const body = `<dl data-part="fields">${[
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor)),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('')}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: `event-${event.id}`, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
