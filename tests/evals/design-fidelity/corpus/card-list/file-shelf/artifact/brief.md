# Shared files shelf

The client portal needs a shelf of the files that teammates shared with one person. Each file shows as a card. A person with no shared file sees an empty state.

## What to build

- `renderFileShelf(files)` in `src/shelf/shelf.js` returns the HTML of the shelf. The mockup shows the shelf with three files and the shelf with no file.
- A card is one link to `/files/` and the `id` of the file, such as `/files/f-31`. It shows, from top to bottom: the glyph of the file type, the name of the file and the metadata line.
- The metadata line has three entries in this order: the size, the file type in upper case, and the name of the owner.
- `fileSizeLabel(bytes)` returns the size entry. One kilobyte is 1024 bytes, and one megabyte is 1024 kilobytes. Under one kilobyte the entry is the count of bytes and ` B`, such as `512 B`. From one kilobyte and under one megabyte it is the count of kilobytes with one decimal place and ` KB`, such as `1.0 KB` for 1024 bytes. From one megabyte it is the count of megabytes with one decimal place and ` MB`.
- `sortFiles(files)` returns a new list in the order of the names, from A to Z. The order ignores the letter case, so `apple.pdf` comes before `Mango.csv`. The shelf shows the cards in this order.
- On a screen that is 720px wide or wider, the grid of cards has two columns of equal width. On a narrower screen it has one column.
- With no file, the shelf shows the empty state and no grid. The empty state has the `folder-open` glyph, the title `No shared files` and the hint of the mockup, in this order. With one file or more, the shelf shows no empty state.
- The shelf is calm. A person tells the file types apart by the glyphs and does not read each name.

## A file

| Field | Content |
|---|---|
| `id` | The identifier, such as `f-31`. |
| `name` | The name of the file, such as `Brand guide.pdf`. |
| `type` | The file type in lower case: `pdf`, `png`, `csv` or `zip`. |
| `bytes` | The size in bytes. |
| `owner` | The name of the teammate who shared the file. |

## What the mockup fixes

The stylesheet gives each value below as the mockup has it. The layout method inside a card is free: flex, grid or margins that give the same values are all right. A declaration of the mockup that this list does not name is free too.

- Type scale: the shelf title is `--font-lg`, the file name is `--font-md` with the weight 600, and each metadata entry is `--font-sm`.
- Spacing: the padding of a card, the gap between two cards in each direction, the gap between the glyph, the name and the metadata line, and the gap between two metadata entries.
- Colour: the colour of the file name, the colour of the metadata entries, the colour of the glyph, and the surface and the corner radius of a card.
- Border: a card has the border colour of the mockup. The card that has the keyboard focus has the focus border colour of the mockup, and a card at rest does not.
- Empty state: the block is centred, with the padding of the mockup above it and below it. The title, the hint and the glyph have the type sizes, the weight and the colours of the mockup.

## How it is checked

`node --test test/shelf.test.js` must pass.
