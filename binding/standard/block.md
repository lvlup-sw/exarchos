<!-- exarchos:binding:start -->
This project uses **Remit** for SDLC workflow governance. Remit is a
local CLI with two workflow verbs. `remit prepare` compiles one capsule for
the workflow, and `remit settle` judges the evidence of the work against
that capsule. Between the two calls, do the work with the tools of this
harness. Read a page of the capsule with
`remit capsule`, and read a stored workflow with
`remit describe <featureId>`. The Remit event store is the record of
workflow state. Do not keep process state in other files.
<!-- exarchos:binding:end -->
