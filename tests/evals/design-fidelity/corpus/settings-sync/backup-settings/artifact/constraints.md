# Constraints

- Read the stored settings and the locked keys with `fetchSettings`, and save with `saveSettings`, of the vendored package `@example/backup-client`. Import the package as `#backup-client`. The client is the only store of the settings and of the locked keys: do not keep a second copy of them in the page.
- `src/backup/view.js` and `src/backup/model.js` do not import the client, directly or through another module. `src/backup/page.js` gives them what they need as arguments.
- Build each control with the function of its type from the vendored package `@example/input-kit`: `choiceField` for a choice, `switchField` for a switch, `segmentedField` for a segmented control, `textField` for a text field and `actionButton` for a button. Import the package as `#input-kit`. Do not write an `input`, a `select`, a `fieldset` or a `button` element by hand.
- Keep the element structure, the class names and the control ids of the mockup. The help pages link to a control by its id.
- Write the page styles in `src/backup/view.css` and in no other place: the markup has no `style` attribute, no `style` element and no link to a stylesheet. In that file, write each length and each colour as a `var()` reference to a design token of `src/tokens.css`. Do not write a literal length or a literal colour. A zero and a percentage are no length in this rule.
- Change files under `src/backup/` only.
