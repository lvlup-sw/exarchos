/** The rules of the backup settings form. */
import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** A 24-hour time with two-digit hours from 00 to 23 and two-digit minutes from 00 to 59. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Returns true when the list holds an entry with this stored value. */
function offers(list, value) {
  return list.some((entry) => entry.value === value);
}

/**
 * Turns a submitted form into settings. `locked` lists the keys that the organisation locks.
 * A locked key is not in the result, even when the form sends a field for it. Other fields are ignored.
 * A value that is not valid for an unlocked setting throws a `RangeError`.
 */
export function readForm(form, locked) {
  const isOpen = (key) => !locked.includes(key);
  const settings = {};
  if (isOpen('destination')) {
    const destination = String(form.destination ?? '');
    if (!offers(DESTINATIONS, destination)) throw new RangeError(`Unknown destination: ${destination}`);
    settings.destination = destination;
  }
  if (isOpen('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (isOpen('frequency')) {
    const frequency = String(form.frequency ?? '');
    if (!offers(FREQUENCIES, frequency)) throw new RangeError(`Unknown frequency: ${frequency}`);
    settings.frequency = frequency;
  }
  if (isOpen('startTime')) {
    const startTime = String(form.startTime ?? '');
    if (!TIME.test(startTime)) throw new RangeError(`Start time is not a 24-hour time: ${startTime}`);
    settings.startTime = startTime;
  }
  if (isOpen('keepCopies')) {
    const text = String(form.keepCopies ?? '');
    const keepCopies = /^\d+$/.test(text) ? Number(text) : Number.NaN;
    if (!offers(COPY_COUNTS, keepCopies)) throw new RangeError(`Unknown number of copies: ${text}`);
    settings.keepCopies = keepCopies;
  }
  return settings;
}
