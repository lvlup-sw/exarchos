Domain: range of the query (24h or 7d) x kind filter chip (deploy, alert, note) x active kind (none, deploy, alert, note) x fixture state (demo, calm, empty, loading).
Rule: the href of a kind chip is ?range=<range>&kind=<kind>, it keeps the valid range, ends with no #recent, and the active filter does not change it.
