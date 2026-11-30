export default ({ mode }: { mode: string }) => ({
  worker: {
    name: mode === 'production' ? 'lvlup-remit' : 'lvlup-remit-preview',
    compatibilityDate: '2026-11-22',
    workersDev: mode !== 'production',
    previewUrls: false,
    ...(mode === 'production' ? { domains: ['remit.lvlup.software'] } : {}),
    assets: { htmlHandling: 'auto-trailing-slash', notFoundHandling: '404-page' },
  },
});
