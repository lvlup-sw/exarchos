/** The Activity panel of the dashboard: each event of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { attributes, card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** The highest count that a filter shows as a number. */
const COUNT_LIMIT = 99;

/** Returns the kind that a query asks for, or `all` for a missing or unknown kind. */
function activeKind(query = {}) {
  const kind = query?.kind;
  return selectKinds().some((entry) => entry.id === kind) ? kind : 'all';
}

/** Returns the events of the feed for one kind: newest first, and for one time the later stored event first. */
function feedEvents(state, query) {
  const kind = activeKind(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events of the feed in groups of one workspace day, each group with its key, title and events. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const groups = [];
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    let group = groups.find((entry) => entry.day === day);
    if (!group) {
      group = { day, title: dayTitle(day, today), events: [] };
      groups.push(group);
    }
    group.events.push(event);
  }
  return groups.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

/** Returns the link of a filter. It keeps each other parameter of the query in its order and puts `kind` last. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && value !== undefined && value !== null) params.append(name, String(value));
  }
  if (id !== 'all') params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns a count as text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  return dayGroups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const entries = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return entries.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  if (feedEvents(state, query).length === 0) return 'no-match';
  return 'ready';
}

/** Returns the HTML of the filters of the feed. */
function renderFilters(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, count, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Kind">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function renderEvent(event, offset) {
  const glyph = Object.hasOwn(ICONS, event.kind)
    ? `<span class="activity__icon activity__icon--${event.kind}">${icon(ICONS[event.kind])}</span>`
    : '';
  const title = `<a class="activity__title"${attributes({ 'data-part': 'title', href: `/events/${event.id}` })}>${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row"${attributes({ 'data-event': event.id, 'data-kind': event.kind })}>${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function renderDays(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return dayGroups(state, query)
    .map(({ day, title, events }) => {
      const rows = events.map((event) => renderEvent(event, offset)).join('');
      return `<section class="activity__day"${attributes({ 'data-day': day })}><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the body of the panel for one status. */
function panelBody(state, query, status) {
  if (status === 'loading') {
    return `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  }
  if (status === 'empty') return '<p class="activity__message" data-state="empty">No activity yet.</p>';
  if (status === 'no-match') {
    return `${renderFilters(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  }
  return `${renderFilters(state, query)}${renderDays(state, query)}`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const body = panelBody(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
