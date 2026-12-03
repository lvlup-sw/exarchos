/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true when the form field holds the value `on`. */
function isOn(value) {
  return value === 'on';
}

/** Turns a submitted form into preferences. An interval or policy outside its list throws a RangeError. */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    if (form.interval !== undefined) {
      const entry = SYNC_INTERVALS.find((item) => String(item.value) === String(form.interval));
      if (!entry) throw new RangeError(`Unknown sync interval: ${form.interval}`);
      prefs.interval = entry.value;
    }
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  if (form.conflictPolicy !== undefined) {
    const entry = CONFLICT_POLICIES.find((item) => item.value === form.conflictPolicy);
    if (!entry) throw new RangeError(`Unknown conflict policy: ${form.conflictPolicy}`);
    prefs.conflictPolicy = entry.value;
  }
  if (form.deviceName !== undefined) prefs.deviceName = String(form.deviceName);
  return prefs;
}
