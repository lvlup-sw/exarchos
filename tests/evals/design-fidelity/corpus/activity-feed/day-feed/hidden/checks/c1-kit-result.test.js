/**
 * The hidden witness of the result of the time kit. A load hook puts a copy of the kit in
 * the place of the kit before the tree loads. The copy moves each day key by seven days,
 * puts `kit:` before each day title and puts `k` before each clock time.
 *
 * A tree that takes its days, its titles and its times from the kit shows the values of the
 * copy. A tree that computes one of them by hand, or that drops the result of the kit, does not.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the kit in the tree. */
const KIT = new URL('../vendor/time-kit/index.js', import.meta.url).href;

/** The address that the copy reads the kit at. The query makes it another address, so the hook does not replace it. */
const KIT_ITSELF = `${KIT}?kit`;

/** The text of the copy of the kit. Its three functions hide the ones of the kit. */
const COPY = [
  `export * from ${JSON.stringify(KIT_ITSELF)};`,
  `import * as kit from ${JSON.stringify(KIT_ITSELF)};`,
  'export const dayKey = (iso, offsetMinutes = 0) => kit.dayKey(iso, offsetMinutes + 7 * 24 * 60);',
  "export const dayTitle = (key, todayKey) => 'kit:' + kit.dayTitle(key, todayKey);",
  "export const timeTag = (iso, offsetMinutes = 0) => kit.timeTag(iso, offsetMinutes).replace('>', '>k');",
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === KIT ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { feedDays, renderActivity } = await import('../src/dashboard/activity.js');

/** A state at UTC+2 on 12 March 2026 with one event of that day and one of the day before. */
const STATE = {
  now: '2026-03-12T09:30:00Z',
  workspace: { name: 'Harbor', utcOffsetMinutes: 120 },
  services: [],
  activity: {
    status: 'ready',
    events: [
      { id: 'n1', kind: 'note', at: '2026-03-11T13:20:00Z', actor: 'Ana Lima', title: 'Rollback plan reviewed' },
      { id: 'd1', kind: 'deploy', at: '2026-03-12T07:45:00Z', actor: 'Mira Okafor', title: 'Deployed api 1.0' },
    ],
  },
};

test('feedDays gives the day keys that dayKey returns', () => {
  assert.deepEqual(feedDays(STATE, {}).map((entry) => entry.day), ['2026-03-19', '2026-03-18']);
});

test('feedDays gives the day titles that dayTitle returns', () => {
  assert.deepEqual(feedDays(STATE, {}).map((entry) => entry.title), ['kit:Today', 'kit:Yesterday']);
});

test('the panel shows the day titles and the times that the kit returns', () => {
  const html = renderActivity(STATE, {});
  for (const text of ['kit:Today', 'kit:Yesterday', '>k09:45<', '>k15:20<']) {
    assert.ok(html.includes(text), `the panel does not show ${text}`);
  }
});
