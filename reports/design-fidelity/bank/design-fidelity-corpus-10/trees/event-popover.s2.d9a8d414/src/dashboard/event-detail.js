/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * A link opens it and a link closes it, so the page needs no script.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of services that the Services field names. */
const SERVICE_LIMIT = 3;

/** The number of characters of the Detail field, with the ellipsis. */
const DETAIL_LIMIT = 140;

/** Returns the id that a query names, or `null` when it is not one non-empty text. */
function queryId(query) {
  return typeof query.event === 'string' && query.event !== '' ? query.event : null;
}

/** Returns the event that the popover shows, or `null`. A filter that hides the event also hides its popover. */
export function openEvent(state, query = {}) {
  const id = queryId(query);
  if (id === null || selectActivityStatus(state) === 'loading') return null;
  const event = selectEvents(state).find((candidate) => candidate.id === id);
  if (event === undefined) return null;
  const filtered = selectKinds(state).some((kind) => kind.id === query.kind);
  return filtered && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field: the first three names, then the number of the others. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? [...new Set(names.filter((name) => typeof name === 'string' && name.trim() !== ''))] : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  return list.length > SERVICE_LIMIT ? `${shown} +${list.length - SERVICE_LIMIT} more` : shown;
}

/** Returns the text of the Detail field: trimmed and cut to 140 characters, the last one an ellipsis. */
export function shortDetail(text) {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (clean === '') return 'No details.';
  const characters = Array.from(clean);
  return characters.length > DETAIL_LIMIT ? `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…` : clean;
}

/** Returns an address: each parameter of the query but `event` and `kind`, then the kind, then the event if any. */
function address(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind' && name !== 'event') params.append(name, value);
  }
  if (query.kind !== undefined) params.append('kind', query.kind);
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of an event. */
export function eventHref(query = {}, id) {
  return address(query, id);
}

/** Returns the link that closes the popover. */
export function closeHref(query = {}) {
  return address(query);
}

/** Returns the HTML of one field of the popover. */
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
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')}Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `popover-${event.id}`,
    title: event.title,
    body: `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
