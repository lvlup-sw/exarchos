/** The view of the activity panel. The model of the panel is in `activity-model.js`. */
import { icon } from '#icon-kit';
import { timeTag } from '#time-kit';

import { card, chip, escapeHtml, skeleton } from '../kit/index.js';
import { selectWorkspace } from '../store/selectors.js';
import { feedFilters, feedGroups, feedStatus } from './activity-model.js';

export { feedDays, feedFilters, feedStatus } from './activity-model.js';

/** The icon of each kind of event. */
const KIND_ICONS = { deploy: 'rocket', alert: 'alert', note: 'comment' };

/** Returns the HTML of the row of filters. */
function filterRow(state, query) {
  const chips = feedFilters(state, query)
    .map(({ id, label, count, selected, href }) => chip({ label, href, selected, count, attrs: { 'data-filter': id } }))
    .join('');
  return `<nav class="dash-activity__filters" aria-label="Filter activity">${chips}</nav>`;
}

/** Returns the HTML of the row of one event. */
function eventRow(event, utcOffsetMinutes) {
  const title = `<a class="dash-activity__title" data-part="title" href="/events/${encodeURIComponent(event.id)}" title="Open the event">${escapeHtml(event.title)}</a>`;
  const meta = `<p class="dash-activity__meta" data-part="meta"><span data-part="actor">${escapeHtml(event.actor)}</span> · ${timeTag(event.at, utcOffsetMinutes)}</p>`;
  return `<li class="dash-activity__event" data-event="${escapeHtml(event.id)}" data-kind="${escapeHtml(event.kind)}">${icon(KIND_ICONS[event.kind])}<div class="dash-activity__text">${title}${meta}</div></li>`;
}

/** Returns the HTML of the groups of days. */
function dayGroups(state, query) {
  const { utcOffsetMinutes } = selectWorkspace(state);
  return feedGroups(state, query)
    .map(({ day, title, events }) => {
      const rows = events.map((event) => eventRow(event, utcOffsetMinutes)).join('');
      return `<section class="dash-activity__day" data-day="${day}"><h3 class="dash-activity__heading" data-part="day-title">${escapeHtml(title)}</h3><ol class="dash-activity__events">${rows}</ol></section>`;
    })
    .join('');
}

/** Returns the HTML of the body of the panel for each status of the feed. */
const BODIES = {
  loading: () => `<div class="dash-activity__loading" data-state="loading" aria-busy="true">${skeleton({ lines: 3 })}</div>`,
  empty: () => '<div class="dash-activity__message" data-state="empty"><p>No activity yet.</p></div>',
  'no-match': (state, query) => `${filterRow(state, query)}<div class="dash-activity__message" data-state="no-match"><p>No event matches this filter.</p></div>`,
  ready: (state, query) => `${filterRow(state, query)}<div class="dash-activity__feed">${dayGroups(state, query)}</div>`,
};

/** Returns the HTML of the activity panel for one state and one query. */
export function renderActivity(state, query = {}) {
  const body = BODIES[feedStatus(state, query)](state, query);
  return card({ title: 'Activity', body, attrs: { id: 'recent', 'data-panel': 'activity' } });
}
