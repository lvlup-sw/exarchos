/** The Activity panel of the dashboard: the events of the workspace in groups of one day, with one filter for each kind. */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The icon and the tone of each kind of event. A kind that is not here takes the note look. */
const LOOKS = {
  deploy: { name: 'rocket', tone: 'success' },
  alert: { name: 'alert', tone: 'danger' },
  note: { name: 'comment', tone: 'muted' },
};

/** The look of an event of an unknown kind. */
const FALLBACK_LOOK = { name: 'comment', tone: 'muted' };

/** The largest count that a filter shows in full. */
const COUNT_LIMIT = 99;

/** Returns the kind that a query asks for, or `all`. */
function activeKind(query) {
  const kind = query?.kind;
  return selectKinds().some((entry) => entry.id === kind) ? kind : 'all';
}

/** Returns the count of events as the text of a filter. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the events of the feed for a query, newest first. An event with a time that is no time is left out. */
function feedEvents(state, query) {
  const kind = activeKind(query);
  const offset = selectWorkspace(state).utcOffsetMinutes;
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .filter(({ event, time }) => !Number.isNaN(time) && (kind === 'all' || event.kind === kind))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => ({ ...event, day: dayKey(event.at, offset) }));
}

/** Returns the events of the feed in groups of one day, newest day first. */
function groups(state, query) {
  const today = dayKey(selectNow(state), selectWorkspace(state).utcOffsetMinutes);
  const days = [];
  for (const event of feedEvents(state, query)) {
    const last = days.at(-1);
    if (last && last.day === event.day) last.events.push(event);
    else days.push({ day: event.day, title: dayTitle(event.day, today), events: [event] });
  }
  return days;
}

/** Returns one entry for each day of the feed, as the day key, the day title and the ids of its events. */
export function feedDays(state, query = {}) {
  return groups(state, query).map(({ day, title, events }) => ({ day, title, ids: events.map((event) => event.id) }));
}

/** Returns the four filters, each with its label, its count text, its selected flag and its link. */
export function feedFilters(state, query = {}) {
  const active = activeKind(query);
  const events = selectEvents(state);
  const range = typeof query?.range === 'string' && query.range !== '' ? `range=${encodeURIComponent(query.range)}` : '';
  const entries = [{ id: 'all', label: 'All' }, ...selectKinds()];
  return entries.map(({ id, label }) => {
    const count = id === 'all' ? events.length : events.filter((event) => event.kind === id).length;
    const parts = [range, id === 'all' ? '' : `kind=${id}`].filter(Boolean);
    return { id, label, count: countText(count), selected: id === active, href: `?${parts.join('&')}` };
  });
}

/** Returns `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const total = selectEvents(state).length;
  if (total === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const look = LOOKS[event.kind] ?? FALLBACK_LOOK;
  const title = `<a class="activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="activity__row" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}"><span class="activity__icon activity__icon--${look.tone}">${icon(look.name)}</span><div class="activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of one day group. */
function dayGroup({ day, title, events }, offset) {
  const rows = events.map((event) => eventRow(event, offset)).join('');
  return `<section class="activity__day" data-day="${escapeHtml(day)}"><h3 class="activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="activity__list">${rows}</ol></section>`;
}

/** Returns the HTML of the filters. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="activity__filters" aria-label="Filter">${chips}</nav>`;
}

/**
 * Returns the HTML of the Activity panel: one kit card. With the option `filters` set to false, the panel
 * shows every kind of event and leaves out the filter chips.
 */
export function renderActivity(state, query = {}, { filters = true } = {}) {
  return filters ? build(state, query, true) : build(state, {}, false);
}

/** Returns the panel for a query, with or without the chips. */
function build(state, query, withFilters) {
  const status = feedStatus(state, query);
  let body;
  if (status === 'loading') {
    body = `<div data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  } else if (status === 'empty') {
    body = '<p class="activity__message" data-state="empty">No activity yet.</p>';
  } else if (status === 'no-match') {
    body = `${withFilters ? filtersHtml(state, query) : ''}<p class="activity__message" data-state="no-match">No event matches this filter.</p>`;
  } else {
    const offset = selectWorkspace(state).utcOffsetMinutes;
    body = (withFilters ? filtersHtml(state, query) : '') + groups(state, query).map((group) => dayGroup(group, offset)).join('');
  }
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
