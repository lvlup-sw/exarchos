/**
 * The Activity panel of the dashboard: each event of the workspace in groups of one day,
 * with one filter for each kind of event. It takes the place of the old Recent activity list.
 */
import { icon } from '#icon-kit';
import { dayKey, dayTitle, timeTag } from '#time-kit';

import { attributes, card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectActivityStatus, selectEvents, selectKinds, selectNow, selectWorkspace } from '../store/selectors.js';

/** The id of the filter that shows each event. */
const ALL = 'all';

/** The highest count that a chip shows in full. A higher count shows as `99+`. */
const COUNT_LIMIT = 99;

/** The icon and the accessible name of each kind of event. */
const KIND_ICONS = {
  deploy: { name: 'rocket', title: 'Deploy' },
  alert: { name: 'alert', title: 'Alert' },
  note: { name: 'comment', title: 'Note' },
};

/** Returns the id of the active filter. A kind that is not a known kind gives the All filter. */
function activeFilter(query = {}) {
  const kind = query?.kind;
  return selectKinds().some((entry) => entry.id === kind) ? kind : ALL;
}

/** Returns the events of the store in the order of the feed: newest first, and on a tie the later stored event first. */
function sortedEvents(state) {
  return selectEvents(state)
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .map(({ event }) => event);
}

/** Returns the events that the active filter shows, in the order of the feed. */
function visibleEvents(state, query) {
  const filter = activeFilter(query);
  const events = sortedEvents(state);
  return filter === ALL ? events : events.filter((event) => event.kind === filter);
}

/** Returns a count as the text of a chip. */
function countText(count) {
  return count > COUNT_LIMIT ? `${COUNT_LIMIT}+` : String(count);
}

/** Returns the href of a filter. It keeps each other parameter of the query in its order, and puts `kind` last. */
function filterHref(query, id) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (name !== 'kind' && value !== undefined && value !== null) params.append(name, String(value));
  }
  if (id !== ALL) params.append('kind', id);
  return `?${params.toString()}`;
}

/** Returns one entry for each day of the feed, as `{ day, title, ids }`, with the newest day first. */
export function feedDays(state, query = {}) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const today = dayKey(selectNow(state), offset);
  const days = new Map();
  for (const event of visibleEvents(state, query)) {
    const day = dayKey(event.at, offset);
    if (!days.has(day)) days.set(day, { day, title: dayTitle(day, today), ids: [] });
    days.get(day).ids.push(event.id);
  }
  return [...days.values()];
}

/** Returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. */
export function feedFilters(state, query = {}) {
  const events = selectEvents(state);
  const active = activeFilter(query);
  const entries = [{ id: ALL, label: 'All', count: events.length }].concat(
    selectKinds().map(({ id, label }) => ({ id, label, count: events.filter((event) => event.kind === id).length })),
  );
  return entries.map(({ id, label, count }) => ({
    id,
    label,
    count: countText(count),
    selected: id === active,
    href: filterHref(query, id),
  }));
}

/** Returns the status of the feed: `loading`, `empty`, `no-match` or `ready`. */
export function feedStatus(state, query = {}) {
  if (selectActivityStatus(state) === 'loading') return 'loading';
  if (selectEvents(state).length === 0) return 'empty';
  if (visibleEvents(state, query).length === 0) return 'no-match';
  return 'ready';
}

/** Returns the kind icon of one event. A kind with no icon gives an empty place of the same size. */
function kindIcon(kind) {
  const entry = KIND_ICONS[kind];
  const kindClass = entry ? ` dash-activity__kind--${kind}` : '';
  const drawing = entry ? icon(entry.name, { title: entry.title }) : '';
  return `<span class="dash-activity__kind${kindClass}">${drawing}</span>`;
}

/** Returns the row of one event. */
function eventRow(event, offset) {
  const href = `/events/${encodeURIComponent(event.id)}`;
  const title = `<a class="dash-activity__title" data-part="title" href="${escapeHtml(href)}">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta">${escapeHtml(event.actor)} · ${timeTag(event.at, offset)}</p>`;
  return `<li class="dash-activity__row"${attributes({ 'data-event': event.id, 'data-kind': event.kind })}>${kindIcon(event.kind)}<div class="dash-activity__text">${title}${meta}</div></li>`;
}

/** Returns the day groups of the feed. */
function dayGroups(state, query) {
  const offset = selectWorkspace(state).utcOffsetMinutes;
  const byId = new Map(selectEvents(state).map((event) => [event.id, event]));
  return feedDays(state, query)
    .map(({ day, title, ids }) => {
      const rows = ids.map((id) => eventRow(byId.get(id), offset)).join('');
      return `<section class="dash-activity__day"${attributes({ 'data-day': day })}><h3 class="dash-activity__day-title" data-part="day-title">${escapeHtml(title)}</h3><ol class="dash-activity__list">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the filter chips of the panel. */
function filterChips(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Kind of event">${chips}</nav>`;
}

/** Returns the body of the panel for one status. */
function panelBody(state, query, status) {
  if (status === 'loading') {
    return `<div class="dash-activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`;
  }
  if (status === 'empty') return '<p class="dash-activity__message" data-state="empty">No activity yet.</p>';
  if (status === 'no-match') {
    return `${filterChips(state, query)}<p class="dash-activity__message" data-state="no-match">No event matches this filter.</p>`;
  }
  return `${filterChips(state, query)}${dayGroups(state, query)}`;
}

/** Returns the HTML of the Activity panel: one kit card with the id `recent`. */
export function renderActivity(state, query = {}) {
  const body = panelBody(state, query, feedStatus(state, query));
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
