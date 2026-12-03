# Decisions of the person who wrote the design

## N1

Question: Balance due amount in the invoice drawer: callout 6 says it is #b42318 (danger), but frame 2 (paid invoice, balance $0.00) shows it in the normal text colour. Should the danger colour apply only when the balance is above 0 (open, overdue, draft with a balance), and a zero balance use the normal text colour? Default: yes, danger only when balance > 0.

The designer answers this question: Which invoices have the Balance due amount in #b42318?

Answer: Only an overdue invoice has the Balance due amount in #b42318.

## N5

Question: Invoice drawer, overpaid invoice (paid more than the total): should Balance due show a negative amount such as -$10.00, or be clamped to $0.00 in balanceMinor? Default: no clamp, the real signed difference (the money formatter supports a minus sign), and the button is disabled because balance is not above 0.

The designer answers this question: What balance does invoiceTotals give for an invoice whose payments are more than its total?

Answer: The balance is 0.
