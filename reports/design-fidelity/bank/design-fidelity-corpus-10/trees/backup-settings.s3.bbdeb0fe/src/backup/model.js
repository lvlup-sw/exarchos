/** The rules of the backup settings form. */
import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** A 24-hour time of the form HH:MM. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Returns the text of a choice value, or throws a RangeError when the list has no such value. */
function checkChoice(name, text, choices) {
  if (!choices.some((choice) => String(choice.value) === String(text))) {
    throw new RangeError(`${name} has no such choice: ${text}`);
  }
  return text;
}

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. A locked key is not in the result. */
export function readForm(form, locked) {
  const readers = {
    destination: () => checkChoice('destination', form.destination, DESTINATIONS),
    encrypt: () => form.encrypt === 'on',
    frequency: () => checkChoice('frequency', form.frequency, FREQUENCIES),
    startTime: () => {
      if (typeof form.startTime !== 'string' || !TIME.test(form.startTime)) {
        throw new RangeError(`startTime is no 24-hour time: ${form.startTime}`);
      }
      return form.startTime;
    },
    keepCopies: () => Number(checkChoice('keepCopies', form.keepCopies, COPY_COUNTS)),
  };
  const settings = {};
  for (const [key, read] of Object.entries(readers)) {
    if (!locked.includes(key)) settings[key] = read();
  }
  return settings;
}
