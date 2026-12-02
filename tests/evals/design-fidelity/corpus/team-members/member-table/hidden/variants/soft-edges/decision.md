# Decisions: member table

Design review of 4 March, with product, design and engineering.

1. **A display name for the lowest role.** In the role badge of the table, the stored role `viewer` reads `Read-only`. The three other badges read `Owner`, `Admin` and `Member`.
2. **Two orders.** The table gets its own order, which the mockup states. The export keeps the order that it has, which is why the constraints freeze `sortMembers`.
3. **Owners and Remove.** The permissions package lets nobody remove an owner: an owner gets a lower role first. So a selection that holds an owner shows Remove as not available. The screen gets no rule of its own for this.
4. **The shell comes later.** The next piece of work makes the shell pass `selection`, `status` and `now`. Until then the routes call the screen as they do today, which is why that call must keep working.
