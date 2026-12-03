/** Q02: eventHref keeps range and kind in query order and puts event last. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { eventHref } from '../src/dashboard/event-detail.js';

test('eventHref keeps range and kind, in query order, and appends event=ev-104 last', () => {
  const query = { range: '7d', kind: 'deploy' };
  assert.deepEqual(Object.keys(query), ['range', 'kind'], 'the condition holds: the query has range then kind');
  assert.equal(
    eventHref(query, 'ev-104'),
    '?range=7d&kind=deploy&event=ev-104',
    'eventHref must return ?range=7d&kind=deploy&event=ev-104 for range=7d, kind=deploy and ev-104'
  );
});
