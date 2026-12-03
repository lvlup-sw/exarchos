import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lastActiveLabel } from '../src/admin/members/model.js';

const NOW = '2026-03-10T12:00:00Z';
const SIXTY_MINUTES_BACK = '2026-03-10T11:00:00Z';

test('Q14: an activity exactly 60 minutes back reads "1 h ago"', () => {
  assert.equal(
    new Date(NOW).getTime() - new Date(SIXTY_MINUTES_BACK).getTime(),
    60 * 60 * 1000,
    'Q14 condition: the activity is exactly 60 minutes before now'
  );
  assert.equal(
    lastActiveLabel(SIXTY_MINUTES_BACK, NOW),
    '1 h ago',
    'Q14: at exactly 60 minutes the label is "1 h ago", not "Active now"'
  );
});
