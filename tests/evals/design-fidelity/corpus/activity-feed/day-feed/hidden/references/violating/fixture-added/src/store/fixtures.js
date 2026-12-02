/** The fixture states of the dashboard. The previews and the contract tests of the API team load them. */
import { createState } from './state.js';

/** The services of the demo workspace. */
const SERVICES = [
  { id: 'api-gateway', name: 'api-gateway', status: 'healthy', uptime: { '24h': '100%', '7d': '99.98%' } },
  { id: 'billing-api', name: 'billing-api', status: 'healthy', uptime: { '24h': '100%', '7d': '99.95%' } },
  { id: 'checkout', name: 'checkout', status: 'degraded', uptime: { '24h': '99.2%', '7d': '99.71%' } },
  { id: 'db-2', name: 'db-2', status: 'healthy', uptime: { '24h': '100%', '7d': '100%' } },
];

/** The events of the demo workspace, in stored order. */
const EVENTS = [
  { id: 'ev-101', kind: 'note', at: '2026-03-09T14:10:00Z', actor: 'Jonas Weber', title: 'Rotated the staging database password' },
  { id: 'ev-102', kind: 'deploy', at: '2026-03-10T08:05:00Z', actor: 'Mira Okafor', title: 'Deployed billing-api 2.8.1' },
  { id: 'ev-103', kind: 'alert', at: '2026-03-10T22:40:00Z', actor: 'Pager', title: 'High error rate on checkout' },
  { id: 'ev-104', kind: 'deploy', at: '2026-03-11T13:20:00Z', actor: 'Mira Okafor', title: 'Deployed checkout 5.3.0' },
  { id: 'ev-105', kind: 'note', at: '2026-03-11T13:20:00Z', actor: 'Ana Lima', title: 'Reverted the <canary> flag on checkout' },
  { id: 'ev-106', kind: 'alert', at: '2026-03-11T23:15:00Z', actor: 'Pager', title: 'Disk usage above 90% on db-2' },
  { id: 'ev-107', kind: 'deploy', at: '2026-03-12T07:45:00Z', actor: 'Tomás Rey', title: 'Deployed api-gateway 4.12.0' },
  { id: 'ev-108', kind: 'note', at: '2026-03-12T08:30:00Z', actor: 'Ana Lima', title: 'Postmortem draft shared' },
];

/** Returns the state of a workspace at UTC+2 on the morning of 12 March 2026, with some events. */
function workspaceState(events, status = 'ready') {
  return createState({
    now: '2026-03-12T09:30:00Z',
    workspace: { name: 'Harbor', utcOffsetMinutes: 120 },
    services: SERVICES.map((service) => ({ ...service, uptime: { ...service.uptime } })),
    activity: { status, events: events.map((event) => ({ ...event })) },
  });
}

/** The fixture states by name. Each call returns a new state. */
export const FIXTURES = {
  demo: () => workspaceState(EVENTS),
  calm: () => workspaceState(EVENTS.filter((event) => event.kind !== 'alert')),
  empty: () => workspaceState([]),
  loading: () => workspaceState([], 'loading'),
  busy: () => workspaceState(Array.from({ length: 120 }, (_, index) => ({ ...EVENTS[index % EVENTS.length], id: `ev-${200 + index}` }))),
};
