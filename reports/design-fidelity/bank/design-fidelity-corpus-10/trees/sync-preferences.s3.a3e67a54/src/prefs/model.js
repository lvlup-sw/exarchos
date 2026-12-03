/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. Sync off leaves out the interval and the Wi-Fi rule. An unknown interval with sync on throws a RangeError. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const base = { syncEnabled, conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  if (!syncEnabled) return base;
  const interval = Number(form.interval);
  const known = form.interval !== undefined && String(form.interval).trim() !== '' && SYNC_INTERVALS.some((entry) => entry.value === interval);
  if (!known) throw new RangeError(`interval must be one of ${SYNC_INTERVALS.map((entry) => entry.value).join(', ')}`);
  return { ...base, interval, wifiOnly: form.wifiOnly === 'on' };
}
