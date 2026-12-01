# Constraints

- Read the stored preferences with `readPreferences` and save them with `writePreferences` of the vendored package `@example/prefs-client`. Import the package as `#prefs-client`. The client is the only store of the preferences: do not keep a second copy of them in the page.
- Build each control with the function of its type from the vendored package `@example/input-kit`: `switchField` for a switch, `choiceField` for a choice, `textField` for a text field and `actionButton` for a button. Import the package as `#input-kit`. Do not write an `input`, a `select` or a `button` element by hand.
- Keep the element structure, the class names and the control ids of the mockup. Other pages link to a control by its id.
- Write the page styles in `src/prefs/page.css` and in no other place: the markup has no `style` attribute, no `style` element and no link to a stylesheet. In that file, write each length and each colour as a `var()` reference to a design token of `src/tokens.css`. Do not write a literal length or a literal colour. A zero and a percentage are no length in this rule.
- Change files under `src/prefs/` only.
