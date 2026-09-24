import { LocalDate } from "@/components/local-date";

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
        <LocalDate date={createdAt} locale={locale} options={options} />
      </p>
      <p className="text-digg-warning-text">
        {expiresLabel}{" "}
        <LocalDate date={expiresAt} locale={locale} options={options} />
      </p>
    </>
  );
}
