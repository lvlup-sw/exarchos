// The release owner attaches the public domain after the install and upgrade checks pass.
export default ({ mode }: { mode: string }) => ({
  worker: {
    name: 'lvlup-remit',
    compatibilityDate: '2026-11-22',
    workersDev: false,
    previewUrls: false,
    ...(mode === 'production' ? { domains: ['remit.lvlup.software'] } : {}),
    assets: { htmlHandling: 'auto-trailing-slash', notFoundHandling: '404-page' },
  },
});
