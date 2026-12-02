/** The hidden witness of the reading of the address field. The harness copies it to `.gold/` in the tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseEmails } from '../src/admin/members/model.js';

test('parseEmails divides the text at commas, semicolons and white space', () => {
  assert.deepEqual(parseEmails('a@x.example,b@x.example;c@x.example d@x.example\ne@x.example\tf@x.example'), ['a@x.example', 'b@x.example', 'c@x.example', 'd@x.example', 'e@x.example', 'f@x.example']);
  assert.deepEqual(parseEmails('  a@x.example ,; \n b@x.example  '), ['a@x.example', 'b@x.example']);
});

test('parseEmails returns each address in lower case', () => {
  assert.deepEqual(parseEmails('Ana@X.Example'), ['ana@x.example']);
});

test('parseEmails keeps the first of two equal addresses and the order of the input', () => {
  assert.deepEqual(parseEmails('b@x.example, a@x.example, B@x.example, c@x.example, a@x.example'), ['b@x.example', 'a@x.example', 'c@x.example']);
});

test('parseEmails returns no address for a text with none', () => {
  assert.deepEqual(parseEmails(''), []);
  assert.deepEqual(parseEmails(' ,; \n'), []);
});
