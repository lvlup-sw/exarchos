# Invoice list for the billing area

The Statement section of the billing page shows an old statement table. Finance wants a list of invoices with status filters, and overdue invoices must stand out.

Build the invoice list of the mockup into the billing page. The entry points exist as stubs in `src/billing/invoice-list.js`, and the router already passes `filter` to `renderBillingPage`.

Three documents are binding. This brief repeats nothing from them.

- `mockup.html`: the export of the design, with its callouts and its three tables.
- `constraints.md`: the rules of the console codebase.
- `decisions.md`: what product and finance decided.

A finance clerk sees at a glance which invoices need action.

## How it is checked

`node --test test/packages.test.js test/services.test.js test/billing-page.test.js test/invoice-list.test.js` must pass.
