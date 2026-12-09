/**
 * Prints one of the app's print pages (`/[locale]/print/…`) to PDF with
 * Gotenberg's Chromium.
 *
 * The page is fetched from this app over loopback, made self-contained
 * (`lib/pdf/print-html.ts`: CSS inlined, fonts attached, scripts dropped) and
 * uploaded to Gotenberg's HTML route. Gotenberg never calls back into the
 * app, which matters on Upsun, where a service cannot reach the app.
 *
 * Page breaks, page size and margins are the page's own CSS; Gotenberg is
 * asked only to honour the CSS page size, print backgrounds, and build the
 * bookmark outline (from h1–h6) and the accessibility tags.
 *
 * Configuration:
 * - PORT (optional) - the port this app listens on, defaults to 3000
 * - GOTENBERG_SCHEME / GOTENBERG_HOST / GOTENBERG_PORT (optional) - set by
 *   the Upsun `gotenberg` relationship; default to the docker compose
 *   service at http://localhost:3002
 */

import "server-only";

import { Config, Context, Effect, Layer } from "effect";

import {
  assetFileName,
  assetUrls,
  inlinePage,
  rewriteAssetUrls,
  streamsSuspenseFallback,
  stylesheetHrefs,
} from "@/lib/pdf/print-html";
import { PdfPrintError } from "../errors";

// =============================================================================
// Configuration
// =============================================================================

const PdfPrintConfig = Config.all({
  appPort: Config.Number("PORT").pipe(Config.withDefault(3000)),
  gotenbergScheme: Config.String("GOTENBERG_SCHEME").pipe(
    Config.withDefault("http"),
  ),
  gotenbergHost: Config.String("GOTENBERG_HOST").pipe(
    Config.withDefault("localhost"),
  ),
  gotenbergPort: Config.Number("GOTENBERG_PORT").pipe(Config.withDefault(3002)),
});

/** A whole print, from fetching the page to Gotenberg's answer. */
const PRINT_TIMEOUT = "60 seconds";

// =============================================================================
// PdfPrintService
// =============================================================================

export class PdfPrintService extends Context.Service<PdfPrintService>()(
  "PdfPrintService",
  {
    make: Effect.gen(function* () {
      const config = yield* PdfPrintConfig;
      const appOrigin = `http://127.0.0.1:${config.appPort}`;
      const convertUrl = `${config.gotenbergScheme}://${config.gotenbergHost}:${config.gotenbergPort}/forms/chromium/convert/html`;

      const fetchFromApp = (
        stage: "page" | "asset",
        path: string,
        headers: HeadersInit,
      ) =>
        Effect.tryPromise({
          try: async (signal) => {
            // Redirects are not followed: the page behind one (the login
            // gate, a locale redirect) is not the page asked for, and would
            // print as if it were.
            const response = await fetch(new URL(path, appOrigin), {
              headers,
              redirect: "manual",
              signal,
            });
            if (!response.ok) {
              const location = response.headers.get("location");
              throw new Error(
                `GET ${path} answered ${response.status}${location ? ` (to ${location})` : ""}`,
              );
            }
            return response;
          },
          catch: (cause) =>
            new PdfPrintError({
              stage,
              message: `Could not fetch ${path} from the app`,
              cause,
            }),
        });

      /**
       * Print the page at `path` (e.g. `/en/print/results/<uuid>`). `headers`
       * are forwarded on every request to the app — the caller's cookie, so
       * an environment behind the login gate lets the request through.
       */
      const printPage = Effect.fn("PdfPrintService.printPage")(
        function* (path: string, headers: HeadersInit) {
          const page = yield* fetchFromApp("page", path, headers).pipe(
            Effect.flatMap((response) => Effect.promise(() => response.text())),
          );
          // The PDF is printed without scripts, so content streamed in behind
          // a Suspense fallback would never be swapped in.
          if (streamsSuspenseFallback(page)) {
            return yield* new PdfPrintError({
              stage: "page",
              message: `${path} streamed a Suspense fallback; print pages must render without one`,
            });
          }

          const stylesheets = yield* Effect.forEach(
            stylesheetHrefs(page),
            (href) =>
              fetchFromApp("asset", href, headers).pipe(
                Effect.flatMap((response) =>
                  Effect.promise(() => response.text()),
                ),
                Effect.map((css) => ({ href, css })),
              ),
            { concurrency: "unbounded" },
          );
          // Asset URLs are relative to their own stylesheet, so each is
          // resolved and rewritten before the sheets are joined.
          const css = stylesheets
            .map((sheet) => rewriteAssetUrls(sheet.css, sheet.href))
            .join("\n");
          const assetPaths = [
            ...new Set(
              stylesheets.flatMap((sheet) => assetUrls(sheet.css, sheet.href)),
            ),
          ];

          const assets = yield* Effect.forEach(
            assetPaths,
            (url) =>
              fetchFromApp("asset", url, headers).pipe(
                Effect.flatMap((response) =>
                  Effect.promise(() => response.blob()),
                ),
                Effect.map((blob) => ({ name: assetFileName(url), blob })),
              ),
            { concurrency: "unbounded" },
          );

          const form = new FormData();
          form.append(
            "files",
            new Blob([inlinePage(page, css)], {
              type: "text/html",
            }),
            "index.html",
          );
          for (const asset of assets) {
            form.append("files", asset.blob, asset.name);
          }
          form.append("preferCssPageSize", "true");
          form.append("printBackground", "true");
          form.append("nativeBookmarks", "true");
          form.append("nativeTaggedPdf", "true");

          const pdf = yield* Effect.tryPromise({
            try: async (signal) => {
              const response = await fetch(convertUrl, {
                method: "POST",
                body: form,
                signal,
              });
              if (!response.ok) {
                throw new Error(
                  `Gotenberg answered ${response.status}: ${await response.text()}`,
                );
              }
              return new Uint8Array(await response.arrayBuffer());
            },
            catch: (cause) =>
              new PdfPrintError({
                stage: "convert",
                message: "Gotenberg could not convert the page",
                cause,
              }),
          });

          yield* Effect.annotateCurrentSpan({
            "pdf.path": path,
            "pdf.stylesheets": stylesheets.length,
            "pdf.assets": assets.length,
            "pdf.bytes": pdf.byteLength,
          });
          return pdf;
        },
        Effect.timeoutOrElse({
          duration: PRINT_TIMEOUT,
          orElse: () =>
            Effect.fail(
              new PdfPrintError({
                stage: "convert",
                message: `Printing took longer than ${PRINT_TIMEOUT}`,
              }),
            ),
        }),
      );

      return { printPage };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
