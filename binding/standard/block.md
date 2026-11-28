<!-- exarchos:binding:start -->
This project uses **Exarchos** for SDLC workflow governance. Exarchos is a
local CLI with two workflow verbs. `exarchos prepare` compiles one capsule for
the workflow, and `exarchos settle` judges the evidence of the work against
that capsule. Do the work between the two calls with the tools of this
harness, and make no other Exarchos call. Read a page of the capsule with
`exarchos capsule`, and read a stored workflow with
`exarchos describe <featureId>`. The Exarchos event store is the record of
workflow state. Do not keep process state in other files.
<!-- exarchos:binding:end -->
