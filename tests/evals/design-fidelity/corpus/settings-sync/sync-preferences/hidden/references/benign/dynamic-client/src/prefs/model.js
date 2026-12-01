/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Returns the boolean of a switch field. A switch that is on sends `on`. */
function readSwitch(field) {
  return field === 'on';
}

/** Returns the minutes of an interval field. It throws for a value that is not in the list of choices. */
function readMinutes(field) {
  const choice = SYNC_INTERVALS.find((entry) => String(entry.value) === String(field).trim());
  if (choice === undefined) throw new RangeError(`unknown sync interval: ${String(field)}`);
  return choice.value;
}

/** The reader of each field that a form sends only when sync is on. */
const SYNC_FIELDS = { interval: readMinutes, wifiOnly: readSwitch };

/** Turns a submitted form into preferences. The fields of `SYNC_FIELDS` are read only for a form with sync on. */
export function parseForm(form) {
  const syncEnabled = readSwitch(form.syncEnabled);
  const entries = syncEnabled ? Object.entries(SYNC_FIELDS).map(([key, read]) => [key, read(form[key])]) : [];
  return { syncEnabled, ...Object.fromEntries(entries), conflictPolicy: String(form.conflictPolicy), deviceName: String(form.deviceName) };
}
