/**
 * The state of the Harbor dashboard. It is plain data.
 * Only the selector module and the fixtures read its shape.
 */

/** The label of each kind of event, in the order of the filters. */
export const KIND_LABELS = { deploy: 'Deploys', alert: 'Alerts', note: 'Notes' };

/** The time ranges of the service summary. The first one is the default. */
export const RANGES = ['24h', '7d'];

/** Returns a complete state. Each part that the caller does not give takes its default. */
export function createState({ now = '1970-01-01T00:00:00Z', workspace = {}, services = [], activity = {} } = {}) {
  return {
    now,
    workspace: { name: 'Harbor', utcOffsetMinutes: 0, ...workspace },
    services,
    activity: { status: 'ready', events: [], ...activity },
  };
}
