# Constraints

- Make the text of the file with `csvText` and the Export CSV link with `csvLink` of the vendored package `@acme/csv-kit`. `csvLink` gets the text of `salesCsv(readSales())`. Import the package as `#csv-kit`. Do not write CSV text or a download link by hand.
- The page works with no script. Do not add a `script` element or an inline event handler.
- Write the page styles in `src/report/sales-report.css`, with no `style` element and no `style` attribute. Use the design tokens of `src/tokens.css` for spacing, type size, radius and colour. Do not write literal lengths or colours.
- Keep the element structure, the class names and the `data-col` attributes of the mockup.
- Change files under `src/report/` only.
