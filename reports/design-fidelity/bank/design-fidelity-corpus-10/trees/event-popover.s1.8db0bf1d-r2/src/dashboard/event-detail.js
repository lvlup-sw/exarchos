/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover lives in the row of its event.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectWorkspace } from '../store/selectors.js';
import { feedDays } from './activity.js';

/** The number of service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The number of characters of the longest detail, with its ending. */
const DETAIL_LIMIT = 140;

/** The text of an event with no detail. */
const NO_DETAIL = 'No details.';

/** Returns the address of a query with no `event` parameter, each other parameter in its order, then the extra ones. */
function hrefWith(query, extra = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'event') params.append(name, value);
  }
  for (const [name, value] of extra) params.append(name, value);
  return `?${params.toString()}`;
}

/** Returns the event that the popover shows, or `null`. The event must be in the feed that the query shows. */
export function openEvent(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return null;
  const found = selectEvents(state).find((event) => event.id === query.event);
  if (found === undefined) return null;
  return feedDays(state, query).some(({ ids }) => ids.includes(found.id)) ? found : null;
}

/** Returns the text of the Services field. */
export function serviceSummary(names) {
  if (names.length === 0) return 'None';
  const listed = names.slice(0, SERVICE_LIMIT).join(', ');
  const others = names.length - SERVICE_LIMIT;
  return others > 0 ? `${listed} +${others} more` : listed;
}

/** Returns the text of the Detail field. */
export function shortDetail(text) {
  const characters = Array.from(String(text).trim());
  if (characters.length === 0) return NO_DETAIL;
  if (characters.length <= DETAIL_LIMIT) return characters.join('');
  return `${characters.slice(0, DETAIL_LIMIT - 1).join('')}…`;
}

/** Returns the link of the title of an event: the query with the `event` parameter last. */
export function eventHref(query, id) {
  return hrefWith(query, [['event', id]]);
}

/** Returns the Close link: the query without the `event` parameter. */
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
    button({ content: `${icon('close')} Close`, href: closeHref(query), variant: 'quiet', attrs: { 'data-action': 'close' } }),
  ].join('');
  return popover({
    id: `event-${event.id}`,
    title: event.title,
    body: `<dl class="dash-event-detail__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
