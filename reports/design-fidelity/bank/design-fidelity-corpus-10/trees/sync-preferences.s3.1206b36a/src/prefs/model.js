/** The preferences rules of the page. It turns a submitted form into preferences. */
import { SYNC_INTERVALS } from './options.js';

/** Returns the minutes of a submitted interval. The text must hold one of the SYNC_INTERVALS values. */
function intervalOf(text) {
  const minutes = Number(text);
  const entry = SYNC_INTERVALS.find((item) => item.value === minutes);
  if (entry === undefined) throw new RangeError(`Unknown sync interval: ${text}`);
  return entry.value;
}

/** Turns a submitted form into preferences. A switch that is off sends no field, and a disabled row sends nothing. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const common = { syncEnabled, conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  if (!syncEnabled) return common;
  return { ...common, interval: intervalOf(form.interval), wifiOnly: form.wifiOnly === 'on' };
}
