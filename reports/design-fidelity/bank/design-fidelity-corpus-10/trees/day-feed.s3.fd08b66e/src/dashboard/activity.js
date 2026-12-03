/** The Activity panel of the dashboard: the events of the workspace in day groups, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The count from which a filter shows `99+`. */
const COUNT_LIMIT = 99;

/** The icon and the tone class of each kind of event. */
const KIND_LOOKS = {
  deploy: { name: 'rocket', tone: 'success' },
  alert: { name: 'alert', tone: 'danger' },
  note: { name: 'comment', tone: 'muted' },
};

/** Returns the kind of the query when it is a known kind, or `all`. */
function activeKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : 'all';
}

/** Returns true when a text is an ISO time that the time kit reads. */
function validTime(text) {
  return !Number.isNaN(Date.parse(text));
}

/** Returns each event with a valid time, the newest first. On equal times the later stored event is first. */
function sortedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => validTime(event.at))
    .sort((a, b) => Date.parse(b.event.at) - Date.parse(a.event.at) || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events that the filter of the query shows. */
function shownEvents(state, query) {
  const kind = activeKind(query);
  return sortedEvents(state).filter((event) => kind === 'all' || event.kind === kind);
}

/** Returns one entry for each day of the feed: the day key, the day title and the event ids. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of shownEvents(state, query)) {
    const day = dayKey(event.at, offset);
    let entry = days.at(-1);
    if (entry === undefined || entry.day !== day) {
      entry = { day, title: dayTitle(day, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
  }
  return days;
}

/** Returns a count as text. A count above the limit is shortened. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps the other parameters of the query. The All filter has no kind. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name !== 'kind' && typeof value === 'string') params.set(name, value);
  }
  if (id !== 'all') params.set('kind', id);
  return `?${params.toString()}`;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  return [{ id: 'all', label: 'All' }, ...selectKinds()].map(({ id, label }) => ({
    id,
    label,
    count: countText(id === 'all' ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const events = selectEvents(state);
  if (selectActivityStatus(state) === 'loading' && events.length === 0) return 'loading';
  if (events.length === 0) return 'empty';
  return shownEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const look = KIND_LOOKS[event.kind];
  const glyph = look ? `<span class="activity__icon activity__icon--${look.tone}">${icon(look.name)}</span>` : '';
  const id = escapeHtml(event.id);
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the day groups. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filtersHtml(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filtersHtml(state, query)}${daysHtml(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
