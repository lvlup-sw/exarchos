# Constraints

- Write each amount with `formatMoney` and each day with `formatDate` of the vendored package `@acme/format-kit`. Import the package as `#format-kit`. Do not format an amount or a day by hand.
- The panel is in the UI layer, `src/ui/`. It reads the account through the domain layer, `src/domain/`. No module of `src/ui/` imports the store layer, `src/store/`.
- Write the panel styles in `src/ui/summary-panel.css`. Use the design tokens of `src/tokens.css` for spacing, type size and colour. Do not write literal lengths or colours.
- Keep the element structure, the class names and the `data-field` attributes of the mockup.
- Change files under `src/ui/` only.
