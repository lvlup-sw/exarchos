/**
 * The Activity panel of the dashboard. It shows each event of the workspace in groups of one day,
 * with one filter for each kind of event. The `kind` parameter of the query is the filter.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The id of the filter that shows each event. */
const ALL = 'all';

/** The highest count that a chip shows in full. A larger count shows as this number and a plus sign. */
const COUNT_LIMIT = 99;

/** The icon, the tone and the accessible name of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', tone: 'deploy', label: 'Deploy' },
  alert: { name: 'alert', tone: 'alert', label: 'Alert' },
  note: { name: 'comment', tone: 'note', label: 'Note' },
};

/** Returns the id of the active filter. A kind that is not a known kind gives the filter All. */
function activeFilter(query = {}) {
  const kind = query.kind;
  return selectKinds().some((entry) => entry.id === kind) ? kind : ALL;
}

/** Returns each event of the store, newest first. Of two events with the same time, the one that the store lists later is first. */
function sortedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map((entry) => entry.event);
}

/** Returns the events that the active filter shows, newest first. */
function shownEvents(state, query) {
  const filter = activeFilter(query);
  const events = sortedEvents(state);
  return filter === ALL ? events : events.filter((event) => event.kind === filter);
}

/** Returns a count as a short text. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the address of one filter. It keeps each other parameter of the query and sets or removes `kind`. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name === 'kind' || value === undefined || value === null) continue;
    params.append(name, String(value));
  }
  if (id !== ALL) params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns one entry for each day of the feed, newest day first, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of shownEvents(state, query)) {
    const day = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last && last.day === day) {
      last.ids.push(event.id);
    } else {
      days.push({ day, title: dayTitle(day, today), ids: [event.id] });
    }
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const active = activeFilter(query);
  const events = selectEvents(state);
  const entries = [{ id: ALL, label: 'All', count: events.length }].concat(
    selectKinds().map(({ id, label }) => ({ id, label, count: events.filter((event) => event.kind === id).length })),
  );
  return entries.map(({ id, label, count }) => ({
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

/** Returns the chips of the filters. */
function renderFilters(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the icon of one kind of event. A kind with no icon gives an empty slot of the same size. */
function kindIcon(kind) {
  const entry = Object.hasOwn(KIND_ICONS, kind) ? KIND_ICONS[kind] : null;
  if (entry === null) return '<span class="dash-activity__glyph" aria-hidden="true"></span>';
  return `<span class="dash-activity__glyph dash-activity__glyph--${entry.tone}">${icon(entry.name, { title: entry.label })}</span>`;
}

/** Returns the row of one event. */
function renderRow(event, offset) {
  const title = `<a class="dash-activity__title" data-part="title" href="/events/${escapeHtml(encodeURIComponent(event.id))}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="dash-activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${kindIcon(event.kind)}<div class="dash-activity__text">${title}${meta}</div></li>`;
}

/** Returns the day groups of the feed. */
function renderDays(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => renderRow(byId.get(id), offset)).join('');
      return `<section class="dash-activity__day" data-day="${escapeHtml(day)}"><h3 class="dash-activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="dash-activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the body of the panel for one status. */
function panelBody(state, query, status) {
  if (status === 'loading') {
    return `<div class="dash-activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  }
  if (status === 'empty') return '<p class="dash-activity__message" data-state="empty">No activity yet.</p>';
  if (status === 'no-match') {
    return `${renderFilters(state, query)}<p class="dash-activity__message" data-state="no-match">No event matches this filter.</p>`;
  }
  return `${renderFilters(state, query)}${renderDays(state, query)}`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const body = panelBody(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
