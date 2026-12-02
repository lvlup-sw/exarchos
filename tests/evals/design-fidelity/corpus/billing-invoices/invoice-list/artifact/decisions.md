# Decision note: invoice list

Product and finance, 2 March 2026. Each decision is binding.

1. **Open includes overdue.** The Open filter also shows the overdue invoices. Finance counts the two as receivable.
2. **Void stays out.** A void invoice never shows in the list, under any filter.
3. **Print keeps the statement.** The print view (`print: true`) keeps the statement table and shows no invoice list. On the screen, the invoice list takes the place of the statement table.
4. **The section stays.** The list goes inside the Statement section that exists. The section keeps its `id`, its `data-region` and its heading `Statement`, because help articles link to it.
