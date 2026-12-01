/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** The text that a switch sends when it is on. */
const ON = 'on';

/** Returns the interval of a form as a number of minutes. It refuses a value that is not a listed choice. */
function readInterval(text) {
  const minutes = Number(text);
  if (!SYNC_INTERVALS.some((choice) => choice.value === minutes)) throw new RangeError(`not a sync interval: ${String(text)}`);
  return minutes;
}

/** Turns a submitted form into preferences. With sync off, it copies each of the two sync fields that the form holds. */
export function parseForm(form) {
  const result = { syncEnabled: form.syncEnabled === ON, conflictPolicy: String(form.conflictPolicy), deviceName: String(form.deviceName) };
  if (result.syncEnabled) result.interval = readInterval(form.interval);
  else if (form.interval !== undefined) result.interval = Number(form.interval);
  if (result.syncEnabled || form.wifiOnly !== undefined) result.wifiOnly = form.wifiOnly === ON;
  return result;
}
