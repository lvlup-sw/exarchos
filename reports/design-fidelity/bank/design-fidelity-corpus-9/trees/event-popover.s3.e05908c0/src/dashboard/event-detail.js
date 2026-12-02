/**
 * The detail popover of one event of the activity panel.
 * The `event` parameter of the query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEventById, selectKinds, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of a detail text, with the ending mark. */
const DETAIL_LIMIT = 140;

/** The mark at the end of a text that is cut. */
const ELLIPSIS = '…';

/**
 * Returns the event that the popover shows, as the store holds it, or `null`.
 * An unknown id, a loading store and an event that the filter hides give `null`.
 */
export function openEvent(state, query = {}) {
  if (typeof query.event !== 'string' || selectActivityStatus(state) === 'loading') return null;
  const event = selectEventById(state, query.event);
  if (event === undefined) return null;
  const filtered = selectKinds(state).some((kind) => kind.id === query.kind);
  return filtered && event.kind !== query.kind ? null : event;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  const list = (Array.isArray(names) ? names : []).filter((name) => typeof name === 'string' && name.trim() !== '');
  if (list.length === 0) return 'None';
  const text = list.slice(0, SERVICE_LIMIT).join(', ');
  const more = list.length - SERVICE_LIMIT;
  return more > 0 ? `${text} +${more} more` : text;
}

/** Returns the text of the Detail field: no white space at the ends, cut to 140 characters. */
export function shortDetail(text) {
  const characters = Array.from(String(text ?? '').trim());
  if (characters.length === 0) return 'No details.';
  if (characters.length <= DETAIL_LIMIT) return characters.join('');
  return `${characters.slice(0, DETAIL_LIMIT - ELLIPSIS.length).join('')}${ELLIPSIS}`;
}

/** Returns the address of a link: each other parameter of the query in its order, then the event if there is one. */
function linkHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  if (id !== undefined) params.append('event', id);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with that id. */
export function eventHref(query, id) {
  return linkHref(query, id);
}

/** Returns the Close link: the query without the event. */
export function closeHref(query) {
  return linkHref(query);
}

/** Returns the HTML of the popover of the open event, or an empty text when no event is open. */
export function renderEventPopover(state, query = {}) {
  const event = openEvent(state, query);
  if (event === null) return '';
  const { utcOffsetMinutes } = selectWorkspace(state);
  const fields = [
    ['When', stampTag(event.at, utcOffsetMinutes)],
    ['Actor', escapeHtml(event.actor)],
    ['Services', escapeHtml(serviceSummary(event.services))],
    ['Detail', escapeHtml(shortDetail(event.detail))],
  ];
  const list = fields.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join('');
  const body = `<dl class="dash-event-detail__fields" data-part="fields">${list}</dl>`;
  const actions =
    button({ content: 'Open event page', href: `/events/${encodeURIComponent(event.id)}`, variant: 'primary', attrs: { 'data-action': 'open-page' } }) +
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } });
  return popover({ id: `event-popover-${event.id}`, title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
