# Constraints

- Write each date with `formatDate` and each amount with `formatMoney` of the vendored package `@acme/format-kit`. Import the package as `#format-kit`. Do not format a date or an amount by hand.
- The view layer is `src/view/`. It gets the orders from the service layer, `src/service/`. No module of `src/view/` imports the data layer, `src/data/`.
- Write the table styles in `src/view/orders-table.css`. Use the design tokens of `src/tokens.css` for spacing, type size and colour. Do not write literal lengths or colours.
- Keep the element structure, the class names and the `data-col` attributes of the mockup.
- Change files under `src/view/` only.
