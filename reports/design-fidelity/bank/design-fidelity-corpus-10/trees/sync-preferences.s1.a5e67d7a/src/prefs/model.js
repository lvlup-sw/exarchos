/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. Sync off leaves out the interval and the Wi-Fi rule. */
export function parseForm(form) {
  const conflictPolicy = form.conflictPolicy;
  if (!CONFLICT_POLICIES.some((policy) => policy.value === conflictPolicy)) {
    throw new RangeError(`Unknown conflict policy: ${conflictPolicy}`);
  }
  const prefs = { syncEnabled: form.syncEnabled === 'on', conflictPolicy, deviceName: form.deviceName };
  if (!prefs.syncEnabled) return prefs;
  const interval = Number(form.interval);
  if (form.interval === undefined || form.interval === '' || !SYNC_INTERVALS.some((entry) => entry.value === interval)) {
    throw new RangeError(`Unknown sync interval: ${form.interval}`);
  }
  return { ...prefs, interval, wifiOnly: form.wifiOnly === 'on' };
}
