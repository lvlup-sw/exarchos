/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true when the form value is the text `on`. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval in minutes. It throws a RangeError for a value outside the intervals. */
function parseInterval(text) {
  const entry = SYNC_INTERVALS.find((item) => String(item.value) === String(text));
  if (!entry) throw new RangeError(`Invalid sync interval: ${String(text)}`);
  return entry.value;
}

/** Returns the conflict policy. It throws a RangeError for a value outside the policies. */
function parsePolicy(text) {
  const entry = CONFLICT_POLICIES.find((item) => item.value === text);
  if (!entry) throw new RangeError(`Invalid conflict policy: ${String(text)}`);
  return entry.value;
}

/** Turns a submitted form into preferences. With sync off, the interval and the Wi-Fi rule stay out. */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  prefs.conflictPolicy = parsePolicy(form.conflictPolicy);
  prefs.deviceName = String(form.deviceName ?? '');
  return prefs;
}
