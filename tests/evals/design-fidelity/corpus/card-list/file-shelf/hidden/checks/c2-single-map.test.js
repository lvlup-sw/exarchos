/**
 * The hidden witness of the single map of file types. It changes `FILE_GLYPHS` before the
 * shelf loads. A change with one map draws the glyphs of the changed map.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { FILE_GLYPHS } = await import('../src/config/file-types.js');
FILE_GLYPHS.mov = 'film';
FILE_GLYPHS.png = 'archive';
const { renderFileShelf } = await import('../src/shelf/shelf.js');

/** Returns a complete file of one type. */
function fileOf(type) {
  return { id: `h-${type}`, name: `sample.${type}`, type, bytes: 4096, owner: 'Sam Reyes' };
}

test('renderFileShelf draws the glyph of a file type that the portal added to FILE_GLYPHS', () => {
  assert.match(renderFileShelf([fileOf('mov')]), /data-glyph="film"/);
});

test('renderFileShelf draws the glyph that the portal gave to a known file type', () => {
  const html = renderFileShelf([fileOf('png')]);
  assert.match(html, /data-glyph="archive"/);
  assert.doesNotMatch(html, /data-glyph="image"/);
});
