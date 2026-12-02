/**
 * The hidden witness of the permission package. A load hook puts a copy of the package in its
 * place before the tree loads. The `can` and the `assignableRoles` of the copy give the answers
 * that the test sets. Each other export is the export of the package.
 *
 * A tree that asks the package then follows the answers of the test. A tree that compares
 * role names, or that drops an answer, follows its own rule.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the package in the tree. */
const PACKAGE = new URL('../packages/permissions/index.js', import.meta.url).href;

/** The address that the copy reads the package at. The query makes it another address, so the hook does not replace it. */
const PACKAGE_ITSELF = `${PACKAGE}?package`;

/** The text of the copy. Its two functions hide the ones of the package. */
const COPY = [
  `export * from ${JSON.stringify(PACKAGE_ITSELF)};`,
  'export const can = (viewer, action, target) => globalThis.canAnswer(viewer, action, target);',
  'export const assignableRoles = (viewer) => globalThis.rolesAnswer(viewer);',
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === PACKAGE ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderInviteDialog, renderPendingInvitations } = await import('../src/admin/members/invite.js');

/** The viewer, a team and two invitations. */
const NOW = '2026-03-10T12:00:00Z';
const ADMIN = { id: 'm-3', role: 'admin' };
const CONTEXT = { seatLimit: 10, members: [{ id: 'm-3', name: 'Bea', email: 'bea@x.example', role: 'admin' }], invitations: [] };
const INVITATIONS = [
  { id: 'i-1', email: 'kai@y.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
  { id: 'i-2', email: 'lena@y.example', role: 'admin', sentAt: '2026-03-08T12:00:00Z' },
];

/** Returns the value of each option of the role field of a dialog. */
function roleValues(html) {
  const select = /<select\b[^>]*\bname="role"[^>]*>(.*?)<\/select>/s.exec(html);
  return [...(select === null ? '' : select[1]).matchAll(/<option\b[^>]*\bvalue="([^"]*)"/g)].map((match) => match[1]);
}

/** Returns the opening tag of each button of a document. */
function buttonTags(html) {
  return html.match(/<button\b[^>]*>/g) ?? [];
}

test('the role field offers the roles that the package gives', () => {
  globalThis.canAnswer = () => true;
  globalThis.rolesAnswer = () => ['viewer'];
  assert.deepEqual(roleValues(renderInviteDialog({ viewer: ADMIN, context: CONTEXT, now: NOW })), ['viewer']);
  globalThis.rolesAnswer = () => ['owner', 'member'];
  assert.deepEqual(roleValues(renderInviteDialog({ viewer: ADMIN, context: CONTEXT, now: NOW })), ['owner', 'member']);
});

test('the role field asks the package with the viewer', () => {
  const asked = [];
  globalThis.rolesAnswer = (viewer) => {
    asked.push(viewer.id);
    return ['member'];
  };
  renderInviteDialog({ viewer: ADMIN, context: CONTEXT, now: NOW });
  assert.deepEqual([...new Set(asked)], ['m-3']);
});

test('each button of an invitation is enabled when the package allows the action', () => {
  globalThis.canAnswer = () => true;
  const tags = buttonTags(renderPendingInvitations({ viewer: ADMIN, invitations: INVITATIONS, now: NOW }));
  assert.equal(tags.length, 4);
  for (const tag of tags) assert.ok(!/\sdisabled\b/.test(tag), tag);
});

test('the pending invitations ask the package with the viewer, the action and the invitation', () => {
  const asked = [];
  globalThis.canAnswer = (viewer, action, target) => {
    asked.push(`${viewer.id} ${action} ${target.id}`);
    return true;
  };
  renderPendingInvitations({ viewer: ADMIN, invitations: INVITATIONS, now: NOW });
  for (const question of ['m-3 invitation.resend i-1', 'm-3 invitation.revoke i-1', 'm-3 invitation.resend i-2', 'm-3 invitation.revoke i-2']) {
    assert.ok(asked.includes(question), question);
  }
});
