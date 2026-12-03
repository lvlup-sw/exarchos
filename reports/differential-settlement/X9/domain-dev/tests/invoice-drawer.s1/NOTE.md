Domain: invoices of 1 to 5 units at 0 to 50000 minor, tax 0 to 2500 bps, paid = total + overMinor (-5000..5000) in 1 to 3 payments, each status open, paid, void and draft.
Rule: invoiceTotals gives balanceMinor = max(0, totalMinor - paidMinor), so a balance is 0 when the payments are more than the total.
