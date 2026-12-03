/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import {
  selectActivityStatus,
  selectEvents,
  selectKinds,
  selectNow,
  selectWorkspace,
} from '../store/selectors.js';

/** The icon name and the tone class of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', tone: 'deploy' },
  alert: { name: 'alert', tone: 'alert' },
  note: { name: 'comment', tone: 'note' },
};

/** The count from which a count is shortened. */
const SHORT_FROM = 1000;

/** Returns the kind of the query when the store knows it, or an empty text for the filter All. */
function activeKind(query = {}) {
  return selectKinds().some(({ id }) => id === query.kind) ? query.kind : '';
}

/** Returns a count as text. A large count is shortened, such as `1.2k`. */
function countText(count) {
  if (count < SHORT_FROM) return String(count);
  const thousands = Math.floor(count / 100) / 10;
  return `${String(thousands).replace(/\.0$/, '')}k`;
}

/** Returns the link of a filter. It keeps the range of the query. */
function filterHref(id, query) {
  const params = new URLSearchParams();
  if (typeof query.range === 'string' && query.range !== '') params.set('range', query.range);
  if (id !== 'all') params.set('kind', id);
  const text = params.toString();
  return text === '' ? '?' : `?${text}`;
}

/** Returns the events of the kind of the query, newest first. A tie goes to the event that the store lists later. */
function visibleEvents(state, query) {
  const kind = activeKind(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === '' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of visibleEvents(state, query)) {
    const key = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last && last.day === key) last.ids.push(event.id);
    else days.push({ day: key, title: dayTitle(key, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const kind = activeKind(query);
  const all = { id: 'all', label: 'All' };
  return [all, ...selectKinds()].map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    return { id, label, count: countText(count), selected: (kind || 'all') === id, href: filterHref(id, query) };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading' && total === 0) return 'loading';
  if (total === 0) return 'empty';
  return visibleEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const { name, tone } = KIND_ICONS[event.kind] ?? KIND_ICONS.note;
  const id = escapeHtml(event.id);
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${tone}">${icon(name)}</span><div class="activity__text"><a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the day groups. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map((entry) => {
      const rows = entry.ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(entry.day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(entry.title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the filters. */
function filterBar(state, query) {
  const chips = feedFilters(state, query)
    .map((filter) => chip({ label: filter.label, count: filter.count, href: filter.href, selected: filter.selected, attrs: { 'data-filter': filter.id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the panel for one state and one query: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${filterBar(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    body = `${filterBar(state, query)}${dayGroups(state, query)}`;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
