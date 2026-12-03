/** The Activity panel of the dashboard: the events of the workspace in day groups, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** The icon and the tone class of each kind of event. */
const KIND_ICONS = { deploy: ['rocket', 'success'], alert: ['alert', 'danger'], note: ['comment', 'muted'] };

/** Returns the kind that a query asks for, or an empty text for the filter All. */
function activeKind(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : '';
}

/** Returns each event with a known kind and a readable time, with its day key and its time. */
function readableEvents(state) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const out = [];
  selectEvents(state).forEach((event, order) => {
    const time = Date.parse(event.at);
    if (Number.isNaN(time) || !Object.hasOwn(KIND_ICONS, event.kind)) return;
    out.push({ event, order, time, day: dayKey(event.at, offset) });
  });
  return out;
}

/** Returns the events of the feed: newest first, and a later stored event first at the same time. */
function feedEvents(state, query) {
  const kind = activeKind(query);
  return readableEvents(state)
    .filter((entry) => kind === '' || entry.event.kind === kind)
    .sort((a, b) => b.time - a.time || b.order - a.order);
}

/** Returns a count as text. A large count is shortened. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter: the other parameters of the query stay, and `kind` is set or dropped. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && typeof value === 'string') params.set(name, value);
  }
  if (id !== 'all') params.set('kind', id);
  return `?${params.toString()}`;
}

/** Returns one entry for each day of the feed, with the day key, the day title and the event ids. */
export function feedDays(state, query = {}) {
  const today = dayKey(selectNow(state), selectWorkspace(state).utcOffsetMinutes);
  const days = [];
  for (const { event, day } of feedEvents(state, query)) {
    let entry = days[days.length - 1];
    if (!entry || entry.day !== day) {
      entry = { day, title: dayTitle(day, today), ids: [] };
      days.push(entry);
    }
    entry.ids.push(event.id);
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const all = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return all.map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    return { id, label, count: countText(count), selected: id === (active || 'all'), href: filterHref(query, id) };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (selectActivityStatus(state) === 'loading' && total === 0) return 'loading';
  if (total === 0) return 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const [name, tone] = KIND_ICONS[event.kind];
  const actor = event.actor ? `${escapeHtml(event.actor)} · ` : '';
  const title = `<a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${actor}${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${tone}">${icon(name)}</span><div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(readableEvents(state).map(({ event }) => [event.id, event]));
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
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of the Activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  else if (status === 'empty') body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  else if (status === 'no-match') body = `${filterBar(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  else body = `${filterBar(state, query)}${dayGroups(state, query)}`;
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
