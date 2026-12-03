/** The preferences rules of the page. A form turns into preferences here. */
import { SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. With sync off, the interval and the Wi-Fi rule are left out. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  if (!syncEnabled) {
    return { syncEnabled, conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  }
  const interval = Number(form.interval);
  if (!SYNC_INTERVALS.some((option) => option.value === interval)) {
    throw new RangeError(`interval must be one of ${SYNC_INTERVALS.map((option) => option.value).join(', ')}: ${form.interval}`);
  }
  return {
    syncEnabled,
    interval,
    wifiOnly: form.wifiOnly === 'on',
    conflictPolicy: form.conflictPolicy,
    deviceName: form.deviceName,
  };
}
