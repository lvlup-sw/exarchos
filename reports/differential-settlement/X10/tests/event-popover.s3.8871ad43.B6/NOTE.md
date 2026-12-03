Domain: each query object of zero to five distinct parameters (range, kind, event, page, q) in any order, with or without an existing event, and each event id.
Rule: eventHref(query, id) keeps each other parameter in query order, puts the event in place of an existing event, or appends it last when the query has none.
