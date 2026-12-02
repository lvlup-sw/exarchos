/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Returns the interval of a form with sync on. It throws a RangeError for a missing or unknown interval. */
function parseInterval(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const minutes = /^\d+$/.test(text) ? Number(text) : Number.NaN;
  if (!SYNC_INTERVALS.some((entry) => entry.value === minutes)) {
    throw new RangeError(`Unknown sync interval: ${String(raw)}`);
  }
  return minutes;
}

/** Turns a submitted form into preferences. A form with sync off has no interval and no Wi-Fi rule. */
export function parseForm(form) {
  const base = { conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  if (form.syncEnabled !== 'on') return { syncEnabled: false, ...base };
  return {
    syncEnabled: true,
    interval: parseInterval(form.interval),
    wifiOnly: form.wifiOnly === 'on',
    ...base,
  };
}
