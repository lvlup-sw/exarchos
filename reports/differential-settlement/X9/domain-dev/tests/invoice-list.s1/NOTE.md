Domain: an unpaid open invoice, with the days from its due day to today (offset) an integer from -40 to 60.
Rule: invoiceStatus gives `open` when offset <= 0 (due today or later), and `overdue` when offset >= 1.
