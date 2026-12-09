/**
 * Turns a rendered print page into a self-contained bundle Gotenberg can
 * print without reaching back to the app: one HTML file with the CSS inlined,
 * plus the font files that CSS refers to.
 *
 * Gotenberg runs as its own service (on Upsun it cannot reach the app), and
 * Chromium prints the page without running our JavaScript, which the print
 * pages are built not to need. So scripts and every `<link>` go, the
 * stylesheets come back inline, and `/_next/static/…` asset URLs inside them
 * are rewritten to the uploaded files' names.
 *
 * Works on the HTML Next renders, not on arbitrary HTML: attributes are
 * double-quoted and the page has no inline scripts it depends on.
 */

const LINK_TAG = /<link\b[^>]*>/gi;
const SCRIPT_TAG = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const CSS_URL = /url\((["']?)([^"')]+)\1\)/g;

/** Any origin: only the path matters, and it never leaves this module. */
const ORIGIN = "http://app.invalid";

/**
 * The app path a `url()` in the stylesheet at `stylesheetHref` points at,
 * when it is one of the app's static assets. Next writes them relative to
 * the stylesheet (`../media/…`), so they resolve against its URL.
 */
function appAssetPath(ref: string, stylesheetHref: string): string | null {
  if (/^(data:|#)/.test(ref)) return null;
  const url = new URL(ref, new URL(stylesheetHref, ORIGIN));
  return url.origin === ORIGIN && url.pathname.startsWith("/_next/static/")
    ? `${url.pathname}${url.search}`
    : null;
}

const attribute = (tag: string, name: string): string | undefined => {
  const match = new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag);
  return match?.[1]?.replaceAll("&amp;", "&");
};

/** The page's stylesheet URLs, in document order. */
export function stylesheetHrefs(html: string): string[] {
  return (html.match(LINK_TAG) ?? []).flatMap((tag) => {
    const href = attribute(tag, "href");
    return attribute(tag, "rel") === "stylesheet" && href ? [href] : [];
  });
}

/**
 * App asset paths (fonts) the stylesheet at `stylesheetHref` refers to,
 * without repeats.
 */
export function assetUrls(css: string, stylesheetHref: string): string[] {
  const paths = [...css.matchAll(CSS_URL)].flatMap((match) => {
    const path = appAssetPath(match[2] ?? "", stylesheetHref);
    return path ? [path] : [];
  });
  return [...new Set(paths)];
}

/**
 * The file name an asset is uploaded under: its last path segment, query
 * dropped. Next's asset names carry a content hash, so they do not collide.
 */
export function assetFileName(url: string): string {
  const path = url.split(/[?#]/)[0] ?? url;
  return path.slice(path.lastIndexOf("/") + 1);
}

/**
 * The stylesheet at `stylesheetHref`, each app asset URL in it pointing at
 * its uploaded file.
 */
export function rewriteAssetUrls(css: string, stylesheetHref: string): string {
  return css.replace(CSS_URL, (match, quote: string, ref: string) => {
    const path = appAssetPath(ref, stylesheetHref);
    return path ? `url(${quote}${assetFileName(path)}${quote})` : match;
  });
}

/**
 * The page with scripts and links removed and `css` inlined in the head.
 * A `</style` (any case) inside the CSS would end the element early; Next's
 * CSS has none, and it is escaped regardless. The CSS goes in through a
 * replacer function, so `$&`, `$'` and the like in it stay literal.
 */
export function inlinePage(html: string, css: string): string {
  const style = `<style>${css.replace(/<\/style/gi, "<\\/style")}</style>`;
  const stripped = html.replace(SCRIPT_TAG, "").replace(LINK_TAG, "");
  return stripped.includes("</head>")
    ? stripped.replace("</head>", () => `${style}</head>`)
    : `${style}${stripped}`;
}

/**
 * React's comment markers for a Suspense boundary whose content is not in
 * place: `<!--$?-->` (fallback sent, content streamed in later and swapped
 * in by a script) and `<!--$!-->` (server render failed, left to the client).
 * The PDF is printed with scripts stripped, so either prints the fallback.
 */
const STREAMED_BOUNDARY = /<!--\$[?!]-->/;

/** Whether the page streamed a Suspense fallback (see `STREAMED_BOUNDARY`). */
export function streamsSuspenseFallback(html: string): boolean {
  return STREAMED_BOUNDARY.test(html);
}
