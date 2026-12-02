# Constraints of the console codebase

These rules hold for the invoice list.

## Entry points

The stubs exist, and the page and the tests call them by these names.

| Function | Gives |
|---|---|
| `invoiceStatus(invoice, today)` | the status that the row shows: `draft`, `open`, `overdue`, `paid` or `void` |
| `matchesFilter(invoice, filter, today)` | `true` when the list shows the invoice under the filter |
| `sortInvoices(invoices)` | a new list in the order of the rows |
| `lateNote(invoice, today)` | the late note of the row, or an empty text |
| `renderInvoiceList(invoices, options)` | the HTML of the list for `options.filter` and `options.today` |

An invoice is one summary of `listInvoices()`. `today` is an ISO day such as `2026-03-10`.

## Packages

- Money: write each amount with `formatMoney` of `@tallybook/money`, which the code imports as `#money`. Do not format an amount by hand or with `formatCents` of `src/lib/format.js`.
- Dates: write each date with `formatDay` and count days with `daysBetween` of `@tallybook/dates`, which the code imports as `#dates`. Do not format a date by hand, do not subtract `Date` values, and do not use `shortDate` or `ageInDays` of `src/lib/format.js`.
- Status badge: build each status badge with `badge` of `@tallybook/kit`, which the code imports as `#kit`. Do not write its markup by hand, as the statement table does with its pills.
- Filter chips: build each filter chip with `chip` of the kit, not by hand.
- Empty state: build the empty state with `emptyState` of the kit, not by hand.

## Layers

- `src/billing/` is the view layer. The list gets its invoices from `listInvoices()` of the service layer, `src/services/billing.js`. No module of `src/billing/` imports `src/data/`. The statement table in `src/legacy/` reads `src/data/` itself. That is an older breach and not a pattern.

## Styles

- The styles of the billing area are rules in `src/billing/billing.css`. Add the rules of the list there. The page HTML holds no `style` attribute and no `style` element.
- In `src/billing/billing.css`, each colour and each length of a declaration is a `var()` of a token of `src/tokens.css`. A declaration holds no hex colour, no colour name, no colour function and no length with a unit. `0` and a percentage are fine. The mockup is an export with literal values, so find the token of each value.

## Markup contract

The end-to-end tests and the support tools find the elements of the list by these hooks.

| Element | Hook |
|---|---|
| The root element of the list | `data-region="invoices"` |
| The filter bar | `data-region="invoice-filters"` |
| Each row of the list | a `tr` with `data-invoice-id`, which holds the id of the invoice, and `data-status`, which holds the status that the row shows |
| Each header cell and each body cell | `data-col` with `number`, `customer`, `due`, `status` or `amount` |
| The invoice number | a link to `invoiceHref(id)` of `src/app/routes.js`, inside the `number` cell |
| The empty state | an element with `data-state="empty"` around it |

## Addresses

- `src/app/routes.js` builds each address. Add `filterHref(filter)` there. It gives `/billing?status=<filter>`, and `/billing` for `all`. Each chip links to the address of its filter.
- The `filter` option comes from the address bar. A `filter` that is missing, or that is none of `all`, `draft`, `open`, `overdue` and `paid`, shows All. It does not throw.

## What does not change

- `src/legacy/` and `src/lib/format.js`. The print view and the CSV statement still use them.
- `src/tokens.css` and `packages/`. Other teams own them.
- `src/data/` and `src/services/`.
- `package.json` and the test files that exist. New test files are fine.
