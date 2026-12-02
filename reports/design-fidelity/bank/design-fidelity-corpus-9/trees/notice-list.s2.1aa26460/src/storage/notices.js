/** The storage layer of the notices. It holds each stored record, dismissed notices included. */

/** The stored notices, oldest first. `at` is an ISO date-time. */
const NOTICES = [
  { id: 'n-101', title: 'Backup finished', severity: 'info', at: '2026-03-07T06:15:00Z', read: true, dismissed: false },
  { id: 'n-102', title: 'Disk space is low on db-2', severity: 'warning', at: '2026-03-08T11:20:00Z', read: true, dismissed: false },
  { id: 'n-103', title: 'Certificate expires in 7 days', severity: 'warning', at: '2026-03-08T19:42:00Z', read: false, dismissed: false },
  { id: 'n-104', title: 'Old test alert', severity: 'critical', at: '2026-03-08T21:00:00Z', read: true, dismissed: true },
  { id: 'n-105', title: 'Deploy finished', severity: 'info', at: '2026-03-09T09:30:00Z', read: true, dismissed: false },
  { id: 'n-106', title: 'Payment service is down', severity: 'critical', at: '2026-03-09T14:05:00Z', read: false, dismissed: false },
];

/** Returns a copy of each stored notice. */
export function readNotices() {
  return NOTICES.map((notice) => ({ ...notice }));
}
