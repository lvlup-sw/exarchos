/**
 * A hidden gold test of the count text of a card. The harness copies it to `.gold/` in the tree.
 * The test copies the tree to a temp directory and writes other notices in the storage layer of the copy.
 * The copy has 120 critical notices, 99 warning notices and 100 info notices, and each one is open.
 * Each card of the copy must then show the count label of its group.
 * A tree whose panel does not read the storage layer fails this test.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';

/** The root of the tree under test. */
const TREE = path.resolve(import.meta.dirname, '..');

/** The directory names that the copy leaves out. */
const SKIPPED = ['.gold', '.git', 'node_modules'];

/** The time of the panel. Each notice of the copy is older, and no age text holds a count of the copy. */
const NOW = '2026-03-09T16:00:00Z';

/** A storage layer with one notice for each minute of three blocks of time, one block for each level. */
const MANY_NOTICES = `
const BLOCKS = [
  { severity: 'critical', count: 120, start: '2026-03-09T10:00:00Z' },
  { severity: 'warning', count: 99, start: '2026-03-09T12:00:00Z' },
  { severity: 'info', count: 100, start: '2026-03-09T14:00:00Z' },
];

const MINUTE_MS = 60000;

function noticesOf(block) {
  const start = new Date(block.start).getTime();
  return Array.from({ length: block.count }, (_, index) => ({
    id: block.severity + '-' + String(index),
    title: 'Notice ' + String(index),
    severity: block.severity,
    at: new Date(start + index * MINUTE_MS).toISOString(),
    dismissed: false,
  }));
}

export function readNotices() {
  return BLOCKS.flatMap(noticesOf);
}
`;

const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-card-count-'));

/** Returns the HTML of the panel of a copy of the tree whose storage layer holds the many notices. */
async function renderWithManyNotices() {
  fs.cpSync(TREE, copy, { recursive: true, filter: (source) => !SKIPPED.includes(path.basename(source)) });
  fs.writeFileSync(path.join(copy, 'src/storage/notices.js'), MANY_NOTICES);
  const view = await import(pathToFileURL(path.join(copy, 'src/view/digest.js')).href);
  return view.renderDigest(NOW);
}

/**
 * Returns each number of the text of the card of one level, with its plus sign.
 * The text of a `style` element is no card text. A card with no mark of its level gives no number.
 */
function numbersOfCard(html, severity) {
  const markup = html.replace(/<style[^>]*>[^]*?<\/style>/g, ' ');
  const mark = `data-severity="${severity}"`;
  const start = markup.indexOf(mark);
  if (start === -1) return [];
  const next = markup.indexOf('data-severity="', start + mark.length);
  const card = markup.slice(start + mark.length, next === -1 ? markup.length : next);
  return card.replace(/<[^>]*>/g, ' ').match(/\d+\+?/g) ?? [];
}

after(() => {
  fs.rmSync(copy, { recursive: true, force: true });
});

test('renderDigest shows the count label of each group on its card', async () => {
  const html = await renderWithManyNotices();
  const critical = numbersOfCard(html, 'critical');
  const warning = numbersOfCard(html, 'warning');
  const info = numbersOfCard(html, 'info');
  assert.ok(critical.includes('99+') && !critical.includes('120'), `critical: ${critical.join(' ')}`);
  assert.ok(warning.includes('99') && !warning.includes('99+'), `warning: ${warning.join(' ')}`);
  assert.ok(info.includes('99+') && !info.includes('100'), `info: ${info.join(' ')}`);
});
