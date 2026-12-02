# Constraints

- Build each text field with the `field` function and each button with the `button` function of the vendored package `@example/form-kit`. Do not write an `input` element or a `button` element by hand.
- Keep the element structure, the order of the elements and the class names of the mockup. Take the label and the hint of each field from the mockup.
- Write the panel styles in `src/view/panel.css`. Use the design tokens of `src/tokens.css` for spacing, type, radius and colour. Do not write literal lengths or colours.
- The view takes the profile as an argument. No module under `src/view/` or `src/domain/` imports from `src/store/`. Only `src/app.js` reads the store.
