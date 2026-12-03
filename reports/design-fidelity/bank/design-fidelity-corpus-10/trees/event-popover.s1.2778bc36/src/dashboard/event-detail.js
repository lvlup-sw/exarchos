/**
 * The event popover of the activity panel: the main facts of one event.
 * The `event` parameter of the page query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The most services that the popover names. */
const SERVICE_LIMIT = 3;

/** The most characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** The text of the Detail field for an event with no detail. */
const NO_DETAIL = 'No details.';

/** Returns the kind that the filter of a query shows, or `all`. */
function filterKind(state, query) {
  return selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the event that the popover shows, or `null` when the store loads, holds no such event, or the filter hides it. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const filter = filterKind(state, query);
  const event = selectEvents(state).find((candidate) => candidate.id === query.event);
  if (event === undefined) return null;
  return filter === 'all' || event.kind === filter ? event : null;
}

/** Returns the text of the Services field: the first three names, and the count of the others. */
export function serviceSummary(names = []) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  return names.length > SERVICE_LIMIT ? `${shown} +${names.length - SERVICE_LIMIT} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text cut to 140 characters, or a note for no text. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return NO_DETAIL;
  if (trimmed.length <= DETAIL_LIMIT) return trimmed;
  return `${trimmed.slice(0, DETAIL_LIMIT - 1).trimEnd()}…`;
}

/** Returns the address of a query without its `event` parameter, with each other parameter in order. */
function otherParams(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  return params;
}

/** Returns the link of the title of an event: the query with that event last. */
export function eventHref(query = {}, id) {
  const params = otherParams(query);
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the Close link: the query without the event. */
export function closeHref(query = {}) {
  return `?${otherParams(query).toString()}`;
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
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
