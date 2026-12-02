/** The entry of the console: it gives the HTML of the page of one address. */
import { renderBillingPage } from '../billing/page.js';
import { exportStatementCsv } from '../billing/export.js';

import { BILLING_PATH, parseBillingQuery, statementCsvHref } from './routes.js';
import { renderShell } from './shell.js';

/** Returns the body of the response for a path and a query text, or null for an unknown path. */
export function respond(path, search = '', today = undefined) {
  if (path === statementCsvHref()) return exportStatementCsv(today);
  if (path !== BILLING_PATH) return null;
  const options = parseBillingQuery(search);
  const page = renderBillingPage(today === undefined ? options : { ...options, today });
  return options.print ? page : renderShell(page, { active: 'billing' });
}
