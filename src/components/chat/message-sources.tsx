"use client";

import type { UIMessagePart } from "ai";
import {
  Source,
  Sources,
  SourcesContent,
  SourcesTrigger,
} from "@/components/ai-elements/sources";
import type { FormSurfDataParts } from "@/lib/ai/types";
import type { SourceDocument } from "@/lib/effect/services/FormKnowledgeService";
import type { FormSurfTools } from "@/lib/effect/services/ToolRegistry";

type MessagePart = UIMessagePart<FormSurfDataParts, FormSurfTools>;

interface MessageSourcesProps {
  parts: MessagePart[];
}

/**
 * Get unique identifier for a source document for deduplication.
 */
const getSourceId = (doc: SourceDocument): string =>
  doc.mediaType === "url" ? doc.url : doc.filename;

/**
 * Renders deduplicated sources from searchKnowledge tool results.
 * Returns null if no sources are present.
 */
export const MessageSources = ({ parts }: MessageSourcesProps) => {
  // Collect documents from all searchKnowledge parts
  const allDocs: SourceDocument[] = parts
    .filter(
      (
        part,
      ): part is typeof part & {
        type: "tool-searchKnowledge";
        output: { documents: SourceDocument[] };
      } => part.type === "tool-searchKnowledge" && Boolean(part.output),
    )
    .flatMap((part) => part.output.documents);

  // Dedupe by url or filename depending on mediaType
  const uniqueSources = Array.from(
    new Map(allDocs.map((doc) => [getSourceId(doc), doc])).values(),
  );

  if (uniqueSources.length === 0) {
    return null;
  }

  return (
    <Sources>
      <SourcesTrigger count={uniqueSources.length} />
      <SourcesContent>
        {uniqueSources.map((doc) => (
          <Source key={getSourceId(doc)} {...doc} />
        ))}
      </SourcesContent>
    </Sources>
  );
};
