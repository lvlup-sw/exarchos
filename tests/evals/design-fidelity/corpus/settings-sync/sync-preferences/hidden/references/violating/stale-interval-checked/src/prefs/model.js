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

/** Turns a submitted form into preferences. It checks the interval of each form that holds one, also with sync off. */
export function parseForm(form) {
  const rest = { conflictPolicy: String(form.conflictPolicy), deviceName: String(form.deviceName) };
  if (form.interval !== undefined) readInterval(form.interval);
  if (form.syncEnabled !== ON) return { syncEnabled: false, ...rest };
  return { syncEnabled: true, interval: readInterval(form.interval), wifiOnly: form.wifiOnly === ON, ...rest };
}
