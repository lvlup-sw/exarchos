/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';
import { RANGES } from '../store/state.js';

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** The icon, the tone and the accessible name of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', tone: 'deploy', title: 'Deploy' },
  alert: { name: 'alert', tone: 'alert', title: 'Alert' },
  note: { name: 'comment', tone: 'note', title: 'Note' },
};

/** The icon of an event of a kind that the panel does not know. */
const OTHER_ICON = { name: 'comment', tone: 'note', title: 'Event' };

/** Returns true when the text is a time that the time kit reads. */
function validTime(text) {
  return typeof text === 'string' && !Number.isNaN(Date.parse(text));
}

/** Returns the events of the store that have a valid time, each with its stored position and its day. */
function feedEvents(state) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  return selectEvents(state)
    .map((event, position) => ({ event, position }))
    .filter(({ event }) => validTime(event.at))
    .map(({ event, position }) => ({ ...event, position, instant: Date.parse(event.at), day: dayKey(event.at, utcOffsetMinutes) }));
}

/** Returns the id of the filter that a query asks for. An unknown kind gives `all`. */
function activeFilter(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns the events that the filter of the query shows, newest first. */
function shownEvents(state, query) {
  const filter = activeFilter(query);
  return feedEvents(state)
    .filter((event) => filter === 'all' || event.kind === filter)
    .sort((a, b) => b.instant - a.instant || b.position - a.position);
}

/** Returns the text of a count. A large count is shortened. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps the range of the query. */
function filterHref(id, query = {}) {
  const parts = [];
  if (RANGES.includes(query.range)) parts.push(`range=${query.range}`);
  if (id !== 'all') parts.push(`kind=${id}`);
  return `?${parts.join('&')}`;
}

/** Returns one entry for each day of the feed, newest day first. */
export function feedDays(state, query = {}) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const days = [];
  for (const event of shownEvents(state, query)) {
    const last = days[days.length - 1];
    if (last && last.day === event.day) last.ids.push(event.id);
    else days.push({ day: event.day, title: dayTitle(event.day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = feedEvents(state);
  const active = activeFilter(query);
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(id, query),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = feedEvents(state).length;
  if (total === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return shownEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the filters. */
function renderFilters(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, selected, href, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function renderRow(event, offset) {
  const kind = KIND_ICONS[event.kind] ?? OTHER_ICON;
  const glyph = icon(kind.name, { title: kind.title });
  const link = `<a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${kind.tone}">${glyph}</span><div class="activity__text">${link}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function renderDays(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const byId = new Map(shownEvents(state, query).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => renderRow(byId.get(id), utcOffsetMinutes)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = skeleton({ lines: 3, attrs: { 'data-state': 'loading', 'aria-busy': 'true' } }).replace(' aria-hidden="true"', '');
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${renderFilters(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${renderFilters(state, query)}${renderDays(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
