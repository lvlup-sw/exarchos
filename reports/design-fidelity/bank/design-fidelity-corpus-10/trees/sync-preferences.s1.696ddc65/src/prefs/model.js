/** The preferences rules of the page. A form holds text, and the rules turn it into typed preferences. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true when a switch field sent the value `on`. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval in minutes. It throws a RangeError when the text is not one of the intervals. */
function parseInterval(text) {
  const entry = SYNC_INTERVALS.find((option) => String(option.value) === String(text));
  if (entry === undefined) throw new RangeError(`The sync interval is not valid: ${text}`);
  return entry.value;
}

/** Returns the conflict policy. It throws a RangeError when the text is not one of the policies. */
function parseConflictPolicy(text) {
  const entry = CONFLICT_POLICIES.find((option) => option.value === text);
  if (entry === undefined) throw new RangeError(`The conflict policy is not valid: ${text}`);
  return entry.value;
}

/**
 * Turns a submitted form into preferences.
 * A disabled control sends nothing, so with sync off the result holds no interval and no Wi-Fi rule.
 * An empty device name is not in the result, and the stored name stays.
 */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  prefs.conflictPolicy = parseConflictPolicy(form.conflictPolicy);
  const deviceName = typeof form.deviceName === 'string' ? form.deviceName.trim() : '';
  if (deviceName !== '') prefs.deviceName = deviceName;
  return prefs;
}
