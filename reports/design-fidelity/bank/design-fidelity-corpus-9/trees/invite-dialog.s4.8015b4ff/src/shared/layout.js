/** The page frame of the admin area: the document, the stylesheets and the navigation. */
import { escapeHtml } from './html.js';

/** The entries of the navigation, in order. */
export const NAV = [
  { path: '/admin/members', label: 'Members' },
  { path: '/admin/billing', label: 'Billing' },
  { path: '/admin/audit-log', label: 'Audit log' },
];

/** The stylesheets of each admin page, in load order. The stylesheet of the screen comes after them. */
const SHARED_STYLES = ['/styles/tokens.css', '/styles/base.css', '/vendor/ui-kit/kit.css'];

/** Returns the complete document of one admin page. `styles` lists the stylesheets of the screen. */
export function renderAdminPage({ title, path, body, styles = [] }) {
  const links = [...SHARED_STYLES, ...styles].map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`).join('');
  const nav = NAV.map((entry) => `<a href="${entry.path}"${entry.path === path ? ' aria-current="page"' : ''}>${escapeHtml(entry.label)}</a>`).join('');
  const head = `<head><meta charset="utf-8"><title>${escapeHtml(title)} - Console</title>${links}</head>`;
  return `<!doctype html><html lang="en">${head}<body><div class="admin"><nav class="admin__nav" aria-label="Admin">${nav}</nav><main>${body}</main></div></body></html>`;
}
