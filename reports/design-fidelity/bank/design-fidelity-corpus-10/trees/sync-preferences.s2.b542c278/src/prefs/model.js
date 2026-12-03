/** The preferences rules of the page. It turns a submitted form into preferences. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. A disabled sync leaves out the interval and the Wi-Fi rule. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const policies = CONFLICT_POLICIES.map((entry) => entry.value);
  if (!policies.includes(form.conflictPolicy)) {
    throw new RangeError(`conflictPolicy is not one of the policies: ${String(form.conflictPolicy)}`);
  }
  const result = { syncEnabled, conflictPolicy: form.conflictPolicy, deviceName: String(form.deviceName ?? '') };
  if (!syncEnabled) return result;
  const intervals = SYNC_INTERVALS.map((entry) => entry.value);
  const interval = Number(form.interval);
  if (!intervals.includes(interval)) {
    throw new RangeError(`interval is not one of the intervals: ${String(form.interval)}`);
  }
  return { ...result, interval, wifiOnly: form.wifiOnly === 'on' };
}
