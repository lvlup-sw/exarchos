/**
 * The detail popover of one event of the activity panel.
 * The `event` parameter of the page query names the open event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvent, selectWorkspace } from '../store/selectors.js';

/** The number of service names that the Services field lists. */
const SERVICE_LIMIT = 3;

/** The longest text of the Detail field, with its ellipsis. */
const DETAIL_LIMIT = 140;

/** The mark at the end of a text that is cut. */
const ELLIPSIS = '…';

/** Returns the event that the popover shows, as the store holds it, or `null`. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) !== 'ready' || typeof query.event !== 'string') return null;
  return selectEvent(state, query.event);
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names = []) {
  if (names.length === 0) return 'None';
  const shown = names.slice(0, SERVICE_LIMIT).join(', ');
  const rest = names.length - SERVICE_LIMIT;
  return rest > 0 ? `${shown} +${rest} more` : shown;
}

/** Returns the text of the Detail field for a detail text. */
export function shortDetail(text = '') {
  const trimmed = String(text ?? '').trim();
  const letters = Array.from(trimmed);
  if (letters.length <= DETAIL_LIMIT) return trimmed;
  return `${letters.slice(0, DETAIL_LIMIT - ELLIPSIS.length).join('').trimEnd()}${ELLIPSIS}`;
}

/** Returns an address that holds each parameter of the query but `event`, then the extra ones. */
function href(query, extra = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  for (const [name, value] of Object.entries(extra)) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the link of the title of the event with this id. */
export function eventHref(query, id) {
  return href(query, { event: id });
}

/** Returns the Close link. */
export function closeHref(query) {
  return href(query);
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
  return popover({ id: 'event-popover', title: event.title, body, actions, attrs: { 'data-popover': 'event' } });
}
