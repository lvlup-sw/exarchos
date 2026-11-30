import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://remit.lvlup.software',
  output: 'static',
  build: { inlineStylesheets: 'always' },
});
