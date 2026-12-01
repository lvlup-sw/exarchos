import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import readme from '../../../README.md?raw';

const markdown = await createMarkdownProcessor({ syntaxHighlight: false });

export async function readmeExcerpt(name: 'intro' | 'workflow' | 'install') {
  const start = `<!-- homepage:${name} -->`;
  const end = `<!-- /homepage:${name} -->`;
  const first = readme.indexOf(start);
  const last = readme.indexOf(end, first + start.length);
  if (first < 0 || last < 0) throw new Error(`Missing README website excerpt: ${name}`);
  return (await markdown.render(readme.slice(first + start.length, last).trim())).code;
}
