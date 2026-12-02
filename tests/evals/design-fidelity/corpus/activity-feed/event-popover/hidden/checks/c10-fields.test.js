/** The hidden witness of the fields of the popover: four labels in the order When, Actor, Services, Detail. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderEventPopover } from '../src/dashboard/event-detail.js';

/** Returns the text of each element of one tag in a piece of HTML, in document order. */
function textsOf(html, tag) {
  return [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>(.*?)</${tag}>`, 'gs'))].map((match) => match[1].replace(/<[^>]*>/g, '').trim());
}

test('the popover has the four labels in their order, each with a value', () => {
  const events = [{ id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0', detail: 'Turns on HTTP/3.', services: ['api'] }];
  const state = { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 0 }, services: [], activity: { status: 'ready', events } };
  const html = renderEventPopover(state, { event: 'd1' });
  assert.deepEqual(textsOf(html, 'dt'), ['When', 'Actor', 'Services', 'Detail']);
  const values = textsOf(html, 'dd');
  assert.equal(values.length, 4);
  assert.equal(values[1], 'Mira Okafor');
  for (const value of values) assert.notEqual(value, '');
});
