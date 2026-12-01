# Constraints

- Validate each step with the `validate` function of the vendored package `@example/form-rules`. Import the package as `#form-rules`. Do not write a rule or a message text by hand.
- No module under `src/signup/view/` imports the package. The view gets the errors of a step from `src/signup/flow.js`.
- Keep the element structure, the class names, the `data-step` attributes and the `name` attributes of the mockup.
- Write the form styles in `src/signup/view/wizard.css`. Use the design tokens of `src/tokens.css` for spacing, type, radius and colour. Do not write literal lengths or colours.
- Change files under `src/signup/` only.
