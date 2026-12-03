/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true when the form value is the text on. */
function isOn(value) {
  return value === 'on';
}

/** Returns the text of the policy, or throws a RangeError when the list has no such policy. */
function readPolicy(text) {
  if (!CONFLICT_POLICIES.some((policy) => policy.value === text)) {
    throw new RangeError(`Unknown conflict policy: ${text}`);
  }
  return text;
}

/** Returns the interval in minutes, or throws a RangeError when the list has no such interval. */
function readInterval(text) {
  const entry = SYNC_INTERVALS.find((interval) => String(interval.value) === String(text).trim());
  if (!entry) throw new RangeError(`Unknown sync interval: ${text}`);
  return entry.value;
}

/** Turns a submitted form into preferences. Sync off leaves out the interval and the Wi-Fi rule. */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = readInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  prefs.conflictPolicy = readPolicy(form.conflictPolicy);
  const deviceName = typeof form.deviceName === 'string' ? form.deviceName.trim() : '';
  if (deviceName !== '') prefs.deviceName = deviceName;
  return prefs;
}
