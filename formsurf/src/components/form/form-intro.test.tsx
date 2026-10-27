import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FormIntro } from "./form-intro";

describe("FormIntro", () => {
  it("opens the landing page in a new tab and says so in its name", () => {
    render(
      <FormIntro
        text="New here? Read what it covers."
        linkLabel="Read more"
        linkAriaLabel="Read more: Trust Model (opens in a new tab)"
        href="https://example.org/landing"
      />,
    );

    const link = screen.getByRole("link", {
      name: "Read more: Trust Model (opens in a new tab)",
    });
    expect(link).toHaveAttribute("href", "https://example.org/landing");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("New here? Read what it covers.")).toBeVisible();
  });
});
