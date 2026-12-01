# Sales report

The back office needs a page with the sales of one month by region. A person takes the numbers to a spreadsheet with one click.

## What to build

- `renderSalesReport()` in `src/report/sales-report.js` returns the HTML of the page for the regions that `readSales()` of `src/data/sales.js` returns. The page looks like the mockup.
- The table has the columns Region, Orders, Revenue and Share, in this order.
- The headings and the cells of the three number columns align to the right.
- `formatRevenue(cents)` and `formatShare(part, total)` return the texts for the table. A revenue has a comma between each group of three digits and two decimal places: `1248050` gives `12,480.50`. A share is a percentage with one decimal place and a percent sign: `1` of `8` gives `12.5%`.
- `plainRevenue(cents)` and `plainShare(part, total)` return the texts for the file. A revenue has two decimal places and no comma: `1248050` gives `12480.50`. A share has one decimal place and no percent sign: `1` of `8` gives `12.5`.
- A total of `0` gives a share of zero: `0.0%` in the table and `0.0` in the file.
- `salesCsv(sales)` returns the text of the file that the page exports. The first line holds the headings Region, Orders, Revenue and Share, in this order. One line for each region follows, with its values in the same order. A list with no region gives the heading line alone. The text ends with its last line, with no line break after it.
- Each revenue and each share of the file is a text for the file, not a text for the table.
- The Export CSV link is the one primary action of the page. It has the accent background, the text colour and the padding of the mockup.
- The Export CSV link that has the focus shows the focus ring of the mockup. A link with no focus shows no ring.
- At a viewport width of 640px or less, the Share column does not show. Above 640px it shows.
- A manager reads the best region off the page in a few seconds.

## How it is checked

`node --test test/sales-report.test.js` must pass.
