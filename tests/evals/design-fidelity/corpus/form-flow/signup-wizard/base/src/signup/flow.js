/** The rules of the sign-up flow. The three functions are not written yet. */

/** Returns the errors of one step, by field key. */
export function validateStep(stepId, values) {
  throw new Error(`validateStep is not written yet: ${stepId} ${JSON.stringify(values)}`);
}

/** Returns the id of the step that follows one step. */
export function nextStep(stepId, values) {
  throw new Error(`nextStep is not written yet: ${stepId} ${JSON.stringify(values)}`);
}

/** Returns the id of the step before one step. */
export function previousStep(stepId) {
  throw new Error(`previousStep is not written yet: ${stepId}`);
}
