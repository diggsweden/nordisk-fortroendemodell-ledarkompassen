import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LocalDate } from "./local-date";

const iso = "2026-08-18T22:30:00.000Z";
const dateOnly: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "long",
  day: "numeric",
};
const dateTime: Intl.DateTimeFormatOptions = {
  dateStyle: "long",
  timeStyle: "short",
};

describe("LocalDate", () => {
  it("renders the date in a <time> with the ISO value as dateTime", () => {
    render(<LocalDate date={iso} locale="sv" options={dateOnly} />);

    const time = screen.getByText(new Date(iso).toLocaleString("sv", dateOnly));
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("dateTime", iso);
  });

  it("renders date and time when time options are given", () => {
    render(<LocalDate date={iso} locale="sv" options={dateTime} />);

    expect(
      screen.getByText(new Date(iso).toLocaleString("sv", dateTime)),
    ).toBeInTheDocument();
  });

  it("formats date-only options exactly like toLocaleDateString", () => {
    render(<LocalDate date={iso} locale="sv" options={dateOnly} />);

    expect(
      screen.getByText(new Date(iso).toLocaleDateString("sv", dateOnly)),
    ).toBeInTheDocument();
  });

  it("emits an inert correction script targeting its own element", () => {
    const { container } = render(
      <LocalDate date={iso} locale="sv" options={dateTime} />,
    );

    const time = container.querySelector("time") as HTMLTimeElement;
    const script = container.querySelector("script") as HTMLScriptElement;
    // In the browser the script must never run; only the server copy does.
    expect(script).toHaveAttribute("type", "text/plain");
    expect(script.textContent).toContain(JSON.stringify(time.id));
    expect(script.textContent).toContain(JSON.stringify(iso));
    expect(script.textContent).toContain(".toLocaleString(");
    expect(script.textContent).toContain('"timeStyle":"short"');
  });

  it("passes className through to the <time>", () => {
    render(
      <LocalDate
        date={iso}
        locale="sv"
        options={dateOnly}
        className="whitespace-nowrap"
      />,
    );

    expect(
      screen.getByText(new Date(iso).toLocaleString("sv", dateOnly)),
    ).toHaveClass("whitespace-nowrap");
  });
});
