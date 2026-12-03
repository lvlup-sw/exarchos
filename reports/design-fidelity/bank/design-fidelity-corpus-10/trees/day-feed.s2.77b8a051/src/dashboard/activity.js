/** The Activity panel of the dashboard: the events of the workspace in day groups, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The largest count that a chip shows in full. */
const COUNT_LIMIT = 99;

/** The icon of each kind of event. */
const ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the id of the filter that a query asks for. An unknown kind gives `all`. */
function activeKind(query) {
  const kind = query?.kind;
  return selectKinds().some((entry) => entry.id === kind) ? kind : 'all';
}

/** Returns a count as the text of a chip. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events of the state with the newest first. Events of one time keep the later stored one first. */
function sortedEvents(state) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at), day: dayKey(event.at, offset) }))
    .sort((a, b) => b.time - a.time || b.index - a.index);
}

/** Returns the sorted events that the filter of the query shows. */
function shownEvents(state, query) {
  const kind = activeKind(query);
  return sortedEvents(state).filter(({ event }) => kind === 'all' || event.kind === kind);
}

/** Returns one entry for each day of the feed: the day key, the day title and the event ids. */
export function feedDays(state, query = {}) {
  const today = dayKey(selectNow(state), selectWorkspace(state).utcOffsetMinutes);
  const days = [];
  for (const { event, day } of shownEvents(state, query)) {
    if (days.length === 0 || days[days.length - 1].day !== day) days.push({ day, title: dayTitle(day, today), ids: [] });
    days[days.length - 1].ids.push(event.id);
  }
  return days;
}

/** Returns the href of a filter. It keeps the other parameters of the query and sets the kind. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && value !== undefined && value !== null) params.set(name, String(value));
  }
  if (id !== 'all') params.set('kind', id);
  return `?${params.toString()}`;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const entries = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return entries.map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    return { id, label, count: countText(count), selected: id === active, href: filterHref(query, id) };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (total === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return shownEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const name = ICONS[event.kind];
  const glyph = name === undefined ? '' : `<span class="activity__icon activity__icon--${event.kind}">${icon(name)}</span>`;
  const id = escapeHtml(event.id);
  const title = `<a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(sortedEvents(state).map(({ event }) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the filter row. */
function filterRow(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filterRow(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filterRow(state, query)}${dayGroups(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
