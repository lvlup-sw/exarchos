/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true when the form value is `on`. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval of the text as a number, or throws a RangeError. */
function parseInterval(text) {
  const entry = SYNC_INTERVALS.find((item) => String(item.value) === String(text).trim());
  if (!entry) throw new RangeError(`Invalid sync interval: ${text}`);
  return entry.value;
}

/** Returns the policy of the text, or throws a RangeError. */
function parsePolicy(text) {
  const entry = CONFLICT_POLICIES.find((item) => item.value === text);
  if (!entry) throw new RangeError(`Invalid conflict policy: ${text}`);
  return entry.value;
}

/** Turns a submitted form into preferences. With sync off, the interval and the Wi-Fi rule stay out. */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    if (form.interval !== undefined) prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  if (form.conflictPolicy !== undefined) prefs.conflictPolicy = parsePolicy(form.conflictPolicy);
  if (form.deviceName !== undefined) prefs.deviceName = String(form.deviceName);
  return prefs;
}
