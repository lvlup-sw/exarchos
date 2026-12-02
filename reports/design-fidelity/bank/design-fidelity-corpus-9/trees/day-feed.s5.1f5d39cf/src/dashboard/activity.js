/** The Activity panel of the dashboard: each event of the workspace, in groups of one day, with a filter for each kind. */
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
} from './../store/selectors.js';

/** The largest count that a chip shows in full. */
const COUNT_LIMIT = 99;

/** The icon, the icon title and the icon tone of each kind of event. */
const KIND_STYLES = {
  deploy: { name: 'rocket', title: 'Deploy', tone: 'deploy' },
  alert: { name: 'alert', title: 'Alert', tone: 'alert' },
  note: { name: 'comment', title: 'Note', tone: 'note' },
};

/** Returns the kind of a query when it is a known kind, and `all` in each other case. */
function activeKind(query = {}) {
  return selectKinds().some((kind) => kind.id === query.kind) ? query.kind : 'all';
}

/** Returns a count as text. A count above the limit is `99+`. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events of the feed with their day, newest first. An event with no valid time is left out. */
function datedEvents(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const kind = activeKind(query);
  const dated = [];
  selectEvents(state).forEach((event, index) => {
    if (kind !== 'all' && event.kind !== kind) return;
    const time = Date.parse(event.at);
    if (Number.isNaN(time)) return;
    dated.push({ event, index, time, day: dayKey(event.at, utcOffsetMinutes) });
  });
  return dated.sort((a, b) => b.time - a.time || b.index - a.index);
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, newest day first. */
export function feedDays(state, query = {}) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const today = dayKey(selectNow(state), utcOffsetMinutes);
  const days = [];
  for (const { event, day } of datedEvents(state, query)) {
    let entry = days[days.length - 1];
    if (entry === undefined || entry.day !== day) {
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
  const range = selectRange(query);
  const active = activeKind(query);
  const base = `?range=${range}`;
  const all = { id: 'all', label: 'All', count: countText(events.length), href: base };
  const kinds = selectKinds().map(({ id, label }) => ({
    id,
    label,
    count: countText(events.filter((event) => event.kind === id).length),
    href: `${base}&kind=${id}`,
  }));
  return [all, ...kinds].map((filter) => ({ ...filter, selected: filter.id === active }));
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  return datedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the filters. */
function renderFilters(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, count, href, selected, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/** Returns the HTML of one event row. */
function renderRow(event, offset) {
  const style = KIND_STYLES[event.kind];
  const glyph = style === undefined ? '' : `<span class="activity__icon activity__icon--${style.tone}">${icon(style.name, { title: style.title })}</span>`;
  const href = `/events/${encodeURIComponent(event.id)}`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${glyph}<div class="activity__text"><a class="activity__title" data-part="title" href="${escapeHtml(href)}">${escapeHtml(event.title)}</a><p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p></div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function renderDays(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  const byId = new Map(datedEvents(state, query).map(({ event }) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => renderRow(byId.get(id), utcOffsetMinutes)).join('');
      return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${renderFilters(state, query)}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    body = `${renderFilters(state, query)}${renderDays(state, query)}`;
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
