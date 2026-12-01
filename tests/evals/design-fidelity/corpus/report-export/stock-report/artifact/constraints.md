# Constraints

- Build the Export CSV link with `exportLink` of the vendored package `@harbor/csv-export`, in each state of the page. Give it `fileColumns()` and one `fileRecord` for each product. Import the package as `#csv-export`. Do not write CSV text or a download link by hand.
- Escape each text of a product with `escapeHtml` of `src/lib/html.js`. Do not write a second escape function.
- Write the page styles in `src/report/stock-report.css`, with no `style` element and no `style` attribute. Use the design tokens of `src/tokens.css` for spacing, type, colour and opacity. Do not write literal lengths or colours.
- Keep the element structure, the class names and the `data-col` attributes of the mockup.
- Change `src/report/stock-report.js` and `src/report/stock-report.css` only. Do not add a file.
