import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  getAnalyticsFormName,
  getFormIdForHost,
  getSubdomainForFormId,
  SUBDOMAIN_TO_FORM_ID,
} from "./form-hosts";

describe("getFormIdForHost", () => {
  it("matches the leftmost label across domains and ports", () => {
    expect(getFormIdForHost("fortroendemodellen.example.com")).toBe(
      "ai-risk-assessment",
    );
    expect(getFormIdForHost("ledarkompassen.localhost:3000")).toBe(
      "hcg-self-assessment",
    );
  });

  it("returns undefined for unmapped or missing hosts", () => {
    expect(getFormIdForHost("www.example.com")).toBeUndefined();
    expect(getFormIdForHost(null)).toBeUndefined();
    expect(getFormIdForHost(undefined)).toBeUndefined();
  });
});

describe("getSubdomainForFormId", () => {
  it("finds the subdomain label for a known form id", () => {
    expect(getSubdomainForFormId("ai-risk-assessment")).toBe(
      "fortroendemodellen",
    );
    expect(getSubdomainForFormId("hcg-self-assessment")).toBe("ledarkompassen");
  });

  it("returns undefined for an unmapped form id", () => {
    expect(getSubdomainForFormId("not-a-real-form")).toBeUndefined();
  });
});

describe("getAnalyticsFormName", () => {
  it("uses the product subdomain label for virtualized forms", () => {
    expect(getAnalyticsFormName("ai-risk-assessment")).toBe(
      "fortroendemodellen",
    );
    expect(getAnalyticsFormName("hcg-self-assessment")).toBe("ledarkompassen");
  });

  it("falls back to the form id for unmapped forms", () => {
    expect(getAnalyticsFormName("not-a-real-form")).toBe("not-a-real-form");
  });
});

// The subdomain labels live in two places that cannot share a source of
// truth: Upsun parses `.upsun/config.yaml` statically at push time (it cannot
// read env vars or other files), and the app needs the map client-side. This
// test enforces that the two stay in sync instead.
describe("SUBDOMAIN_TO_FORM_ID <-> .upsun/config.yaml routes", () => {
  // Vitest runs with cwd = formsurf/; the Upsun config lives at the repo root.
  const configPath = resolve(process.cwd(), "../.upsun/config.yaml");
  const config = readFileSync(configPath, "utf8");

  // Only routes served by the frontend app are form routes. Infrastructure apps
  // get their own subdomains too (jaeger), and those must not be expected to
  // appear in the form map — so each route block is checked for its upstream
  // rather than matching every "https://<label>.{default}/": key in the file.
  const routesSection = config.slice(config.indexOf("\nroutes:"));
  const routeLabels = routesSection
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n")
    // Split before each route key so a block holds one route and its properties.
    .split(/(?=\n {2}")/)
    .flatMap((block) => {
      const label = block.match(/"https:\/\/([^."]+)\.\{default\}\/":/)?.[1];
      if (label === undefined) return [];
      return block.includes('upstream: "frontend:http"') ? [label] : [];
    })
    .sort();
  const mapLabels = Object.keys(SUBDOMAIN_TO_FORM_ID).sort();

  it("every mapped subdomain has a route", () => {
    expect(routeLabels).toEqual(expect.arrayContaining(mapLabels));
  });

  it("every subdomain route is mapped to a form", () => {
    expect(mapLabels).toEqual(expect.arrayContaining(routeLabels));
  });
});
