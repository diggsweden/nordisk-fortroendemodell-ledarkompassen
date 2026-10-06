// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { generateText } from "ai";
import { ConfigProvider, Effect, Layer } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MistralAIProvider } from "@/lib/effect/services/AIMistralProvider";
import { GuardrailsService } from "@/lib/effect/services/GuardrailsService";
import { MistralEuEmbeddingFunction } from "./mistral-embedding-function";
import { MISTRAL_EU_SERVER_URL } from "./mistral-endpoint";

/**
 * Every call to Mistral must land on the EU regional endpoint. The global
 * endpoint makes no commitment about where inference runs, and each Mistral
 * client defaults to it when no server is named.
 */

const testConfig = ConfigProvider.layer(
  ConfigProvider.fromUnknown({
    MISTRAL_API_KEY: "test-key",
    MISTRAL_MODEL_NAME: "mistral-small-latest",
  }),
);

let requestedUrls: string[];

function stubFetch(body: unknown) {
  requestedUrls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url =
        input instanceof Request ? input.url : new URL(String(input)).href;
      requestedUrls.push(url);
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    }),
  );
}

beforeEach(() => {
  requestedUrls = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Mistral endpoint", () => {
  it("is the EU regional endpoint", () => {
    expect(MISTRAL_EU_SERVER_URL).toBe("https://api.eu.mistral.ai");
  });

  it("is used for chat and structured generation", async () => {
    stubFetch({
      id: "x",
      object: "chat.completion",
      created: 0,
      model: "mistral-small-latest",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: "ok" },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });

    const provider = await Effect.runPromise(
      Effect.gen(function* () {
        return yield* MistralAIProvider;
      }).pipe(
        Effect.provide(MistralAIProvider.layer.pipe(Layer.provide(testConfig))),
      ),
    );
    await generateText({ model: provider.languageModel, prompt: "hi" });

    expect(requestedUrls).toEqual([
      `${MISTRAL_EU_SERVER_URL}/v1/chat/completions`,
    ]);
  });

  it("is used for moderation", async () => {
    stubFetch({
      id: "x",
      model: "mistral-moderation-latest",
      results: [{ categories: {}, category_scores: {} }],
    });

    await Effect.runPromise(
      Effect.gen(function* () {
        const guardrails = yield* GuardrailsService;
        yield* guardrails.validate({
          content: "hello",
          guardrails: ["mistral-moderation"],
        });
      }).pipe(
        Effect.provide(GuardrailsService.layer.pipe(Layer.provide(testConfig))),
      ),
    );

    expect(requestedUrls).toEqual([`${MISTRAL_EU_SERVER_URL}/v1/moderations`]);
  });

  it("is used for embeddings", async () => {
    stubFetch({
      id: "x",
      object: "list",
      model: "mistral-embed",
      data: [{ object: "embedding", embedding: [0.1, 0.2], index: 0 }],
      usage: { prompt_tokens: 1, total_tokens: 1 },
    });

    const embed = new MistralEuEmbeddingFunction({
      apiKey: "test-key",
      model: "mistral-embed",
    });
    const vectors = await embed.generate(["hello"]);

    expect(vectors).toEqual([[0.1, 0.2]]);
    expect(requestedUrls).toEqual([`${MISTRAL_EU_SERVER_URL}/v1/embeddings`]);
  });

  it("keeps the Chroma identity of the embedding function it replaces", () => {
    // Same name and config @chroma-core/mistral reported, so anything that
    // inspects a collection's embedding function sees what it saw before.
    const embed = new MistralEuEmbeddingFunction({
      apiKey: "test-key",
      model: "mistral-embed",
    });
    expect(embed.name).toBe("mistral");
    expect(embed.getConfig()).toEqual({
      api_key_env_var: "MISTRAL_API_KEY",
      model: "mistral-embed",
    });
  });

  it("has no hard-coded global endpoint anywhere in src", () => {
    const globalHost = ["api", "mistral", "ai"].join(".");
    const srcRoot = path.resolve(import.meta.dirname, "../..");
    const offenders: string[] = [];

    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry)) {
          const source = readFileSync(full, "utf8");
          if (
            new RegExp(`https://${globalHost.replace(/\./g, "\\.")}`).test(
              source,
            )
          ) {
            offenders.push(path.relative(srcRoot, full));
          }
        }
      }
    };
    walk(srcRoot);

    expect(offenders).toEqual([]);
  });
});
