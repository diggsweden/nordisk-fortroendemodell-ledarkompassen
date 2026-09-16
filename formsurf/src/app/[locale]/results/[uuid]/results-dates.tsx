"use client";

import dynamic from "next/dynamic";

type ResultsDatesProps = {
  generatedLabel: string;
  expiresLabel: string;
  createdAt: string;
  expiresAt: string;
  locale: string;
};

function ResultsDatesContent({
  generatedLabel,
  expiresLabel,
  createdAt,
  expiresAt,
  locale,
}: ResultsDatesProps) {
  return (
    <>
      <p>
        {generatedLabel}{" "}
        <time dateTime={createdAt}>
          {new Date(createdAt).toLocaleString(locale, {
            dateStyle: "long",
            timeStyle: "short",
          })}
        </time>
      </p>
      <p className="text-digg-warning-text">
        {expiresLabel}{" "}
        <time dateTime={expiresAt}>
          {new Date(expiresAt).toLocaleString(locale, {
            dateStyle: "long",
            timeStyle: "short",
          })}
        </time>
      </p>
    </>
  );
}

export const ResultsDates = dynamic(
  () => Promise.resolve({ default: ResultsDatesContent }),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-4">
        <div className="h-4 w-64 bg-digg-brown-25 rounded animate-pulse" />
        <div className="h-4 w-56 bg-digg-brown-25 rounded animate-pulse" />
      </div>
    ),
  },
);
