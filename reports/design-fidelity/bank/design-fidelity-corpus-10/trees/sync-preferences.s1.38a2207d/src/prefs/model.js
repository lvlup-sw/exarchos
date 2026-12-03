/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. A bad interval or conflict policy throws a RangeError. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const conflictPolicy = form.conflictPolicy;
  if (!CONFLICT_POLICIES.some((policy) => policy.value === conflictPolicy)) {
    throw new RangeError(`Unknown conflict policy: ${conflictPolicy}`);
  }
  const result = { syncEnabled, conflictPolicy, deviceName: form.deviceName };
  if (!syncEnabled) return result;
  const interval = Number(form.interval);
  if (form.interval === undefined || form.interval === '' || !SYNC_INTERVALS.some((entry) => entry.value === interval)) {
    throw new RangeError(`Unknown sync interval: ${form.interval}`);
  }
  return { ...result, interval, wifiOnly: form.wifiOnly === 'on' };
}
