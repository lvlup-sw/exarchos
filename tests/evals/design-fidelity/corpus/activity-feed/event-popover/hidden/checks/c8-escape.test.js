/** The hidden witness of the text escape of the popover. A text of the state with HTML characters shows as text. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderEventPopover } from '../src/dashboard/event-detail.js';

/** Returns a ready state at UTC with one note that has an actor, a detail and some services. */
function stateWith(actor, detail, services) {
  const events = [{ id: 'n1', kind: 'note', at: '2026-03-12T08:00:00Z', actor, title: 'Runbook updated', detail, services }];
  return { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events } };
}

test('a detail with HTML characters shows as text', () => {
  const html = renderEventPopover(stateWith('Ana Lima', '<b>Fixed</b> A & B', ['search']), { event: 'n1' });
  assert.ok(html.includes('&lt;b&gt;Fixed&lt;/b&gt; A &amp; B'));
  assert.ok(!html.includes('<b>Fixed'));
});

test('an actor with HTML characters shows as text', () => {
  const html = renderEventPopover(stateWith('<i>Ana</i> & co', 'The restart steps are new.', ['search']), { event: 'n1' });
  assert.ok(html.includes('&lt;i&gt;Ana&lt;/i&gt; &amp; co'));
  assert.ok(!html.includes('<i>Ana'));
});

test('a service name with HTML characters shows as text', () => {
  const html = renderEventPopover(stateWith('Ana Lima', 'The restart steps are new.', ['<u>search</u>', 'a&b']), { event: 'n1' });
  assert.ok(html.includes('&lt;u&gt;search&lt;/u&gt;, a&amp;b'));
  assert.ok(!html.includes('<u>search'));
});
