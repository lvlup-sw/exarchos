Domain: eventHref(query, id) for each query of 0 to 4 parameters from range, kind and q in any order, with no event parameter, and each event id.
Rule: the link keeps each parameter of the query and puts event=<id> last, after kind, so range=7d&kind=deploy with ev-104 gives ?range=7d&kind=deploy&event=ev-104.
