import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LocalDateTime } from "./local-date-time";

const iso = "2026-08-18T22:30:00.000Z";
const options: Intl.DateTimeFormatOptions = {
  dateStyle: "long",
  timeStyle: "short",
};

describe("LocalDateTime", () => {
  it("renders date and time in a <time> with the ISO value as dateTime", () => {
    render(<LocalDateTime date={iso} locale="sv" options={options} />);

    const time = screen.getByText(new Date(iso).toLocaleString("sv", options));
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("dateTime", iso);
  });

  it("emits an inert correction script that formats with toLocaleString", () => {
    const { container } = render(
      <LocalDateTime date={iso} locale="sv" options={options} />,
    );

    const time = container.querySelector("time") as HTMLTimeElement;
    const script = container.querySelector("script") as HTMLScriptElement;
    expect(script).toHaveAttribute("type", "text/plain");
    expect(script.textContent).toContain(JSON.stringify(time.id));
    expect(script.textContent).toContain(JSON.stringify(iso));
    expect(script.textContent).toContain(".toLocaleString(");
    expect(script.textContent).toContain('"timeStyle":"short"');
  });

  it("cannot be broken out of with a closing script tag in its inputs", () => {
    const { container } = render(
      <LocalDateTime date="</script><img src=x>" locale="sv" />,
    );

    const script = container.querySelector("script") as HTMLScriptElement;
    expect(script.textContent).not.toContain("</script>");
  });
});
