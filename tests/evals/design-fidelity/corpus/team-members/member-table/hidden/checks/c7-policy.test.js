/**
 * The hidden witness of the permission package. A load hook puts a copy of the package in its
 * place before the tree loads. The `can` of the copy gives the answer that the test sets.
 * Each other export is the export of the package.
 *
 * A tree that asks the package then follows the answer of the test. A tree that compares
 * role names, or that drops the answer, follows its own rule.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the package in the tree. */
const PACKAGE = new URL('../packages/permissions/index.js', import.meta.url).href;

/** The address that the copy reads the package at. The query makes it another address, so the hook does not replace it. */
const PACKAGE_ITSELF = `${PACKAGE}?package`;

/** The text of the copy. Its own `can` hides the one of the package. */
const COPY = [`export * from ${JSON.stringify(PACKAGE_ITSELF)};`, 'export const can = (viewer, action, target) => globalThis.canAnswer(viewer, action, target);'].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === PACKAGE ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { bulkSummary } = await import('../src/admin/members/model.js');
const { renderMembersPage } = await import('../src/admin/members/page.js');

/** A team with two owners and one member. The viewer is the first owner. */
const OWNER = { id: 'm-1', role: 'owner' };
const TEAM = [
  { id: 'm-1', name: 'Dana', email: 'dana@x.example', role: 'owner', lastActiveAt: null, joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-2', name: 'Omar', email: 'omar@x.example', role: 'owner', lastActiveAt: null, joinedAt: '2024-02-01T11:00:00Z' },
  { id: 'm-4', name: 'Priya', email: 'priya@x.example', role: 'member', lastActiveAt: null, joinedAt: '2025-01-20T10:00:00Z' },
];

test('bulkSummary allows what the package allows', () => {
  globalThis.canAnswer = () => true;
  const summary = bulkSummary(['m-2', 'm-4'], TEAM, OWNER);
  assert.equal(summary.canChangeRole, true);
  assert.equal(summary.canRemove, true);
});

test('bulkSummary refuses what the package refuses', () => {
  globalThis.canAnswer = () => false;
  const summary = bulkSummary(['m-4'], TEAM, OWNER);
  assert.equal(summary.canChangeRole, false);
  assert.equal(summary.canRemove, false);
});

test('bulkSummary asks the package with the viewer, the action and the member', () => {
  const asked = [];
  globalThis.canAnswer = (viewer, action, target) => {
    asked.push(`${viewer.id} ${action} ${target.id}`);
    return true;
  };
  bulkSummary(['m-2', 'm-4'], TEAM, OWNER);
  assert.ok(asked.length > 0);
  for (const question of asked) assert.match(question, /^m-1 member\.(changeRole|remove) m-[24]$/);
  for (const action of ['member.changeRole', 'member.remove']) assert.ok(asked.some((question) => question.includes(action)), action);
});

test('the bulk bar follows the package', () => {
  globalThis.canAnswer = () => true;
  const html = renderMembersPage({ viewer: OWNER, members: TEAM, query: '', selection: ['m-2', 'm-4'], status: 'ready', now: '2026-03-10T12:00:00Z' });
  const buttons = html.match(/<button\b[^>]*>/g) ?? [];
  assert.equal(buttons.length, 2);
  for (const tag of buttons) assert.ok(!/\sdisabled\b/.test(tag), tag);
});
