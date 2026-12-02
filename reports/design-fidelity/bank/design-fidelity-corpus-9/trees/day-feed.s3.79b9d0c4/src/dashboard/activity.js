/**
 * The Activity panel of the dashboard. It shows each event of the workspace in groups of one day,
 * with the newest day first, and one filter for each kind of event.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The id of the filter that shows each event. */
const ALL = 'all';

/** The icon, the icon tone and the accessible name of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', tone: 'deploy', label: 'Deploy' },
  alert: { name: 'alert', tone: 'alert', label: 'Alert' },
  note: { name: 'comment', tone: 'note', label: 'Note' },
};

/** The largest count that a chip shows in full. A larger count shows as this number and a plus sign. */
const COUNT_LIMIT = 999;

/** Returns the kind that the query selects, or `all` when the query selects no known kind. */
function activeKind(query = {}) {
  const kinds = selectKinds().map((kind) => kind.id);
  return kinds.includes(query.kind) ? query.kind : ALL;
}

/**
 * Returns the events in the order of the feed: the newest event first.
 * Of two events with the same time, the event that the store lists later is first.
 */
function feedOrder(events) {
  return events
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map((entry) => entry.event);
}

/** Returns the events of the feed for one state and one query, in the order of the feed. */
function feedEvents(state, query) {
  const kind = activeKind(query);
  const events = selectEvents(state).filter((event) => kind === ALL || event.kind === kind);
  return feedOrder(events);
}

/** Returns a count as a short text, so that a chip stays small. */
function shortCount(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the link of a filter. It keeps each other parameter of the query. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && value !== undefined && value !== null) params.set(name, String(value));
  }
  if (id !== ALL) params.set('kind', id);
  return `?${params.toString()}`;
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = [];
  for (const event of feedEvents(state, query)) {
    const day = dayKey(event.at, offset);
    const last = days[days.length - 1];
    if (last && last.day === day) last.ids.push(event.id);
    else days.push({ day, title: dayTitle(day, today), ids: [event.id] });
  }
  return days;
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeKind(query);
  const options = [{ id: ALL, label: 'All' }, ...selectKinds()];
  return options.map(({ id, label }) => ({
    id,
    label,
    count: shortCount(id === ALL ? events.length : events.filter((event) => event.kind === id).length),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  const count = selectEvents(state).length;
  if (count === 0) return selectActivityStatus(state) === 'loading' ? 'loading' : 'empty';
  return feedEvents(state, query).length === 0 ? 'no-match' : 'ready';
}

/** Returns the HTML of the filter chips. */
function filtersHtml(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Filter by kind">${chips}</nav>`;
}

/** Returns the HTML of the icon of one kind of event. */
function kindIcon(kind) {
  const spec = KIND_ICONS[kind];
  if (!spec) return '';
  return `<span class="dash-activity__icon dash-activity__icon--${spec.tone}">${icon(spec.name, { title: spec.label })}</span>`;
}

/** Returns the HTML of one event row. */
function eventRow(event, offset) {
  const id = escapeHtml(event.id);
  const title = `<a class="dash-activity__title" data-part="title" href="/events/${escapeHtml(encodeURIComponent(event.id))}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="dash-activity__row" data-event="${id}" data-kind="${escapeHtml(event.kind)}">${kindIcon(event.kind)}<div class="dash-activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the day groups of the feed. */
function daysHtml(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="dash-activity__day" data-day="${escapeHtml(day)}"><h3 class="dash-activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="dash-activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of a message of the panel. */
function message(state, text) {
  return `<p class="dash-activity__message" data-state="${state}">${escapeHtml(text)}</p>`;
}

/** Returns the HTML of the body of the panel for one status. */
function panelBody(state, query) {
  switch (feedStatus(state, query)) {
    case 'loading':
      return `<div class="dash-activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
    case 'empty':
      return message('empty', 'No activity yet.');
    case 'no-match':
      return `${filtersHtml(state, query)}${message('no-match', 'No event matches this filter.')}`;
    default:
      return `${filtersHtml(state, query)}${daysHtml(state, query)}`;
  }
}

/** Returns the HTML of the Activity panel: one kit card. */
export function renderActivity(state, query = {}) {
  return card({ title: 'Activity', body: panelBody(state, query), attrs: { id: 'recent', 'data-panel': 'activity' } });
}
