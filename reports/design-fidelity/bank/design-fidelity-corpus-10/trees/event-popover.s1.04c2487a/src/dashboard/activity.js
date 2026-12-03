/**
 * The activity panel of the dashboard: the events of the workspace by day, with one filter for each kind.
 * A day is a day of the workspace, at its UTC offset.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { button, card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { panelHref } from './panel-links.js';
import { eventHref, openEvent, renderEventPopover } from './event-detail.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The number of events on one page of the feed. */
const PAGE_SIZE = 20;

/** The highest count that a filter shows as a number. */
const COUNT_CAP = 99;

/** Returns the filter of a query: the kind that it names, or `all` for a missing or unknown kind. */
function activeFilter(state, query) {
  return selectKinds(state).some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns the events with the newest one first. Of two events of one time, the one that the store lists later is first. */
function newestFirst(events) {
  return events
    .map((event, index) => ({ event, index }))
    .sort((left, right) => Date.parse(right.event.at) - Date.parse(left.event.at) || right.index - left.index)
    .map((entry) => entry.event);
}

/** Returns the events that the filter of a query shows, with the newest one first. */
function shownEvents(state, query) {
  const filter = activeFilter(state, query);
  return newestFirst(selectEvents(state)).filter((event) => filter === 'all' || event.kind === filter);
}

/** Returns the page of a query: the number that it names, or 1 for a missing or out-of-range number. */
function currentPage(state, query) {
  const page = /^[1-9]\d*$/.test(String(query.page)) ? Number(query.page) : 1;
  return page <= pageCount(state, query) ? page : 1;
}

/** Returns the number of pages of the shown events. An empty feed has one page. */
function pageCount(state, query) {
  return Math.max(1, Math.ceil(shownEvents(state, query).length / PAGE_SIZE));
}

/** Returns the events of the current page, with the newest one first. */
function pageEvents(state, query) {
  const start = (currentPage(state, query) - 1) * PAGE_SIZE;
  return shownEvents(state, query).slice(start, start + PAGE_SIZE);
}

/** Returns the events of the current page in groups of one workspace day, with the newest day first. */
function feedGroups(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const groups = [];
  for (const event of pageEvents(state, query)) {
    const day = dayKey(event.at, utcOffsetMinutes);
    const last = groups.at(-1);
    if (last !== undefined && last.day === day) last.events.push(event);
    else groups.push({ day, title: dayTitle(day, today), events: [event] });
  }
  return groups;
}

/** Returns the days of the feed, each with its day key, its title and the ids of its events. */
export function feedDays(state, query = {}) {
  return feedGroups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the text of a count. A count above the cap shows as the cap with a plus sign. */
function countText(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the address of a filter: each other parameter of the query in its order, then the kind. A filter drops the open event and the page. */
function filterHref(query, id) {
  return panelHref(query, ['kind', 'event', 'page'], id === 'all' ? [] : [['kind', id]]);
}

/** Returns the four filters of the feed. A count reads each event of the store, not only the shown ones. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(state, query);
  const kinds = selectKinds(state).map(({ id, label }) => ({ id, label, count: events.filter((event) => event.kind === id).length }));
  return [{ id: 'all', label: 'All', count: events.length }, ...kinds].map(({ id, label, count }) => ({
    id,
    label,
    count: countText(count),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return shownEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the row of filters. */
function filterRow(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Filter activity">${chips}</nav>`;
}

/** Returns the address of a page of the feed. The first page has no `page` parameter. A page link drops the open event. */
export function pageHref(query, page) {
  return panelHref(query, ['event', 'page'], page > 1 ? [['page', String(page)]] : []);
}

/** Returns the HTML of the Newer and Older links under the feed. A feed of one page has none. */
function pager(state, query) {
  const page = currentPage(state, query);
  const links = [];
  if (page > 1) links.push(button({ content: 'Newer', href: pageHref(query, page - 1), variant: 'quiet', attrs: { 'data-action': 'newer' } }));
  if (page < pageCount(state, query)) links.push(button({ content: 'Older', href: pageHref(query, page + 1), variant: 'quiet', attrs: { 'data-action': 'older' } }));
  return links.length === 0 ? '' : `<nav class="dash-activity__pager" aria-label="Activity pages">${links.join('')}</nav>`;
}

/** Returns the HTML of the row of one event. */
function eventRow(state, query, event, utcOffsetMinutes) {
  const title = `<a class="dash-activity__title" data-part="title" href="${escapeHtml(eventHref(query, event.id))}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta"><span data-part="actor">${escapeHtml(event.actor)}</span> · ${timeTag(event.at, utcOffsetMinutes)}</p>`;
  const open = openEvent(state, query)?.id === event.id;
  const popoverHtml = open ? renderEventPopover(state, query) : '';
  return `<li class="dash-activity__event" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}"${open ? ' data-open="true"' : ''}>${icon(KIND_ICONS[event.kind])}<div class="dash-activity__text">${title}${meta}</div>${popoverHtml}</li>`;
}

/** Returns the HTML of the groups of days. */
function dayGroups(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  return feedGroups(state, query)
    .map(({ day, title, events }) => {
      const rows = events.map((event) => eventRow(state, query, event, utcOffsetMinutes)).join('');
      return `<section class="dash-activity__day" data-day="${day}"><h3 class="dash-activity__heading" data-part="day-title">${escapeHtml(title)}</h3><ol class="dash-activity__events">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the body of the panel for each status of the feed. */
const BODIES = {
  loading: () => `<div class="dash-activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`,
  empty: () => '<p class="dash-activity__message" data-state="empty">No activity yet.</p>',
  'no-match': (state, query) => `${filterRow(state, query)}<p class="dash-activity__message" data-state="no-match">No event matches this filter.</p>`,
  ready: (state, query) => `${filterRow(state, query)}<div class="dash-activity__feed">${dayGroups(state, query)}</div>${pager(state, query)}`,
};

/** Returns the HTML of the activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const body = BODIES[feedStatus(state, query)](state, query);
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
