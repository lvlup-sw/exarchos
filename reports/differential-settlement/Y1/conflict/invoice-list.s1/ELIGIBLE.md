# Decisions of the person who wrote the design

## N1

Question: Invoice list, void invoices (INV-1030 is void and the mockup never shows it): should the All filter show void invoices? If it does, the badge needs a look the mockup does not give. My default: All hides void invoices (the mockup's All frame has no INV-1030, and no chip exists for Void). Confirm, or tell me to show them with a neutral grey "Void" badge.

The designer answers this question: Under which filters does the list show a void invoice?

Answer: It shows a void invoice under no filter.

## N2

Question: Invoice list, Open filter versus overdue invoices: stored status 'open' covers both on-time and late invoices. Should the Open chip hold only invoices whose row shows Open (so late ones appear only under Overdue), or all stored-open invoices including late ones? The billing summary "Open invoices" count today includes late ones. My default: Open holds only rows that show Open, so each invoice sits under exactly one status chip. Confirm?

The designer answers this question: Does the Open filter show an invoice that is overdue?

Answer: Yes, the Open filter shows the overdue invoices also.

## N3

Question: Invoice list, Overdue boundary: an open invoice whose due date equals today. Is it Overdue (the old statement table says late from the due day on, shown as "0d overdue") or still Open until the day after? The mockup only shows 1d and 27d. My default: due today is still Open, and Overdue starts the day after the due date. Confirm, or say the old rule applies?

The designer answers this question: What status does invoiceStatus give for an open invoice whose due date is today?

Answer: It gives `open`.

## N4

Question: Invoice list, table cell padding: the mockup (Table 1) says 10px vertical and 14px horizontal, but neither value is a token and billing.css may only use tokens (nearest are space-2/space-3 = 8/12 and space-3/space-4 = 12/16). Which should I use for header and body cells? My default: 12px vertical, 16px horizontal (space-3 / space-4), because 10 and 14 look like stale off-scale values.

The designer answers this question: What padding does a body cell of the table have?

Answer: It has 12px above and below and 16px left and right.

## N5

Question: Invoice list, keyboard focus on filter chips and invoice-number links, and pointer-over on rows and chips: the mockup shows only the row background on keyboard focus inside a row. No focus ring or hover state is specified for chips or links. My default: show the row background #eff4ff (accent-soft) via :focus-within on the row, give chips and links the browser default focus outline, and add no hover styling. Confirm?

The designer answers this question: What does the invoice number link look like under the pointer?

Answer: It has an underline under the pointer and none at rest.

## N7

Question: Invoice list, help-article anchors: help articles link to #statement-table, but on screen the old table with that id is replaced by the list (the print view keeps it). Should the list's root element (data-region="invoices") carry id="statement-table" on screen so the link still lands? My default: yes, the list root gets id="statement-table"; the section keeps id="billing-statement". Confirm?

The designer answers this question: What does the screen view hold of the statement table?

Answer: It holds no element with the id statement-table.

## N10

Question: Invoice list, sort order when two invoices share a due date (INV-1042 and INV-1043 both 20 Mar 2026): the mockup lists them by invoice number. My default: due date ascending, then invoice number ascending, in every filter. Confirm?

The designer answers this question: In what order are two invoices with the same due date?

Answer: They are in the order of their invoice numbers, lowest first.
