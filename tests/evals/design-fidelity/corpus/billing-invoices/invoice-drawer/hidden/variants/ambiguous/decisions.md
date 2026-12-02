# Decision note: invoice drawer

Product and finance, 9 March 2026. Each decision is binding.

1. **The row opens the drawer.** The invoice number of a row links to `drawerHref(id, filter)`. That address keeps the status filter: `/billing?status=<filter>&invoice=<id>`, and `/billing?invoice=<id>` for `all`.
2. **Close keeps the filter.** The Close link of the drawer goes to the address of the current filter, `filterHref(filter)`.
3. **The invoice page stays.** `invoiceHref(id)` keeps its address, `/billing/invoices/<id>`. The reminder mails link to it.
4. **No invoice, closed drawer.** When the address names no invoice, the drawer is closed, and no row of the list has `aria-current`.
