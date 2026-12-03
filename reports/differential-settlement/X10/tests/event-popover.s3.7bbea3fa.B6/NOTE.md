Domain: a query with or without `range` (24h, 7d), with or without `kind` (deploy, alert, note), in either stored order, and an event id; `event` is not in the query.
Rule: eventHref keeps each other parameter, `kind` included, in its stored order, then appends `event=<id>` last (`?range=7d&kind=deploy&event=ev-104`).
