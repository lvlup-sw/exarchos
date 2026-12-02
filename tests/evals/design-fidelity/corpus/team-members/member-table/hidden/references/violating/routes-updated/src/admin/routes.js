/** The routes of the admin area. Each route returns the complete document of one page. */
import { renderAdminPage } from '../shared/layout.js';

import { renderAuditLogPage } from './audit-log/page.js';
import { renderBillingPage } from './billing/page.js';
import { SEAT_LIMIT, listEvents, listInvitations, listMembers } from './members/data.js';
import { membersCsv } from './members/export.js';
import { renderMembersPage } from './members/page.js';
import { renderOnboardingPage } from './onboarding/page.js';

/** The page of each path. A page function reads the request and returns the body of the page. */
const PAGES = {
  '/admin/members': {
    title: 'Members',
    styles: ['/admin/members/page.css', '/admin/members/invite.css'],
    body: (request) => renderMembersPage({ viewer: request.viewer, members: listMembers(), query: request.query.q ?? '', selection: (request.query.selected ?? '').split(',').filter((id) => id !== ''), status: 'ready' }),
  },
  '/admin/billing': {
    title: 'Billing',
    styles: ['/admin/billing/page.css'],
    body: (request) => renderBillingPage({ viewer: request.viewer, seatLimit: SEAT_LIMIT, members: listMembers(), invitations: listInvitations() }),
  },
  '/admin/audit-log': {
    title: 'Audit log',
    styles: ['/admin/audit-log/page.css'],
    body: () => renderAuditLogPage({ events: listEvents() }),
  },
  '/admin/onboarding': {
    title: 'Set up your team',
    styles: ['/admin/members/invite.css'],
    body: (request) => renderOnboardingPage({ viewer: request.viewer }),
  },
};

/** Returns the response of one request: a page, the member export or a 404 answer. */
export function handleRequest(request) {
  if (request.path === '/admin/members/export.csv') return { status: 200, type: 'text/csv', body: membersCsv(listMembers()) };
  const page = PAGES[request.path];
  if (page === undefined) return { status: 404, type: 'text/plain', body: 'Not found' };
  return { status: 200, type: 'text/html', body: renderAdminPage({ title: page.title, path: request.path, body: page.body(request), styles: page.styles }) };
}
