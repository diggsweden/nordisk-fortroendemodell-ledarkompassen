import { beforeAll } from "vitest";

/**
 * Opt a test file out of React Testing Library's act environment.
 *
 * RTL sets `globalThis.IS_REACT_ACT_ENVIRONMENT = true` in a `beforeAll` for
 * every test file (vitest runs with `globals: true` and vitest.setup.ts imports
 * RTL). Renderers with their own reconciler, such as `@react-pdf/renderer`,
 * read the same global and warn "An update to Root inside a test was not
 * wrapped in act(...)" although no DOM and no `act` are involved.
 *
 * Call at the top level of a test file that renders through a non-DOM
 * reconciler. RTL's own `afterAll` restores the previous value.
 */
export function disableReactActEnvironment(): void {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = false;
  });
}
