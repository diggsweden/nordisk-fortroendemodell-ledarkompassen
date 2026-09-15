import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LocalDate } from "./local-date";

const iso = "2026-08-18T22:30:00.000Z";
const options: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "long",
  day: "numeric",
};

describe("LocalDate", () => {
  it("renders the date in a <time> with the ISO value as dateTime", () => {
    render(<LocalDate date={iso} locale="sv" options={options} />);

    const time = screen.getByText(
      new Date(iso).toLocaleDateString("sv", options),
    );
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("dateTime", iso);
  });

  it("emits an inert correction script targeting its own element", () => {
    const { container } = render(
      <LocalDate date={iso} locale="sv" options={options} />,
    );

    const time = container.querySelector("time") as HTMLTimeElement;
    const script = container.querySelector("script") as HTMLScriptElement;
    // In the browser the script must never run; only the server copy does.
    expect(script).toHaveAttribute("type", "text/plain");
    expect(script.textContent).toContain(JSON.stringify(time.id));
    expect(script.textContent).toContain(JSON.stringify(iso));
    expect(script.textContent).toContain('"sv"');
  });

  it("cannot be broken out of with a closing script tag in its inputs", () => {
    const { container } = render(
      <LocalDate date="</script><img src=x>" locale="sv" />,
    );

    const script = container.querySelector("script") as HTMLScriptElement;
    expect(script.textContent).not.toContain("</script>");
  });

  it("passes className through to the <time>", () => {
    render(<LocalDate date={iso} locale="sv" className="whitespace-nowrap" />);

    expect(
      screen.getByText(new Date(iso).toLocaleDateString("sv")),
    ).toHaveClass("whitespace-nowrap");
  });
});
