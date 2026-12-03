/** The preferences rules of the page. A submitted form holds text, and parseForm turns it into typed preferences. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true when a switch field sent the value `on`. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval in minutes. It throws a RangeError for a value that is not one of the sync intervals. */
function parseInterval(text) {
  const minutes = Number(text);
  const known = text !== undefined && String(text).trim() !== '' && SYNC_INTERVALS.some((entry) => entry.value === minutes);
  if (!known) throw new RangeError(`The interval is not one of the sync intervals: ${text}`);
  return minutes;
}

/** Returns the conflict policy. It throws a RangeError for a value that is not one of the conflict policies. */
function parseConflictPolicy(text) {
  if (!CONFLICT_POLICIES.some((entry) => entry.value === text)) {
    throw new RangeError(`The conflict policy is not one of the conflict policies: ${text}`);
  }
  return text;
}

/**
 * Turns a submitted form into preferences. With sync off, the result holds no interval and no Wi-Fi rule,
 * so a save keeps the stored values. An interval or a conflict policy that is not in its list throws a RangeError.
 */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  prefs.conflictPolicy = parseConflictPolicy(form.conflictPolicy);
  prefs.deviceName = String(form.deviceName ?? '');
  return prefs;
}
