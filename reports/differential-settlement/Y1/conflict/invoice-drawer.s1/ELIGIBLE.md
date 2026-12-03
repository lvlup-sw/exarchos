# Decisions of the person who wrote the design

## N5

Question: Invoice drawer, Balance due when payments exceed the total (overpaid, or void/draft with payments): should balanceMinor be negative (shown as -$20.00 in the danger colour), clamped to 0, or labelled as credit? Default: balanceMinor = totalMinor - paidMinor, unclamped, and the amount shows in danger colour only when above 0.

The designer answers this question: What balance does invoiceTotals give for an invoice whose payments are more than its total?

Answer: The balance is 0.

## N6

Question: Invoice drawer, Balance due amount colour: callout 6 says #b42318 (danger) but frame 2 shows a paid invoice's $0.00 in the normal text colour. Is danger colour only for a balance above 0 on an overdue invoice, for any balance above 0 (including a not-yet-due open invoice), or always? Default: danger colour only when the balance is above 0 AND the invoice is overdue.

The designer answers this question: Which invoices have the Balance due amount in #b42318?

Answer: Only an overdue invoice has the Balance due amount in #b42318.

## N7

Question: Invoice drawer, tax calculation: Table 2 says tax is the share of the line totals for the rate. Should I round once on the subtotal with percentOf (INV-1038: 1,153.50 x 8.25% = $95.16), or per line and then sum? Default: once on the subtotal, with percentOf(subtotalMinor, taxRateBps).

The designer answers this question: On what amount does invoiceTotals take the tax of an invoice with two lines or more?

Answer: It takes the tax one time on the sum of the line totals, and the tax is that one rounded result.

## N8

Question: Invoice drawer, spacing between the four content blocks: Table 1 says 28px, but the token scale has only 24px (space-6) and 32px (space-8), and the drawer body padding is 24px. Which value do I build? Default: 24px via var(--space-6), the nearest token (28px as a stale export value).

The designer answers this question: How far apart are the blocks of the drawer content?

Answer: They are 24px apart.
