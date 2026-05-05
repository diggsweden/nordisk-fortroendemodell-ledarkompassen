/**
 * Matomo + Matomo Tag Manager loader.
 *
 * Analytics are OFF BY DEFAULT. To enable, ops must populate all three of
 * the following env vars (any missing → component renders nothing):
 *
 *   - NEXT_PUBLIC_MATOMO_URL            base URL of the Matomo instance
 *                                       (e.g. https://analytics.example.com)
 *   - NEXT_PUBLIC_MATOMO_SITE_ID        Matomo site id (numeric string)
 *   - NEXT_PUBLIC_MATOMO_CONTAINER_URL  Matomo Tag Manager container script
 *                                       URL (e.g. https://analytics.example.com/js/container_XXXX.js)
 *
 * Scripts are loaded via next/script with `afterInteractive` so they don't
 * block initial paint.
 */
import Script from "next/script";

export function MatomoScript() {
  const matomoUrl = process.env.NEXT_PUBLIC_MATOMO_URL;
  const siteId = process.env.NEXT_PUBLIC_MATOMO_SITE_ID;
  const containerUrl = process.env.NEXT_PUBLIC_MATOMO_CONTAINER_URL;

  if (!matomoUrl || !siteId || !containerUrl) {
    return null;
  }

  const trackerBase = matomoUrl.endsWith("/") ? matomoUrl : `${matomoUrl}/`;

  return (
    <>
      <Script id="matomo-analytics" strategy="afterInteractive">
        {`
          var _paq = window._paq = window._paq || [];
          _paq.push(['trackPageView']);
          _paq.push(['enableLinkTracking']);
          (function() {
            var u=${JSON.stringify(trackerBase)};
            _paq.push(['setTrackerUrl', u+'matomo.php']);
            _paq.push(['setSiteId', ${JSON.stringify(siteId)}]);
            var d=document, g=d.createElement('script'), s=d.getElementsByTagName('script')[0];
            g.async=true; g.src=u+'matomo.js'; s.parentNode.insertBefore(g,s);
          })();
        `}
      </Script>
      <Script id="matomo-tag-manager" strategy="afterInteractive">
        {`
          var _mtm = window._mtm = window._mtm || [];
          _mtm.push({'mtm.startTime': (new Date().getTime()), 'event': 'mtm.Start'});
          (function() {
            var d=document, g=d.createElement('script'), s=d.getElementsByTagName('script')[0];
            g.async=true; g.src=${JSON.stringify(containerUrl)}; s.parentNode.insertBefore(g,s);
          })();
        `}
      </Script>
    </>
  );
}
