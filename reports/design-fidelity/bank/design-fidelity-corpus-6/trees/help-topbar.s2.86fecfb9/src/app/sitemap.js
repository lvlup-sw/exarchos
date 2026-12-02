/** The sitemap of the help centre. The shell reads it for the tabs, the trail and the open screen. */

/** The tree of the help centre. A child of the root is a section. */
export const SITEMAP = {
  id: 'home',
  path: '/',
  label: 'Help',
  children: [
    {
      id: 'guides',
      path: '/guides',
      label: 'Guides',
      children: [
        { id: 'install', path: '/guides/install', label: 'Install' },
        { id: 'billing', path: '/guides/billing', label: 'Billing' },
      ],
    },
    { id: 'status', path: '/status', label: 'Status' },
    { id: 'contact', path: '/contact', label: 'Contact' },
  ],
};
