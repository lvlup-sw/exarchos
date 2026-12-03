/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectRange, selectWorkspace } from '../store/selectors.js';

/** The largest count that a filter shows in full. */
const COUNT_CAP = 99;

/** The icon and the tone class of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', tone: 'deploy' },
  alert: { name: 'alert', tone: 'alert' },
  note: { name: 'comment', tone: 'note' },
};

/** Returns the id of the filter that a query asks for. An unknown kind gives `all`. */
function activeFilter(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns a count as the text that a filter shows. */
function countText(count) {
  return count > COUNT_CAP ? `${COUNT_CAP}+` : String(count);
}

/** Returns the events of the feed, newest first. Of two events with the same time, the one stored later is first. */
function sortedEvents(state, kind) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === 'all' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed: the day key, the day title and the ids of its events. */
export function feedDays(state, query = {}) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const days = [];
  for (const event of sortedEvents(state, activeFilter(query))) {
    const day = dayKey(event.at, utcOffsetMinutes);
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const range = keptRange(query);
  const filters = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return filters.map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    const params = [];
    if (range) params.push(`range=${range}`);
    if (id !== 'all') params.push(`kind=${id}`);
    return { id, label, count: countText(count), selected: id === active, href: `?${params.join('&')}` };
  });
}

/** Returns the range of a query when it is a known range, and an empty text in each other case. */
function keptRange(query) {
  return query.range !== undefined && selectRange(query) === query.range ? query.range : '';
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return feedDays(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of one event row. */
function eventRow(event, offsetMinutes) {
  const { name, tone } = KIND_ICONS[event.kind] ?? KIND_ICONS.note;
  const meta = `${escapeHtml(event.actor)} · ${timeTag(event.at, offsetMinutes)}`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${tone}">${icon(name)}</span><div class="activity__text"><a class="activity__title" data-part="title" href="/events/${escapeHtml(event.id)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${meta}</p></div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function dayGroups(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => eventRow(byId.get(id), utcOffsetMinutes)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  const attrs = { id: 'recent', 'data-panel': 'activity' };
  if (status === 'loading') {
    const body = `<div class="activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
    return card({ title: 'Activity', body, attrs });
  }
  if (status === 'empty') {
    return card({ title: 'Activity', body: '<p class="activity__message" data-state="empty">No activity yet.</p>', attrs });
  }
  const chips = feedFilters(state, query)
    .map((filter) => chip({ label: filter.label, href: filter.href, selected: filter.selected, count: filter.count, attrs: { 'data-filter': filter.id } }))
    .join('');
  const filters = `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
  const feed =
    status === 'no-match'
      ? '<p class="activity__message" data-state="no-match">No event matches this filter.</p>'
      : dayGroups(state, query);
  return card({ title: 'Activity', body: `${filters}${feed}`, attrs });
}
