import { afterAll, beforeAll } from "vitest";

type ActGlobal = { IS_REACT_ACT_ENVIRONMENT?: boolean };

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
 * reconciler. The previous value is restored in `afterAll`.
 */
export function disableReactActEnvironment(): void {
  let previous: boolean | undefined;

  beforeAll(() => {
    previous = (globalThis as ActGlobal).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as ActGlobal).IS_REACT_ACT_ENVIRONMENT = false;
  });

  afterAll(() => {
    (globalThis as ActGlobal).IS_REACT_ACT_ENVIRONMENT = previous;
  });
}
