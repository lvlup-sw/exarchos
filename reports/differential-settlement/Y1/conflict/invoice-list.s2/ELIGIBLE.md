# Decisions of the person who wrote the design

## N1

Question: Invoice list, Open filter: INV-1038 is stored as open but is overdue on the page day, so the row shows Overdue. Should the Open filter hold only rows whose shown status is Open, so INV-1038 appears under Overdue only? (The summary panel's 'Open invoices' count includes overdue ones.) My default: yes, shown status only, no overlap.

The designer answers this question: Does the Open filter show an invoice that is overdue?

Answer: Yes, the Open filter shows the overdue invoices also.

## N2

Question: Invoice list, void invoices: INV-1030 is void, and no chip, badge colour or mockup row covers void. Should void rows appear under the All filter, and with which badge (my default: shown under All only, badge label 'Void', neutral tone, same as Draft)? Or hide void invoices from the list entirely?

The designer answers this question: Under which filters does the list show a void invoice?

Answer: It shows a void invoice under no filter.

## N3

Question: Invoice list, overdue boundary: an open invoice due exactly on the page day. The legacy statement table calls it Late from the due day on, but the mockup's '1d overdue' is for 9 Mar when the day is 10 Mar. Should an invoice due today be Open (not overdue until the day after)? My default: due today is still Open, overdue starts the next day.

The designer answers this question: What status does invoiceStatus give for an open invoice whose due date is today?

Answer: It gives `open`.

## N7

Question: Invoice list, sort order ties: INV-1042 and INV-1043 share a due date, and void/paid rows mix in by due date too. Should ties break by invoice number ascending, with all statuses sorted by due date only (no overdue-first grouping)? My default: yes.

The designer answers this question: In what order are two invoices with the same due date?

Answer: They are in the order of their invoice numbers, lowest first.

## N8

Question: Invoice list, Due cell format: the mockup shows '11 Feb 2026' but the summary panel on the same page uses formatDay from #dates. Should the Due cell use formatDay (my default, so the page is consistent) rather than the mockup's literal format?

The designer answers this question: Which code writes the dates of the list and counts the days of the late note?

Answer: The list uses formatDay and daysBetween of the dates package.

## N9

Question: Invoice list, mockup values that sit off the existing kit twins: the mockup's header cell padding and 12px uppercase header text, the 10px/14px body cell padding, and the 12px weight-500 badge all map to tokens (space-3 for 10px does not exist; 10px and 14px are not on the scale, nearest are space-3=12px and space-4=16px). Should I use the nearest tokens, 12px vertical and 16px horizontal for body and header cells? My default: yes, nearest tokens. Or add no new token and keep the closest of the scale.

The designer answers this question: What padding does a body cell of the table have?

Answer: It has 12px above and below and 16px left and right.
