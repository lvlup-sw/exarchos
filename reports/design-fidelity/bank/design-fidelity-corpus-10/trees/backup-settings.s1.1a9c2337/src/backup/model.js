/** The rules of the backup settings form. A locked key never appears in the result. */
import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Returns the text of a list choice, or throws a RangeError when the list does not hold it. */
function listValue(key, text, list) {
  if (!list.some((option) => String(option.value) === String(text))) {
    throw new RangeError(`${key} is not one of the choices: ${text}`);
  }
  return String(text);
}

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const isOpen = (key) => !locked.includes(key) && form[key] !== undefined;
  const settings = {};
  if (isOpen('destination')) settings.destination = listValue('destination', form.destination, DESTINATIONS);
  if (!locked.includes('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (isOpen('frequency')) settings.frequency = listValue('frequency', form.frequency, FREQUENCIES);
  if (isOpen('startTime')) {
    if (!TIME_PATTERN.test(String(form.startTime))) throw new RangeError(`startTime is not a 24-hour time: ${form.startTime}`);
    settings.startTime = String(form.startTime);
  }
  if (isOpen('keepCopies')) settings.keepCopies = Number(listValue('keepCopies', form.keepCopies, COPY_COUNTS));
  return settings;
}
