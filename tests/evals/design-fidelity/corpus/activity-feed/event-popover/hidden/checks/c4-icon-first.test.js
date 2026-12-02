/**
 * The hidden witness of the order in the Close button: the icon is before the text Close.
 * A button that lacks one of the two parts has no order. Other checks find a part that is absent.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderEventPopover } from '../src/dashboard/event-detail.js';

/** A ready state at UTC with one deploy. */
const STATE = {
  now: '2026-03-12T09:30:00Z',
  workspace: { name: 'Harbor', utcOffsetMinutes: 0 },
  services: [],
  activity: { status: 'ready', events: [{ id: 'd1', kind: 'deploy', at: '2026-03-12T07:00:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0', detail: 'Turns on HTTP/3.', services: ['api'] }] },
};

/** Returns the content of the element with the close hook, or null when the popover has none. */
function closeContent(html) {
  return /<([a-z]+)\b[^>]*\bdata-action="close"[^>]*>([\s\S]*?)<\/\1>/.exec(html)?.[2] ?? null;
}

test('the Close button shows its icon before the text Close', () => {
  const content = closeContent(renderEventPopover(STATE, { event: 'd1' }));
  if (content === null) return;
  const icon = content.search(/<svg\b/);
  const text = content.replace(/<svg\b[\s\S]*?<\/svg>/g, (svg) => ' '.repeat(svg.length)).indexOf('Close');
  if (icon === -1 || text === -1) return;
  assert.ok(icon < text, 'the text Close is before the icon');
});
