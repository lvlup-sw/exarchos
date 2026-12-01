# Sign-up wizard

A new customer makes an account in three steps. Each step is one short form.

## The steps

| Step id | Label | Fields |
|---|---|---|
| `account` | Account | `email`, `password` |
| `profile` | Profile | `displayName` |
| `workspace` | Workspace | `workspaceName` |

## The fields

| Key | Label | Input type | Rules, in this order |
|---|---|---|---|
| `email` | Email address | `email` | required, then a valid email address |
| `password` | Password | `password` | required, then 8 characters or more |
| `displayName` | Display name | `text` | required, then 30 characters or fewer |
| `workspaceName` | Workspace name | `text` | required, then 3 characters or more |

## What to build

- `validateStep(stepId, values)` in `src/signup/flow.js` returns the errors of one step as an object. Each key is the key of a field that fails a rule, and its value is the message of the first rule that fails. A step with no error gives `{}`.
- `nextStep(stepId, values)` in `src/signup/flow.js` returns the id of the next step, in the order of the table, and `done` after the last step. When the step has an error, it returns `stepId`: the person stays on the step.
- `previousStep(stepId)` in `src/signup/flow.js` returns the id of the step before. The first step has no step before it, so `previousStep` returns the first step.
- `renderWizard({ step, values, submitted })` in `src/signup/view/wizard.js` returns the HTML of the form at one step. `submitted` is true after the person pressed Continue on that step.
- The form shows, from top to bottom: the step list with the three steps in the order of the table, the label of the step as the title, the fields of the step in the order of the table, and the two buttons. Back comes before Continue.
- In the step list, the current step has `aria-current="step"`, the brand colour and the semibold weight. Each other step has the muted colour.
- Each input shows the value of its field from `values`. A value can hold each character, also `"` and `<`, and the input shows the complete value.
- When `submitted` is true, each field with an error shows the error state of the mockup: its input has `aria-invalid="true"` and a border in the danger colour, and the message is below the input in the danger colour. A field with no error does not show the error state. When `submitted` is false, no field shows it.
- Each step feels short, and each error message tells the person what to do next.

## The mockup

`mockup.html` shows the first step after Continue, with one error. The form follows the mockup in these parts:

- The element structure, the class names, the `data-step` attributes and the `name` attributes.
- The spacing: 32px around the form, 24px between its parts, 16px between two fields and between two steps of the step list, 4px between the parts of one field, 8px by 12px inside an input, and 8px by 16px inside a button.
- The type: the title is 22px in the semibold weight, and a label is 14px in the medium weight.
- The step list and the error state.

The border of the form, each corner radius and the button colours of the mockup are a suggestion.

## How it is checked

`node --test test/signup.test.js` must pass.
