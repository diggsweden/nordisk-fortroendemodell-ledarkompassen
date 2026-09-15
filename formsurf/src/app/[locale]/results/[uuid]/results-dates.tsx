import { LocalDateTime } from "@/components/local-date-time";

type ResultsDatesProps = {
  generatedLabel: string;
  expiresLabel: string;
  createdAt: string;
  expiresAt: string;
  locale: string;
};

const options: Intl.DateTimeFormatOptions = {
  dateStyle: "long",
  timeStyle: "short",
};

export function ResultsDates({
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
        <LocalDateTime date={createdAt} locale={locale} options={options} />
      </p>
      <p className="text-digg-orange-100">
        {expiresLabel}{" "}
        <LocalDateTime date={expiresAt} locale={locale} options={options} />
      </p>
    </>
  );
}
