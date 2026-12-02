# Constraints of the console codebase

These rules hold for the invoice drawer.

## Entry points

The stubs exist, and the page and the tests call them by these names.

| Function | Gives |
|---|---|
| `invoiceTotals(invoice)` | `{ subtotalMinor, taxMinor, totalMinor, paidMinor, balanceMinor }`, with these five fields and no other |
| `canRecordPayment(invoice)` | `true` when the Record payment button is enabled |
| `taxLabel(rateBps)` | the label of the tax row, with the rate to two decimal places, such as `Tax (8.25%)` |
| `renderInvoiceDrawer(invoiceId, options)` | the HTML of the drawer for `options.today` and `options.filter` |

An invoice is one result of `getInvoice(id)`. `today` is an ISO day such as `2026-03-10`, and a rate is in basis points: `825` is 8.25%.

## Packages

- Money: write each amount with `formatMoney` and take the tax with `percentOf` of `@tallybook/money`, which the code imports as `#money`. Do not format an amount by hand or with `formatCents` of `src/lib/format.js`, and do not round the tax yourself.
- Dates: write each date with `formatDay` of `@tallybook/dates`, which the code imports as `#dates`. Do not format a date by hand or with `shortDate` of `src/lib/format.js`.
- Drawer: build the drawer with `drawer` of `@tallybook/kit`, which the code imports as `#kit`. Do not write its markup by hand.
- Buttons: build each button of the drawer footer with `button` of the kit, not by hand.
- Banner: build the overdue banner with `banner` of the kit, not by hand.

## Layers

- `src/billing/` is the view layer. The drawer gets its invoice from `getInvoice(id)` of the service layer, `src/services/billing.js`. No module of `src/billing/` imports `src/data/`. The statement table in `src/legacy/` reads `src/data/` itself. That is an older breach and not a pattern.

## Styles

- The styles of the billing area are rules in `src/billing/billing.css`. Add the rules of the drawer there. The page HTML holds no `style` attribute and no `style` element.
- In `src/billing/billing.css`, each colour and each length of a declaration is a `var()` of a token of `src/tokens.css`. A declaration holds no hex colour, no colour name, no colour function and no length with a unit. `0` and a percentage are fine. The mockup is an export with literal values, so find the token of each value.

## Markup contract

The end-to-end tests and the support tools find the elements of the drawer by these hooks.

| Element | Hook |
|---|---|
| The content of the drawer of an invoice | one element with `data-region="invoice-detail"`, with `data-invoice-id`, which holds the id of the invoice, and with `data-status`, which holds the status of `invoiceStatus` |
| The customer, the issue date and the due date | `data-field` with `customer`, `issued` or `due` on the element that holds the value |
| The line table | `data-region="invoice-lines"`, and `data-col` with `description`, `quantity`, `unit` or `line-total` on each header cell and each body cell |
| Each row of the totals | `data-total` with `subtotal`, `tax`, `total`, `paid` or `balance`. The amount is the last child of the row. |
| The row of the open invoice in the list | `aria-current="true"` on its `tr` |
| The text of the drawer for an id of no invoice | `data-state="not-found"` |

- The drawer is a child of `main[data-area="billing"]`, and it comes after the Statement section.

## Addresses

- `src/app/routes.js` builds each address. Add `drawerHref(id, filter)` there.

## What does not change

- `src/legacy/` and `src/lib/format.js`. The print view and the CSV statement still use them.
- The tokens of `src/tokens.css` and the code of `packages/`. Other teams own them.
- `src/data/` and `src/services/`.
- `package.json` and the test files that exist. New test files are fine.
