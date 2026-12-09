import "server-only";

import { Effect } from "effect";
import { cacheLife, cacheTag } from "next/cache";
import { ANALYSIS_CACHE_PROFILE } from "@/lib/cache-profiles";
import { runEffect } from "@/lib/effect/runtime";
import {
  AnalysisStorageService,
  type StoredAnalysis,
} from "@/lib/effect/services/AnalysisStorageService";

/**
 * A stored analysis by uuid, cached — shared by the results page and the
 * page the PDF is printed from.
 *
 * The uuid becomes part of the cache key automatically. A found report and
 * a missing one (expired in Valkey: the page 404s) are cached for the
 * analysis lifetime; a Valkey failure (timeout, connection) also reads as
 * missing, but only for a minute, so a hiccup does not 404 a live report
 * until the next revalidation.
 */
export async function getAnalysisResult(
  uuid: string,
): Promise<StoredAnalysis | null> {
  "use cache";
  cacheTag(`analysis-${uuid}`);

  const outcome = await runEffect(
    AnalysisStorageService.use((storage) => storage.get(uuid)).pipe(
      Effect.map((result) => ({ result, storageFailed: false })),
      Effect.catchTag("NotFoundError", () =>
        Effect.succeed({ result: null, storageFailed: false }),
      ),
      Effect.catchTag("StorageError", () =>
        Effect.succeed({ result: null, storageFailed: true }),
      ),
    ),
  );

  if (outcome.storageFailed) {
    cacheLife("seconds");
  } else {
    cacheLife(ANALYSIS_CACHE_PROFILE);
  }
  return outcome.result;
}
