Domain: an open invoice with 1 line (quantity 1-5, unit 0-100000 minor), tax rate 0, 825 or 1900 bps, and 0-3 payments, paid below, at and above the total.
Rule: invoiceTotals gives balanceMinor = total - paid when paid <= total, and 0 when paid > total (never negative).
