/**
 * Loader hooks for CLI scripts.
 * Intercepts server-only imports and returns an empty module.
 */

const STUB_PACKAGES = new Set(["server-only"]);

export function resolve(specifier, context, nextResolve) {
  if (STUB_PACKAGES.has(specifier)) {
    return {
      shortCircuit: true,
      url: "stub://server-only",
    };
  }
  return nextResolve(specifier, context);
}

export function load(url, context, nextLoad) {
  if (url.startsWith("stub://")) {
    return {
      shortCircuit: true,
      format: "module",
      source: "",
    };
  }
  return nextLoad(url, context);
}
