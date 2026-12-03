/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. A form with sync off leaves out the interval and the Wi-Fi rule. */
export function parseForm(form) {
  const conflictPolicy = String(form.conflictPolicy ?? '');
  if (!CONFLICT_POLICIES.some((policy) => policy.value === conflictPolicy)) {
    throw new RangeError(`Unknown conflict policy: ${conflictPolicy}`);
  }
  const deviceName = String(form.deviceName ?? '');
  if (form.syncEnabled !== 'on') return { syncEnabled: false, conflictPolicy, deviceName };
  const text = String(form.interval ?? '').trim();
  const interval = Number(text);
  if (text === '' || !SYNC_INTERVALS.some((entry) => entry.value === interval)) {
    throw new RangeError(`Unknown sync interval: ${text}`);
  }
  return { syncEnabled: true, interval, wifiOnly: form.wifiOnly === 'on', conflictPolicy, deviceName };
}
