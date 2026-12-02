/**
 * The public selectors of the store. Each consumer outside the store reads the state through them.
 * The report export of the platform team calls them too.
 */
import { KIND_LABELS, RANGES } from './state.js';

/** The number of events that `selectRecent` returns. */
const RECENT_LIMIT = 5;

/** Returns the name and the UTC offset of the workspace. */
export function selectWorkspace(state) {
  return { name: state.workspace.name, utcOffsetMinutes: state.workspace.utcOffsetMinutes };
}

/** Returns the time of the state as an ISO text. */
export function selectNow(state) {
  return state.now;
}

/** Returns each kind of event with its label, in the order of the filters. */
export function selectKinds() {
  return Object.entries(KIND_LABELS).map(([id, label]) => ({ id, label }));
}

/** Returns the range that a query asks for, or the default range. */
export function selectRange(query = {}) {
  return RANGES.includes(query.range) ? query.range : RANGES[0];
}

/** Returns each service with its status and its uptime in one range. */
export function selectServices(state, range = RANGES[0]) {
  return state.services.map(({ id, name, status, uptime }) => ({ id, name, status, uptime: uptime[range] }));
}

/** Returns the last five events in stored order, each with its id, kind, time and title. */
export function selectRecent(state) {
  return state.activity.events.slice(-RECENT_LIMIT).map(({ id, kind, at, title }) => ({ id, kind, at, title }));
}

/** Returns each event of the activity slice, in stored order. */
export function selectEvents(state) {
  return state.activity.events;
}

/** Returns the status of the activity slice: `loading` or `ready`. */
export function selectActivityStatus(state) {
  return state.activity.status;
}

/** Returns the kind filter that a query asks for: a known kind, or `all` for a missing or unknown kind. */
export function selectKindFilter(query = {}) {
  return Object.hasOwn(KIND_LABELS, query.kind) ? query.kind : 'all';
}

/** Returns the event of the activity slice with one id, as the store holds it, or `null`. */
export function selectEvent(state, id) {
  return state.activity.events.find((event) => event.id === id) ?? null;
}
