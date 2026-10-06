import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";

import type { FormSurfUIMessage } from "@/lib/ai/types";
import { AttachmentHydrationService } from "./AttachmentHydrationService";
import { FileStorageService } from "./FileStorageService";

const fileStorage = Layer.succeed(FileStorageService, {
  readTextContent: () =>
    Effect.succeed("Kontaktperson: Anna, 121212-1212, anna@example.se"),
} as unknown as InstanceType<typeof FileStorageService>);

const layer = Layer.effect(
  AttachmentHydrationService,
  AttachmentHydrationService.make,
).pipe(Layer.provide(fileStorage));

const hydrate = (message: FormSurfUIMessage) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const hydration = yield* AttachmentHydrationService;
      return yield* hydration.hydrateMessage(message, "conv-1");
    }).pipe(Effect.provide(layer)),
  );

describe("AttachmentHydrationService personal identifier masking", () => {
  it("masks extracted attachment text", async () => {
    const hydrated = await hydrate({
      id: "u1",
      role: "user",
      parts: [
        {
          type: "file",
          url: "/uploads/conv-1/a.docx",
          filename: "Anna 811218-9876.docx",
          mediaType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
      ],
    });

    const [part] = hydrated.parts;
    expect(part.type).toBe("text");
    if (part.type === "text") {
      expect(part.text).toContain(
        "Kontaktperson: Anna, [PERSONAL_ID], [EMAIL]",
      );
      expect(part.text).toContain('url="/uploads/conv-1/a.docx"');
      expect(part.text).toContain('name="Anna [PERSONAL_ID].docx"');
    }
  });

  it("masks the user's own text", async () => {
    const hydrated = await hydrate({
      id: "u1",
      role: "user",
      parts: [{ type: "text", text: "Ring mig på 070-123 45 67" }],
    });
    expect(hydrated.parts).toEqual([
      { type: "text", text: "Ring mig på [PHONE]" },
    ]);
  });

  it("leaves assistant messages alone", async () => {
    const message: FormSurfUIMessage = {
      id: "a1",
      role: "assistant",
      parts: [{ type: "text", text: "Exempel: 121212-1212" }],
    };
    expect(await hydrate(message)).toEqual(message);
  });
});
