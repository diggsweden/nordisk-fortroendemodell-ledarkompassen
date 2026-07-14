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
    expect(getAnalyticsFormName("wizard-hcg-self-assessment")).toBe("wizard");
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

  // Route keys look like: "https://<label>.{default}/":
  const routeLabels = [
    ...config.matchAll(/"https:\/\/([^."]+)\.\{default\}\/":/g),
  ]
    .map((m) => m[1])
    .sort();
  const mapLabels = Object.keys(SUBDOMAIN_TO_FORM_ID).sort();

  it("every mapped subdomain has a route", () => {
    expect(routeLabels).toEqual(expect.arrayContaining(mapLabels));
  });

  it("every subdomain route is mapped to a form", () => {
    expect(mapLabels).toEqual(expect.arrayContaining(routeLabels));
  });
});
