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
 * The uuid becomes part of the cache key automatically.
 * When Valkey data expires, the next revalidation returns null,
 * causing the page to 404.
 */
export async function getAnalysisResult(
  uuid: string,
): Promise<StoredAnalysis | null> {
  "use cache";
  cacheLife(ANALYSIS_CACHE_PROFILE);
  cacheTag(`analysis-${uuid}`);

  return runEffect(
    AnalysisStorageService.use((storage) => storage.get(uuid)).pipe(
      Effect.catchTag("NotFoundError", () => Effect.succeed(null)),
      Effect.catchTag("StorageError", () => Effect.succeed(null)),
    ),
  );
}
