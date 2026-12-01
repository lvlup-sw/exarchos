# Job application form

A person applies for a job in three steps. Each step is one page.

## The steps

The product keeps the steps in `STEPS` of `src/config/steps.js`: `about` (About you), `experience` (Experience) and `message` (Your message).

## The fields

| Step | Key | Label | Rules, in this order, each with its message |
|---|---|---|---|
| `about` | `fullName` | Full name | required: `Enter your full name` |
| `about` | `email` | Email address | required: `Enter your email address`; an email address: `Enter an email address in the correct format, like name@example.com` |
| `experience` | `years` | Years of experience | required: `Enter your years of experience`; a whole number from 0 to 50: `Enter your years of experience as a whole number, 50 at most` |
| `message` | `note` | Why do you want this role? | 500 characters or fewer: `Your answer must be 500 characters or fewer` |

## What to build

- `stepErrors(stepId, values)` in `src/apply/form.js` returns the errors of one step as a list of `{ field, message }`, in the order of the table. A field gives the message of its first rule that fails. A step with no error gives `[]`.
- `years` passes for each whole number from 0 to 50. The two ends, 0 and 50, pass. Each other value fails.
- `note` is optional: an empty answer has no error.
- `stepToFix(values)` in `src/apply/form.js` returns the id of the first step, in the order of `STEPS`, that has an error. With no error it returns `null`.
- `renderStep({ stepId, values, submitted })` in `src/apply/page.js` returns the HTML of one step. `submitted` is true after the person pressed Next on that step.
- The page shows, from top to bottom: the progress line, such as `Step 1 of 3`, the label of the step as the title, the fields of the step in the order of the table, and the two buttons. Back comes before Next.
- When `submitted` is true and the step has an error, the page shows the problem list of the package between the title and the form.
- When `submitted` is true, each field with an error shows the error state of the mockup. Its group has `data-state="error"`, a left border of 4px in the error colour and 12px of padding on the left. The message is between the label and the input, in the error colour and the bold weight. The input has `aria-invalid="true"` and a border in the error colour.
- A field with no error does not show the error state. A step with no error shows no problem list. When `submitted` is false, the page shows no error state and no problem list.
- On a screen that is 480px wide or less, the page has 16px around it and the two buttons stack in one column. On a wider screen the page has 32px around it and the two buttons are in one row.
- The page is calm, and no error message blames the person.

## The mockup

`mockup.html` shows the first step after Next, with one error, on a wide screen. The page follows the mockup in these parts:

- The element structure, the class names, the `data-field` attributes and the `name` attributes.
- The spacing: 32px around the page, 16px between its parts, 24px between two fields and between the last field and the buttons, 8px between the parts of one field, 8px by 12px inside an input, and 12px between the two buttons.
- The error state and the layout on a narrow screen.

The type sizes, the button colours, the padding of a button, the border of an input with no error and each corner radius of the mockup are a suggestion.

## How it is checked

`node --test test/apply.test.js` must pass.
