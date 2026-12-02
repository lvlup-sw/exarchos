/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows the main facts of that event in the row of the event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field shows before the rest count. */
const SERVICE_LIMIT = 3;

/** The highest number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The character at the end of a detail text that is cut. */
const ELLIPSIS = '…';

/** Returns the filter kind of a query, or `null` for a missing or unknown kind. */
function filterKind(state, query) {
  return selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : null;
}

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * Nothing opens while the store loads, for an id that the store does not hold, or for an event that the filter hides.
 */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  if (typeof query.event !== 'string' || query.event === '') return null;
  const event = selectEvent(state, query.event);
  if (event === null) return null;
  const kind = filterKind(state, query);
  return kind === null || event.kind === kind ? event : null;
}

/** Returns the text of the Services field: the first three names, then the count of the others, or `None`. */
export function serviceSummary(names = []) {
  const list = Array.isArray(names) ? names.map(String) : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/**
 * Returns the text of the Detail field: the detail with no white space at its two ends.
 * A text above 140 characters is cut at the last word that fits and ends with an ellipsis.
 */
export function shortDetail(text = '') {
  const characters = Array.from(String(text ?? '').trim());
  if (characters.length <= DETAIL_LIMIT) return characters.join('');
  const kept = characters.slice(0, DETAIL_LIMIT - 1);
  const atBoundary = /\s/u.test(characters[DETAIL_LIMIT - 1]);
  const lastSpace = kept.findLastIndex((character) => /\s/u.test(character));
  const words = atBoundary || lastSpace <= 0 ? kept : kept.slice(0, lastSpace);
  const clean = words.join('').replace(/[\s,;:.\-–—]+$/u, '');
  return `${clean === '' ? kept.join('').trimEnd() : clean}${ELLIPSIS}`;
}

/** Returns the query text of a list of parameters. */
function queryText(entries) {
  return `?${new URLSearchParams(entries).toString()}`;
}

/** Returns the parameters of a query without the `event` parameter, in their order. */
function otherParams(query) {
  return Object.entries(query).filter(([name]) => name !== 'event');
}

/** Returns the link of the title of an event: each other parameter of the query, then the event. */
export function eventHref(query = {}, id) {
  return queryText([...otherParams(query), ['event', String(id)]]);
}

/** Returns the Close link: each parameter of the query except the event. */
export function closeHref(query = {}) {
  return queryText(otherParams(query));
}

/** Returns the HTML of one field of the field list. `value` is HTML. */
function field(label, value) {
  return `<dt>${escapeHtml(label)}</dt><dd>${value}</dd>`;
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const fields = [
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(event.actor ?? '')),
    field('Services', escapeHtml(serviceSummary(event.services))),
    field('Detail', escapeHtml(shortDetail(event.detail))),
  ].join('');
  const body = `<dl class="dash-event__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({ id: `event-popover-${event.id}`, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
