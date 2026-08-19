import { flushSync } from "react-dom";

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Run a state update inside a View Transition when the API is available
 * and the user has not requested reduced motion. Otherwise apply immediately.
 */
export function runViewTransition(update: () => void): void {
  if (
    prefersReducedMotion() ||
    typeof document.startViewTransition !== "function"
  ) {
    update();
    return;
  }

  document.startViewTransition(() => {
    flushSync(update);
  });
}
