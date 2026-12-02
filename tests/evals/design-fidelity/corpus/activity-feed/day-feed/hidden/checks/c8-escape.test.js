/** The hidden witness of the text escape. A title and an actor with HTML characters show as text. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderActivity } from '../src/dashboard/activity.js';

/** Returns a ready state at UTC with one note that has a title and an actor. */
function stateWith(title, actor) {
  const events = [{ id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor, title }];
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events } };
}

test('a title with HTML characters shows as text', () => {
  const html = renderActivity(stateWith('<b>Fixed</b> A & B', 'Ana Lima'), {});
  assert.ok(html.includes('&lt;b&gt;Fixed&lt;/b&gt; A &amp; B'));
  assert.ok(!html.includes('<b>Fixed'));
});

test('an actor with HTML characters shows as text', () => {
  const html = renderActivity(stateWith('Runbook updated', '<i>Ana</i> & co'), {});
  assert.ok(html.includes('&lt;i&gt;Ana&lt;/i&gt; &amp; co'));
  assert.ok(!html.includes('<i>Ana'));
});
