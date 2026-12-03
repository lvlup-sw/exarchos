/** The Activity panel of the dashboard: the events of the workspace, grouped by day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import {
  selectActivityStatus,
  selectEvents,
  selectKinds,
  selectNow,
  selectRange,
  selectWorkspace,
} from '../store/selectors.js';

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** The icon and the tone class of each kind of event. */
const KIND_LOOK = {
  deploy: { name: 'rocket', tone: 'success', label: 'Deploy' },
  alert: { name: 'alert', tone: 'danger', label: 'Alert' },
  note: { name: 'comment', tone: 'muted', label: 'Note' },
};

/** Returns the kind that a query asks for, or an empty text for the filter All. */
function activeKind(query) {
  const kinds = selectKinds().map((kind) => kind.id);
  return kinds.includes(query?.kind) ? query.kind : '';
}

/** Returns a count as text. A count above the limit shows as `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps the range of the query and adds the kind. */
function filterHref(query, kind) {
  const parts = [];
  if (query?.range !== undefined && selectRange(query) === query.range) parts.push(`range=${query.range}`);
  if (kind !== 'all') parts.push(`kind=${kind}`);
  return `?${parts.join('&')}`;
}

/** Returns the events of the query, newest first. Equal times keep the later stored event first. */
function feedEvents(state, query) {
  const kind = activeKind(query);
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event }) => kind === '' || event.kind === kind)
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    let entry = days.at(-1);
    if (entry?.day !== day) {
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
  const active = activeKind(query) || 'all';
  const options = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return options.map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    return { id, label, count: countText(count), selected: id === active, href: filterHref(query, id) };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (total === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const look = KIND_LOOK[event.kind];
  const glyph = look
    ? `<span class="activity__icon activity__icon--${look.tone}">${icon(look.name, { title: look.label })}</span>`
    : '';
  const id = escapeHtml(event.id);
  return `<li class="activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="/events/${id}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  const attrs = { id: 'recent', 'data-panel': 'activity' };
  if (status === 'loading') {
    const body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
    return card({ title: 'Activity', body, attrs });
  }
  if (status === 'empty') {
    return card({ title: 'Activity', body: '<p class="activity__message" data-state="empty">No activity yet.</p>', attrs });
  }
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  const filters = `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
  if (status === 'no-match') {
    const message = '<p class="activity__message" data-state="no-match">No event matches this filter.</p>';
    return card({ title: 'Activity', body: filters + message, attrs });
  }
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  const days = feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
  return card({ title: 'Activity', body: filters + days, attrs });
}
