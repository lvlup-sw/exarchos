import starlight from '@astrojs/starlight';
import { defineConfig, passthroughImageService } from 'astro/config';

export default defineConfig({
  site: 'https://remit.lvlup.software',
  output: 'static',
  image: { service: passthroughImageService() },
  build: { inlineStylesheets: 'always' },
  integrations: [
    starlight({
      title: 'Remit',
      favicon: '/brand/remit/light-icon.svg',
      logo: {
        light: './public/brand/remit/light-lockup.svg',
        dark: './public/brand/remit/dark-lockup.svg',
        replacesTitle: true,
        alt: 'Remit',
      },
      disable404Route: true,
      components: { PageTitle: './src/components/DocsPageTitle.astro' },
      customCss: ['./src/styles/docs.css'],
      sidebar: [
        { label: 'Get started', slug: 'docs' },
        { label: 'Install', slug: 'docs/install' },
        { label: 'Verify a change', slug: 'docs/workflow' },
        { label: 'Upgrade', slug: 'docs/upgrade' },
        { label: 'Site analytics', slug: 'docs/privacy' },
      ],
    }),
  ],
});
