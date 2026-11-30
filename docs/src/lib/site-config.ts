export const githubRepoUrl = 'https://github.com/lvlup-sw/remit';

export function postHogConfig() {
  if (process.env.REMIT_SITE_RELEASE !== 'verified') return undefined;

  const token = import.meta.env.PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
  const hostValue = import.meta.env.PUBLIC_POSTHOG_HOST?.trim();
  if (!token && !hostValue) return undefined;
  if (!token?.startsWith('phc_') || !hostValue) {
    throw new Error('Set both PUBLIC_POSTHOG_PROJECT_TOKEN and PUBLIC_POSTHOG_HOST for the company project.');
  }

  const host = new URL(hostValue);
  if (host.protocol !== 'https:' || host.username || host.password || host.href !== host.origin + '/') {
    throw new Error('PUBLIC_POSTHOG_HOST must be an HTTPS origin.');
  }
  return { token, host: host.origin };
}
