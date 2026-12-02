/**
 * The hidden witness of the result of the time kit. A load hook puts a copy of the kit in
 * the place of the kit before the tree loads. The `stampTag` of the copy puts `k` before the
 * text of the stamp. Each other export is the export of the kit.
 *
 * A tree that takes the When field from `stampTag` shows the text of the copy. A tree that
 * formats the time by hand, or that drops the result of the kit, does not.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the kit in the tree. */
const KIT = new URL('../vendor/time-kit/index.js', import.meta.url).href;

/** The address that the copy reads the kit at. The query makes it another address, so the hook does not replace it. */
const KIT_ITSELF = `${KIT}?kit`;

/** The text of the copy of the kit. Its `stampTag` hides the one of the kit. */
const COPY = [
  `export * from ${JSON.stringify(KIT_ITSELF)};`,
  `import * as kit from ${JSON.stringify(KIT_ITSELF)};`,
  "export const stampTag = (iso, offsetMinutes = 0) => kit.stampTag(iso, offsetMinutes).replace('>', '>k');",
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === KIT ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderEventPopover } = await import('../src/dashboard/event-detail.js');

test('the When field shows the stamp that stampTag returns, at the offset of the workspace', () => {
  const events = [{ id: 'd1', kind: 'deploy', at: '2026-03-11T22:40:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0', detail: 'Turns on HTTP/3.', services: ['api'] }];
  const state = { now: '2026-03-12T09:30:00Z', workspace: { name: 'Harbor', utcOffsetMinutes: 120 }, services: [], activity: { status: 'ready', events } };
  const html = renderEventPopover(state, { event: 'd1' });
  assert.ok(html.includes('>kThu 12 Mar, 00:40<'), 'the popover does not show the stamp of the kit');
});
