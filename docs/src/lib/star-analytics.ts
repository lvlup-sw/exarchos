export function trackStarLink(link: HTMLAnchorElement) {
  const { starPlacement: placement, posthogToken: token, posthogHost: host } = link.dataset;
  if (!token || !host || !placement || navigator.doNotTrack === '1') return;

  const properties = {
    product: 'remit',
    site: 'remit',
    intent: 'star',
    placement,
    source: window.location.pathname,
    href: link.href,
  };

  const client = import('posthog-js/dist/module.slim').then(({ default: posthog }) => {
    posthog.init(token, {
      api_host: host,
      persistence: 'memory',
      person_profiles: 'never',
      save_referrer: false,
      save_campaign_params: false,
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      disable_external_dependency_loading: true,
      request_batching: false,
      before_send: (event) => {
        if (!event || !['cta_repo_view', 'cta_repo'].includes(event.event)) return null;
        return {
          event: event.event,
          uuid: event.uuid,
          timestamp: event.timestamp,
          properties: {
            ...properties,
            token,
            distinct_id: event.properties.distinct_id,
            $process_person_profile: false,
          },
        };
      },
    });
    return posthog;
  }).catch(() => undefined);

  // Measure one eligible page view per load and pair any click with that view.
  void client.then((posthog) => posthog?.capture('cta_repo_view'));
  let clicked = false;
  function captureClick() {
    if (clicked) return;
    clicked = true;
    void client.then((posthog) => posthog?.capture('cta_repo', {}, { transport: 'sendBeacon' }));
  }
  link.addEventListener('click', captureClick);
  link.addEventListener('auxclick', (event) => {
    if (event.button === 1) captureClick();
  });
}
