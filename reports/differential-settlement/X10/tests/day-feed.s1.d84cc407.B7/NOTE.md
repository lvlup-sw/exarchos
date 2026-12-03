Domain: query range in {24h, 7d} x active kind in {none, deploy, alert, note} x kind chip in {deploy, alert, note}.
Rule: the href of each kind chip is exactly ?range=<range>&kind=<chip id>: the range is kept, the active kind is replaced, and no #recent fragment is added.
