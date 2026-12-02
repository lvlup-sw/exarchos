/** The storage layer of the notices. It holds each stored record, dismissed notices included. */

/** The stored notices, oldest first. `at` is an ISO date-time. */
const NOTICES = [
  { id: 'n-201', title: 'Backup finished', severity: 'info', at: '2026-03-07T06:15:00Z', dismissed: false },
  { id: 'n-202', title: 'Disk space is low on db-2', severity: 'warning', at: '2026-03-08T11:20:00Z', dismissed: false },
  { id: 'n-203', title: 'Certificate expires in 7 days', severity: 'warning', at: '2026-03-08T19:42:00Z', dismissed: false },
  { id: 'n-204', title: 'Old test alert', severity: 'critical', at: '2026-03-08T21:00:00Z', dismissed: true },
  { id: 'n-205', title: 'Queue is slow', severity: 'warning', at: '2026-03-09T07:10:00Z', dismissed: false },
  { id: 'n-206', title: 'Deploy finished', severity: 'info', at: '2026-03-09T09:30:00Z', dismissed: false },
  { id: 'n-207', title: 'Memory is high on api-1', severity: 'warning', at: '2026-03-09T12:48:00Z', dismissed: false },
  { id: 'n-208', title: 'Payment service is down', severity: 'critical', at: '2026-03-09T14:05:00Z', dismissed: false },
  { id: 'n-209', title: 'Login errors are above normal', severity: 'warning', at: '2026-03-09T15:40:00Z', dismissed: false },
];

/** Returns a copy of each stored notice. */
export function readNotices() {
  return NOTICES.map((notice) => ({ ...notice }));
}
