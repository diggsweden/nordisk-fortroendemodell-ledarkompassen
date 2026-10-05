/**
 * Mistral embeddings for ChromaDB, pinned to the EU endpoint.
 *
 * Replaces `@chroma-core/mistral`, whose bundled Mistral SDK cannot be pointed
 * at a regional endpoint. It keeps that package's Chroma name ("mistral") and
 * config shape so collections created with it keep working without a reindex.
 */

import { Mistral } from "@mistralai/mistralai";
import type { EmbeddingFunction } from "chromadb";

import { MISTRAL_EU_SERVER_URL } from "./mistral-endpoint";

export class MistralEuEmbeddingFunction implements EmbeddingFunction {
  readonly name = "mistral";
  private readonly model: string;
  private readonly client: Mistral;

  constructor({ apiKey, model }: { apiKey: string; model: string }) {
    this.model = model;
    this.client = new Mistral({ apiKey, serverURL: MISTRAL_EU_SERVER_URL });
  }

  async generate(texts: string[]): Promise<number[][]> {
    const response = await this.client.embeddings.create({
      model: this.model,
      inputs: texts,
    });
    const embeddings = response.data.map((item) => item.embedding);
    if (!embeddings.every((embedding) => embedding !== undefined)) {
      throw new Error("Failed to generate Mistral embeddings");
    }
    return embeddings;
  }

  defaultSpace() {
    return "cosine" as const;
  }

  supportedSpaces() {
    return ["cosine", "l2", "ip"] as ("cosine" | "l2" | "ip")[];
  }

  getConfig() {
    return { api_key_env_var: "MISTRAL_API_KEY", model: this.model };
  }
}
