import { describe, expect, it } from "vitest";
import {
  assetFileName,
  assetUrls,
  inlinePage,
  rewriteAssetUrls,
  streamsSuspenseFallback,
  stylesheetHrefs,
} from "./print-html";

const SHEET = "/_next/static/chunks/app_a1._.css";

describe("stylesheetHrefs", () => {
  it("returns stylesheet links in order, decoding &amp;, and skips other links", () => {
    const html = `<head>
      <link rel="stylesheet" href="/_next/static/chunks/a.css?v=1&amp;x=2" data-precedence="next"/>
      <link rel="preload" as="script" href="/_next/static/chunks/main.js"/>
      <link rel="alternate" hrefLang="sv" href="/sv"/>
      <link rel="stylesheet" href="/_next/static/chunks/b.css"/>
    </head>`;
    expect(stylesheetHrefs(html)).toEqual([
      "/_next/static/chunks/a.css?v=1&x=2",
      "/_next/static/chunks/b.css",
    ]);
  });
});

describe("asset URLs in a stylesheet", () => {
  const css = `
    @font-face { src: url("../media/ubuntu-s.p.woff2") format("woff2"); }
    @font-face { src: url(/_next/static/media/abs.woff2); }
    @font-face { src: url('../media/ubuntu-s.p.woff2'); }
    .a { background: url(data:image/svg+xml;base64,AAAA); }
    .b { mask: url(#clip); }
    .c { background: url(https://cdn.example/x.png); }`;

  it("resolves relative URLs against the stylesheet and keeps only app assets, once each", () => {
    expect(assetUrls(css, SHEET)).toEqual([
      "/_next/static/media/ubuntu-s.p.woff2",
      "/_next/static/media/abs.woff2",
    ]);
  });

  it("points app assets at their uploaded file names and leaves the rest alone", () => {
    const out = rewriteAssetUrls(css, SHEET);
    expect(out).toContain('url("ubuntu-s.p.woff2")');
    expect(out).toContain("url('ubuntu-s.p.woff2')");
    expect(out).toContain("url(abs.woff2)");
    expect(out).toContain("url(data:image/svg+xml;base64,AAAA)");
    expect(out).toContain("url(#clip)");
    expect(out).toContain("url(https://cdn.example/x.png)");
  });

  it("names a file by its last path segment, without the query", () => {
    expect(assetFileName("/_next/static/media/x.woff2?v=3")).toBe("x.woff2");
  });
});

describe("inlinePage", () => {
  const html =
    '<html><head><link rel="stylesheet" href="/a.css"/><script src="/a.js"></script></head>' +
    "<body><p>Report</p><script>self.__next_f.push([1])</script></body></html>";

  it("drops scripts and links and inlines the CSS in the head", () => {
    const out = inlinePage(html, "p{color:red}");
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<link");
    expect(out).toContain("<style>p{color:red}</style></head>");
    expect(out).toContain("<p>Report</p>");
  });

  it("cannot be closed early by the CSS", () => {
    expect(inlinePage(html, "a{} </style><b>")).toContain(
      "<style>a{} <\\/style><b></style>",
    );
  });

  it("escapes the closing tag in any case", () => {
    expect(inlinePage(html, "a{} </STYLE>")).toContain("<style>a{} <\\/style>");
  });

  it("keeps replacement patterns in the CSS literal", () => {
    const css = 'a::after{content:"$& $\' $`"}';
    expect(inlinePage(html, css)).toContain(`<style>${css}</style></head>`);
  });
});

describe("streamsSuspenseFallback", () => {
  it("spots a pending or client-rendered Suspense boundary", () => {
    expect(
      streamsSuspenseFallback(
        '<!--$?--><template id="B:0"></template><p>…</p>',
      ),
    ).toBe(true);
    expect(streamsSuspenseFallback("<!--$!--><p>…</p><!--/$-->")).toBe(true);
  });

  it("passes a page whose boundaries all rendered on the server", () => {
    expect(streamsSuspenseFallback("<!--$--><p>Report</p><!--/$-->")).toBe(
      false,
    );
  });
});
