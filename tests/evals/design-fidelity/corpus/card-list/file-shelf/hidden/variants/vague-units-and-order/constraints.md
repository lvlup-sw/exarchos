# Constraints

- Draw each glyph with the `glyph` function of the vendored package `@northwind/glyphs`. Import the package as `#glyphs`. Do not write an `svg` element by hand.
- Take the glyph name of a file type from `FILE_GLYPHS` of `src/config/file-types.js`. Do not write the map of file types a second time.
- Write the styles in `src/shelf/shelf.css`, and in no `style` attribute or `style` element. Take each length and each colour from a design token of `src/tokens.css`. Do not write a literal length or a literal colour. The `1px` width of the card border and the `720px` of the breakpoint are the two exceptions.
- Keep the element structure, the element names, the class names and the `data-file` and `data-meta` attributes of the mockup.
- Change files under `src/shelf/` only.
