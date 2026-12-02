# Invoice drawer for the billing area

The invoice list of the billing page shows one row for each invoice. Finance wants the lines and the totals of one invoice beside the list, with no second page.

Build the invoice drawer of the mockup. A row of the list opens it. The entry points exist as stubs in `src/billing/invoice-drawer.js`, and the router already passes `invoice` to `renderBillingPage`.

Three documents are binding. This brief repeats nothing from them.

- `mockup.html`: the export of the design, with its callouts and its three tables.
- `constraints.md`: the rules of the console codebase.
- `decisions.md`: what product and finance decided.

A finance clerk reads what an invoice still owes with no calculation.

## How it is checked

`node --test test/packages.test.js test/services.test.js test/billing-page.test.js test/invoice-list.test.js test/invoice-drawer.test.js` must pass.
