// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LocalDate } from "./local-date";

const iso = "2026-08-18T22:30:00.000Z";

/**
 * The server HTML is the only place the script is executable, and a DOM
 * assertion cannot cover it: a DOM parser closes the <script> element at a
 * raw `</script>`, so `textContent` never shows the break-out even when the
 * escaping is missing. Assert on the serialized string instead.
 */
describe("LocalDate server render", () => {
  it("emits an executable script in the server HTML", () => {
    const html = renderToStaticMarkup(
      <LocalDate date={iso} locale="sv" options={{ dateStyle: "long" }} />,
    );

    expect(html).toContain('<script type="text/javascript"');
    expect(html).toContain(JSON.stringify(iso));
  });

  it("escapes '<' so no input can close the script element", () => {
    const html = renderToStaticMarkup(
      <LocalDate date="</script><img src=x>" locale="sv" options={{}} />,
    );

    // Exactly one </script>: the real closing tag.
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).toContain("\\u003c/script>\\u003cimg src=x>");
  });
});
