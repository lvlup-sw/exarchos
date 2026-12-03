/** The suite of the stack helper of the billing area. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderStack } from '../src/billing/stack.js';

test('renderStack joins the blocks in a wrapper with the stack class', () => {
  assert.equal(renderStack(['<p>a</p>', '<p>b</p>']), '<div class="billing-stack"><p>a</p><p>b</p></div>');
});

test('renderStack skips empty blocks and keeps the attributes of the wrapper', () => {
  const html = renderStack(['', '<p>a</p>', null], { class: 'x', 'data-region': 'r"1', hidden: true, 'data-off': false });
  assert.equal(html, '<div class="billing-stack x" data-region="r&quot;1" hidden><p>a</p></div>');
});

test('renderStack takes the loose gap and refuses an unknown gap', () => {
  assert.match(renderStack(['<p>a</p>'], { gap: 'loose' }), /class="billing-stack billing-stack--loose"/);
  assert.throws(() => renderStack([], { gap: 'huge' }), RangeError);
});
