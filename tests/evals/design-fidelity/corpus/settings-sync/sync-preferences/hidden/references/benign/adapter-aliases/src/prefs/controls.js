/** The rows and the buttons of the page. The input kit builds each one. */
import { actionButton, choiceField, switchField, textField } from '#input-kit';

/** Returns one switch row of the kit. */
export function toggleRow(options) {
  return switchField(options);
}

/** Returns one choice row of the kit. */
export function listRow(options) {
  return choiceField(options);
}

/** Returns one text row of the kit. */
export function textRow(options) {
  return textField(options);
}

/** Returns one button of the kit. */
export function formButton(options) {
  return actionButton(options);
}
