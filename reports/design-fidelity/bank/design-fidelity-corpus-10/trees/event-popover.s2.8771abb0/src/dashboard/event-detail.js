/**
 * The event popover of the activity panel. The `event` parameter of the query names the open event.
 * The popover shows only for an event that the active filter shows.
 */
import { icon } from '#icon-kit';
import { stampTag } from '#time-kit';

import { button, escapeHtml, popover } from '../kit/index.js';
import { feedDays } from './activity.js';
import { selectEvents, selectWorkspace } from '../store/selectors.js';

/** The most service names that the popover lists. */
const SERVICE_LIMIT = 3;

/** The most characters of a detail text. */
const DETAIL_LIMIT = 140;

/** Returns the address of a query without the `event` parameter, plus an optional last one. */
function href(query, extra) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'event') params.append(name, value);
  }
  if (extra !== undefined) params.append('event', extra);
  return `?${params.toString()}`;
}

/** Returns the event that the popover shows, or `null` when the event is unknown or the filter hides it. */
export function openEvent(state, query = {}) {
  const id = query.event;
  if (typeof id !== 'string' || id === '') return null;
  const event = selectEvents(state).find((candidate) => candidate.id === id);
  if (event === undefined) return null;
  return feedDays(state, query).some((day) => day.ids.includes(id)) ? event : null;
}

/** Returns the text of the Services field for a list of service names. */
export function serviceSummary(names) {
  const list = Array.isArray(names) ? names : [];
  if (list.length === 0) return 'None';
  const shown = list.slice(0, SERVICE_LIMIT).join(', ');
  const more = list.length - SERVICE_LIMIT;
  return more > 0 ? `${shown} +${more} more` : shown;
}

/** Returns the text of the Detail field for a detail text. */
export function shortDetail(text) {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (clean === '') return 'No details.';
  const chars = [...clean];
  return chars.length > DETAIL_LIMIT ? `${chars.slice(0, DETAIL_LIMIT - 1).join('')}…` : clean;
}

/** Returns the link of the title of an event: the link that opens it, or the Close link for the open event. */
export function eventHref(query, id) {
  return query?.event === id ? href(query) : href(query, id);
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
  const actor = typeof event.actor === 'string' && event.actor.trim() !== '' ? event.actor : 'Unknown';
  const field = (label, value) => `<dt>${label}</dt><dd>${value}</dd>`;
  const fields = [
    field('When', stampTag(event.at, utcOffsetMinutes)),
    field('Actor', escapeHtml(actor)),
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
    body: `<dl class="dash-event-detail__fields" data-part="fields">${fields}</dl>`,
    actions,
    attrs: { 'data-popover': 'event' },
  });
}
