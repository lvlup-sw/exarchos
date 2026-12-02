/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The page holds the popover of the open event only.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field shows before the rest count. */
const SERVICE_LIMIT = 3;

/** The highest number of characters that the Detail field shows. */
const DETAIL_LIMIT = 140;

/** Returns the query parameters with no `event` parameter, in their order. */
function paramsWithoutEvent(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  return params;
}

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || query.event === '') return null;
  if (selectActivityStatus(state) === 'loading') return null;
  const event = selectEvent(state, query.event);
  if (event === null) return null;
  const filter = selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
  return filter === 'all' || event.kind === filter ? event : null;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const rest = list.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/** Returns the text of the Detail field: the trimmed text, with an ellipsis after 139 characters of a longer text. */
export function shortDetail(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return 'No details.';
  const characters = Array.from(trimmed);
  if (characters.length <= DETAIL_LIMIT) return trimmed;
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the link of the title of an event: each other parameter of the query in its order, then `event`. */
export function eventHref(query, id) {
  const params = paramsWithoutEvent(query);
  params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the Close link: the query with no `event` parameter. */
export function closeHref(query) {
  return `?${paramsWithoutEvent(query).toString()}`;
}

/** Returns the HTML of one field of the popover. `value` is HTML. */
function field(label, value) {
  return `<dt class="dash-popover__label">${escapeHtml(label)}</dt><dd class="dash-popover__value">${value}</dd>`;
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
  const body = `<dl class="dash-popover__fields" data-part="fields">${fields}</dl>`;
  const actions = [
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }),
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-popover-${event.id}`,
    title: event.title,
    body,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
