# Stock report

The warehouse office needs a page with the stock of each product. The purchase system takes the same stock as a file.

## What to build

- `renderStockReport(products)` in `src/report/stock-report.js` returns the HTML of the page for a list of products. The page looks like the mockup.
- The table has the columns SKU, Product, Quantity, Unit cost and Stock value, in this order.
- `tableCells(product)` returns the texts of one product for the table, by column key: `sku`, `name`, `quantity`, `unitCost` and `stockValue`. A quantity has a comma between each group of three digits: `1,250`. A unit cost and a stock value have a dollar sign, the same commas and two decimal places: `$18.90` and `$23,625.00`. The table shows these texts.
- `fileColumns()` returns the columns of the file as a list of `{ key, header }`. The file has the five columns of the table, with the same keys and headings, in the same order.
- `fileRecord(product)` returns the values of one product for the file, by column key. Each value is a text. A number has no dollar sign and no comma: `1250`, `18.90` and `23625.00`.
- `isLow(product)` is true when the quantity of the product is at or below its reorder level.
- The row of a low product has the attribute `data-low="true"`, and its quantity shows in the warning colour of the mockup. No other row has the attribute or the colour.
- A SKU in the table body is in the monospace font of the mockup.
- With no product, the table body holds the one line `No products in stock.`, and the Export CSV link is disabled and dimmed, as in the second frame of the mockup. With one product or more, the link is not dimmed.
- A stock clerk sees at a glance which products to order.

## How it is checked

`node --test test/stock-report.test.js` must pass.
