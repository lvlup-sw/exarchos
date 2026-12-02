# Decisions: member table

Design review of 4 March, with product, design and engineering.

1. **Two orders.** The table gets its own order, which the mockup states. The export keeps the order that it has, which is why the constraints freeze `sortMembers`.
2. **Owners and Remove.** The permissions package lets nobody remove an owner: an owner gets a lower role first. So a selection that holds an owner shows Remove as not available. The screen gets no rule of its own for this.
