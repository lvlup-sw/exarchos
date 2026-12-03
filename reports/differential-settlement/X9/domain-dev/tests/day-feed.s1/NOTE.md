Domain: store status (loading, ready) x events in the store (0 to 8, each kind deploy, alert or note) x filter (All, deploy, alert, note).
Rule: feedStatus returns loading whenever the store loads, also when it holds events; when ready it returns empty with no event, no-match when the filter shows none, else ready.
