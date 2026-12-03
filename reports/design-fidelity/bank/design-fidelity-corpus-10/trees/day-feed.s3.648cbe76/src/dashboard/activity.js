/**
 * The Activity panel of the dashboard: each event of the workspace in groups of one day,
 * with one filter for each kind of event. The filter is the `kind` parameter of the query.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** The icon and the style name of each kind of event. A kind that is not here uses the note one. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the events with a valid time, each with its day key and its place in the store. */
function datedEvents(state) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const dated = [];
  selectEvents(state).forEach((event, index) => {
    const instant = Date.parse(event.at);
    if (Number.isNaN(instant)) return;
    dated.push({ ...event, instant, index, day: dayKey(event.at, offset) });
  });
  return dated;
}

/** Returns the kind of the query when it is one of the known kinds, or `all`. */
function activeFilter(query) {
  const kind = query?.kind;
  return selectKinds().some(({ id }) => id === kind) ? kind : 'all';
}

/** Returns a count as text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps each other parameter of the query and adds the kind last. */
function filterHref(query, id) {
  const pairs = Object.entries(query ?? {})
    .filter(([name, value]) => name !== 'kind' && value !== undefined && value !== null)
    .map(([name, value]) => [name, String(value)]);
  if (id !== 'all') pairs.push(['kind', id]);
  const text = pairs.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join('&');
  return `?${text}`;
}

/** Returns the events that the filter of the query shows, newest first. */
function visibleEvents(state, query) {
  const filter = activeFilter(query);
  return datedEvents(state)
    .filter((event) => filter === 'all' || event.kind === filter)
    .sort((a, b) => b.instant - a.instant || b.index - a.index);
}

/** Returns one entry for each day of the feed: the day key, the day title and the event ids. */
export function feedDays(state, query = {}) {
  const today = dayKey(selectNow(state), selectWorkspace(state).utcOffsetMinutes);
  const days = [];
  for (const event of visibleEvents(state, query)) {
    const last = days[days.length - 1];
    if (last && last.day === event.day) last.ids.push(event.id);
    else days.push({ day: event.day, title: dayTitle(event.day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = datedEvents(state);
  const active = activeFilter(query);
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (datedEvents(state).length === 0) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const kind = Object.hasOwn(KIND_ICONS, event.kind) ? event.kind : 'note';
  const glyph = `<span class="activity__icon activity__icon--${kind}">${icon(KIND_ICONS[kind])}</span>`;
  const title = `<a class="activity__title" data-part="title" href="/events/${escapeHtml(encodeURIComponent(event.id))}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the day groups of the feed as HTML. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map();
  for (const event of visibleEvents(state, query)) byId.set(event.id, event);
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the filter chips as HTML. */
function filterBar(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filterBar(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filterBar(state, query)}${dayGroups(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
