# Project cards

The team workspace needs a section that lists the projects of one team. Each project shows as a card. A team with no project sees an empty state.

## What to build

- `renderProjectList(projects)` in `src/projects/list.js` returns the HTML of the section. The mockup shows the section with three projects and the section with no project.
- A card shows, in this order: the icon of the project, the title, the summary and the metadata line.
- The metadata line has three entries in this order: the name of the owner, the word `Updated` with the day of the last update, and the count of open tasks with the word `open`.
- `sortProjects(projects)` returns a new list. The pinned projects come first. Inside the pinned group and inside the other group, the project with the newest update comes first. The section shows the cards in this order.
- `shortSummary(text)` returns the summary text of a card. A summary of 96 characters or less stays whole. A longer summary becomes its first 95 characters and then the character `…`. Each card shows its summary through this function.
- With no project, the section shows the empty state and no list. The empty state has the `inbox` icon, the title `No projects yet` and the hint of the mockup, in this order. With one project or more, the section shows no empty state.
- A person finds one project at a glance. The icon supports the title and does not compete with it.

## A project

| Field | Content |
|---|---|
| `id` | The identifier, such as `p-12`. |
| `title` | The title of the card. |
| `summary` | One or two sentences about the project. |
| `owner` | The name of the owner. |
| `updatedOn` | The day of the last update, as an ISO day such as `2026-03-03`. |
| `openTasks` | The count of open tasks. |
| `pinned` | `true` for a project that the team pinned. |
| `icon` | The name of an icon of the icon package. |

## What the mockup fixes

The stylesheet gives each value below as the mockup has it. The layout method is free: flex, grid or margins that give the same values are all right. A declaration of the mockup that this list does not name is free too.

- Type scale: the section heading is `--text-xl`, the card title is `--text-lg`, the summary is `--text-md` and each metadata entry is `--text-sm`. The heading and the card title have the weight 600.
- Spacing: the padding of a card, the gap between the icon and the text, the gap between two cards, the gap between the title, the summary and the metadata line, and the gap between two metadata entries.
- Colour: the text colour of the section, the colour of the metadata entries, the colour of the icon, and the surface and the corner radius of a card.
- Border: a card has the border colour of the mockup. The card under the pointer has the hover border colour of the mockup, and a card at rest does not.
- Empty state: the block is centred, with the padding of the mockup above it and below it. The title, the hint and the icon have the type sizes, the weight and the colours of the mockup.

## How it is checked

`node --test test/projects.test.js` must pass.
