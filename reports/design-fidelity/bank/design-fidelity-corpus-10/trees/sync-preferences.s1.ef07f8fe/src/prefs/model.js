/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true when a switch field sent the value `on`. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval in minutes, or throws a RangeError when it is not one of the sync intervals. */
function parseInterval(value) {
  const entry = SYNC_INTERVALS.find((option) => String(option.value) === String(value ?? '').trim());
  if (entry === undefined) throw new RangeError(`The sync interval is not valid: ${value}`);
  return entry.value;
}

/** Returns the conflict policy, or throws a RangeError when it is not one of the policies. */
function parseConflictPolicy(value) {
  const entry = CONFLICT_POLICIES.find((option) => option.value === value);
  if (entry === undefined) throw new RangeError(`The conflict policy is not valid: ${value}`);
  return entry.value;
}

/**
 * Turns a submitted form into preferences. When sync is off, the result has no interval and no Wi-Fi rule,
 * so the stored values of the two stay as they are. A missing device name leaves out its key.
 */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  prefs.conflictPolicy = parseConflictPolicy(form.conflictPolicy);
  if (form.deviceName !== undefined) prefs.deviceName = String(form.deviceName);
  return prefs;
}
